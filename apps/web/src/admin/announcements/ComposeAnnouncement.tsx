// The compose page (Gửi thông báo): recipients, content, channels, the summary rail and the confirm dialog.

import { useEffect, useState, type ReactNode } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import { CheckedForm } from "../common/CheckedForm";
import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX, type Announcement, type AnnouncementTarget, type RecipientStudent } from "../../shared/notification-types";
import { AnnouncementRequestError, announcementRequest, failures } from "./announcement-api";
import {
  FALLBACK_OPTIONS, PORTAL_PAGES, SENDERS, SENT_PATH, SETTINGS_PATH, emailMinutes, emailReachText, majorText, number, pickedReachText, pickedSummary, reachQuery, reachText,
  reachedText, targetText, toggleValue, type AnnouncementOptions,
} from "./announcement-text";
import { EmailChannel, useMailSender } from "./AnnouncementEmailChannel";
import { StudentPicker } from "./AnnouncementStudentPicker";
import { AnnouncementPreview } from "./AnnouncementPreview";

/** The choices of "Gửi đến": GET /options, else FALLBACK_OPTIONS. */
function useAnnouncementOptions(): AnnouncementOptions {
  const [options, setOptions] = useState<AnnouncementOptions>(FALLBACK_OPTIONS);
  useEffect(() => {
    const controller = new AbortController();
    announcementRequest<Partial<AnnouncementOptions>>("/options", { signal: controller.signal }).then((data) => {
      const cohorts = Array.isArray(data.cohorts) ? data.cohorts.filter((item): item is string => typeof item === "string" && Boolean(item.trim())) : [];
      const majors = Array.isArray(data.majors) ? data.majors.filter((item) => typeof item?.code === "string" && typeof item?.name === "string")
        // A name that is empty or only the code is shown as majorText names it.
        .map((item) => (item.name.trim() && item.name.trim() !== item.code.trim() ? item : { code: item.code, name: majorText(item.code, FALLBACK_OPTIONS) })) : [];
      if (!controller.signal.aborted && (cohorts.length || majors.length)) setOptions({ cohorts: cohorts.length ? cohorts : FALLBACK_OPTIONS.cohorts, majors: majors.length ? majors : FALLBACK_OPTIONS.majors });
    }, () => undefined);
    return () => controller.abort();
  }, []);
  return options;
}

/** A section of the compose page: its step number, title, one line of help and, on the right, what it currently says. */
function StepHead({ step, id, title, text, meta }: { step: number; id: string; title: string; text: string; meta?: ReactNode }) {
  return <header className="an-step-head">
    <span className="an-step-no" aria-hidden="true">{step}</span>
    <div className="an-step-title"><h2 id={id}>{title}</h2><p>{text}</p></div>
    {meta ? <span className="an-step-meta">{meta}</span> : null}
  </header>;
}

export function ComposeAnnouncement({ canManage, navigate }: { canManage: boolean; navigate?: (path: string) => void }) {
  const options = useAnnouncementOptions();
  const mail = useMailSender();
  const [mode, setMode] = useState<"group" | "students">("group");
  const [target, setTarget] = useState<AnnouncementTarget>({ cohorts: [], majors: [] });
  const [picked, setPicked] = useState<RecipientStudent[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [wantEmail, setWantEmail] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [withEmail, setWithEmail] = useState<number | null>(null);
  const [countFailed, setCountFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<Announcement | null>(null);
  // Picks made on the fallback list keep only what GET /options offers once it answers.
  useEffect(() => {
    setTarget((current) => {
      const cohorts = current.cohorts.filter((item) => options.cohorts.includes(item));
      const majors = current.majors.filter((code) => options.majors.some((major) => major.code === code));
      return cohorts.length === current.cohorts.length && majors.length === current.majors.length ? current : { cohorts, majors };
    });
  }, [options]);
  const query = reachQuery(target);
  // The number of students is counted again a moment after the choice changes.
  useEffect(() => {
    const controller = new AbortController();
    setCount(null); setWithEmail(null); setCountFailed(false);
    const timer = setTimeout(() => {
      announcementRequest<{ count: number; withEmail?: number }>(`/reach${query ? `?${query}` : ""}`, { signal: controller.signal })
        .then(({ count: next, withEmail: reachable }) => {
          if (controller.signal.aborted) return;
          setCount(next); setWithEmail(typeof reachable === "number" ? reachable : null);
        }, () => { if (!controller.signal.aborted) setCountFailed(true); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  const byStudent = mode === "students";
  const everyone = !target.cohorts.length && !target.majors.length;
  const reach = byStudent ? pickedReachText(picked.length) : reachText(count, countFailed);
  // Picked students are counted here; a group is counted by GET /reach.
  const recipients = byStudent ? picked.length : count;
  const reachable = byStudent ? picked.filter((student) => student.hasEmail).length : withEmail;
  const nobody = recipients === 0;
  const recipientsText = byStudent ? pickedSummary(picked) : targetText(target, options);
  const emailOn = wantEmail && Boolean(mail.sender && !mail.sender.lastError);
  const reset = () => { setTitle(""); setBody(""); setLink(""); setError(""); };
  const send = async () => {
    setBusy(true); setError("");
    try {
      const audience = byStudent ? { students: picked.map((student) => student.id) } : { cohorts: target.cohorts, majors: target.majors };
      const { announcement } = await announcementRequest<{ announcement: Announcement }>("", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), body: body.trim(), link: link || null, ...audience, email: emailOn }),
      });
      // Email is chosen again for each announcement: a sent email cannot be withdrawn.
      setSent(announcement); setConfirming(false); setWantEmail(false); reset();
    } catch (failure) {
      if (failure instanceof AnnouncementRequestError && failure.code === "gmail_required") mail.reload();
      setError((failure as Error).message); setConfirming(false);
    } finally { setBusy(false); }
  };
  const pendingText = countFailed ? "Chưa đếm được" : "Đang đếm…";
  const countText = recipients === null ? pendingText : `${number(recipients)} sinh viên`;
  return <section className="cm-workspace an-workspace">
    {sent && <div className="an-success" role="status">
      <Icon name="check" />
      <p>Đã gửi <strong>“{sent.title}”</strong> tới {reachedText(sent)}.
        {sent.email ? ` Email đang được gửi dần từ hộp thư ${sent.email.from ?? "Gmail của EduPath AI"}, khoảng 25 thư mỗi phút; xem tiến độ ở trang Thông báo đã gửi.` : ""}</p>
      {navigate && <button type="button" className="am-outline" onClick={() => navigate(SENT_PATH)}>Xem thông báo đã gửi</button>}
    </div>}
    {!canManage && <p className="an-readonly" role="note">Bạn chỉ có quyền xem. Quản trị viên mới gửi được thông báo.</p>}
    <div className="an-compose">
      <CheckedForm id="an-compose-form" className="cm-form an-form" onSubmit={(event) => {
        event.preventDefault();
        setSent(null);
        if (nobody) { setError(byStudent ? "Hãy chọn ít nhất một sinh viên." : failures.no_recipients!); return; }
        setError(""); setConfirming(true);
      }}>
        <fieldset className="cm-fields an-steps" disabled={!canManage || busy}>
          <section className="cm-panel an-step" aria-labelledby="an-step-recipients">
            <StepHead step={1} id="an-step-recipients" title="Người nhận" text="Gửi cho cả khóa, ngành hoặc chọn từng sinh viên." meta={countText} />
            <div className="an-seg" role="group" aria-label="Cách chọn người nhận">
              <button type="button" aria-pressed={!byStudent} onClick={() => setMode("group")}><Icon name="users" /> Theo khóa, ngành</button>
              <button type="button" aria-pressed={byStudent} onClick={() => setMode("students")}><Icon name="user" /> Chọn từng sinh viên</button>
            </div>
            {byStudent
              ? <StudentPicker picked={picked} onChange={setPicked} disabled={!canManage || busy} />
              : <fieldset className="an-targets">
                <legend className="sr-only">Khóa và ngành</legend>
                <div className="an-chip-group">
                  <span className="an-chip-label">Khóa</span>
                  <div className="an-chip-row" role="group" aria-label="Khóa">
                    <button type="button" aria-pressed={everyone} onClick={() => setTarget({ cohorts: [], majors: [] })}>Tất cả sinh viên</button>
                    {options.cohorts.map((cohort) => <button key={cohort} type="button" aria-pressed={target.cohorts.includes(cohort)}
                      onClick={() => setTarget((current) => ({ ...current, cohorts: options.cohorts.filter((item) => toggleValue(current.cohorts, cohort).includes(item)) }))}>{cohort}</button>)}
                  </div>
                </div>
                <div className="an-chip-group">
                  <span className="an-chip-label">Ngành</span>
                  <div className="an-chip-row" role="group" aria-label="Ngành">
                    {options.majors.map((major) => <button key={major.code} type="button" aria-pressed={target.majors.includes(major.code)}
                      onClick={() => setTarget((current) => ({ ...current, majors: options.majors.map((item) => item.code).filter((code) => toggleValue(current.majors, major.code).includes(code)) }))}>{major.name}</button>)}
                  </div>
                </div>
                <p className="an-hint">Chọn khóa, ngành hoặc cả hai; không chọn gì là gửi cho tất cả sinh viên.</p>
              </fieldset>}
            <p className={`an-reach an-reach-${reach.tone}`} aria-live="polite">{reach.text}</p>
          </section>
          <section className="cm-panel an-step" aria-labelledby="an-step-content">
            <StepHead step={2} id="an-step-content" title="Nội dung" text="Tiêu đề hiện trong chuông và là tiêu đề email; nội dung sinh viên đọc khi mở thông báo." />
            <label><RequiredLabel>Tiêu đề</RequiredLabel>
              <input id="an-title" required maxLength={ANNOUNCEMENT_TITLE_MAX} value={title} placeholder="Ví dụ: Lịch đăng ký học phần học kỳ 2 năm học 2026–2027" onChange={(event) => setTitle(event.target.value)} />
              <small className="an-counter">{number(title.length)}/{number(ANNOUNCEMENT_TITLE_MAX)} ký tự</small>
            </label>
            <label><RequiredLabel>Nội dung</RequiredLabel>
              <textarea id="an-body" required maxLength={ANNOUNCEMENT_BODY_MAX} rows={6} value={body} placeholder="Nội dung sinh viên đọc khi mở thông báo" onChange={(event) => setBody(event.target.value)} />
              <small className="an-counter">{number(body.length)}/{number(ANNOUNCEMENT_BODY_MAX)} ký tự</small>
            </label>
            <label>Trang liên quan (không bắt buộc)
              <select id="an-link" value={link} onChange={(event) => setLink(event.target.value)}>
                <option value="">Không có</option>
                {PORTAL_PAGES.map((page) => <option key={page.link} value={page.link}>{page.label}</option>)}
              </select>
              <small className="an-field-hint">Sinh viên bấm nút trong thông báo để mở trang này.</small>
            </label>
          </section>
          <section className="cm-panel an-step" aria-labelledby="an-step-channels">
            <StepHead step={3} id="an-step-channels" title="Kênh gửi" text="Thông báo luôn hiện trong EduPath AI; email trường là tùy chọn."
              meta={emailOn ? "Chuông và email" : "Chuông"} />
            <div className="an-channels-grid">
              <div className="an-channel an-channel-on">
                <div className="an-channel-head">
                  <span className="an-channel-icon" aria-hidden="true"><Icon name="bell" /></span>
                  <span className="an-channel-title"><strong>Trong EduPath AI</strong><small>Chuông của sinh viên</small></span>
                  <span className="an-always">Luôn bật</span>
                </div>
                <p className="an-email-text">Hiện ngay ở chuông của các sinh viên nhận, lọc được theo "{SENDERS.edupath.bell}"; tự xóa sau 90 ngày.</p>
              </div>
              <EmailChannel mail={mail} checked={emailOn} onCheck={setWantEmail} draft={{ title, body, link: link || null }}
                openSettings={navigate ? () => navigate(SETTINGS_PATH) : undefined}
                reach={recipients === null ? null : emailReachText(recipients, reachable)} />
            </div>
          </section>
        </fieldset>
      </CheckedForm>
      <aside className="an-rail" aria-label="Tóm tắt và xem trước">
        <section className="cm-panel an-summary" aria-labelledby="an-summary-title">
          <h2 id="an-summary-title">Tóm tắt</h2>
          <dl>
            <div><dt>Người gửi</dt><dd>{SENDERS.edupath.name}</dd></div>
            <div><dt>Người nhận</dt><dd>{recipientsText}</dd></div>
            <div><dt>Số sinh viên</dt><dd>{countText}</dd></div>
            <div><dt>Kênh gửi</dt><dd>{emailOn ? "Chuông thông báo và email trường" : "Chuông thông báo"}</dd></div>
            {emailOn && <div><dt>Email</dt><dd>{reachable === null ? pendingText : `${number(reachable)} sinh viên có email`}, từ {mail.sender?.address}</dd></div>}
            <div><dt>Tiêu đề</dt><dd className={title.trim() ? undefined : "an-muted"}>{title.trim() || "Chưa nhập"}</dd></div>
          </dl>
          {error && <p className="admin-error" role="alert">{error}</p>}
          <div className="an-summary-actions">
            <button type="submit" form="an-compose-form" className="am-primary" disabled={!canManage || busy || nobody}><Icon name="bell" /> Gửi thông báo</button>
            <button type="button" className="am-outline" disabled={!canManage || busy || (!title && !body && !link)} onClick={reset}><Icon name="close" /> Xóa nội dung</button>
          </div>
        </section>
        <AnnouncementPreview title={title} body={body} link={link || null} email={emailOn} from={mail.sender?.address ?? null} />
      </aside>
    </div>
    {confirming && <Modal title="Gửi thông báo" size="sm" busy={busy} onClose={() => setConfirming(false)}>
      <div className="cm-dialog-body cm-form">
        <strong>{recipients === null ? "Gửi tới các sinh viên được chọn?" : `Gửi tới ${number(recipients)} sinh viên?`}</strong>
        <p>“{title.trim()}” sẽ hiện ngay ở chuông thông báo của {byStudent ? pickedSummary(picked, 3) : everyone ? "tất cả sinh viên" : `sinh viên ${targetText(target, options)}`}. Bạn có thể thu hồi ở trang Thông báo đã gửi.</p>
        {emailOn && <p className="an-confirm-email"><Icon name="mail" /><span>
          Kèm email từ hộp thư <strong>{mail.sender?.address}</strong>{reachable !== null ? ` tới ${number(reachable)} sinh viên có địa chỉ email` : ""}, gửi dần khoảng 25 thư mỗi phút
          {reachable ? ` (xong sau khoảng ${number(emailMinutes(reachable))} phút)` : ""}. Email đã gửi không thu hồi được.</span></p>}
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" disabled={busy} onClick={() => setConfirming(false)}><Icon name="close" /> Hủy</button>
          <button type="button" className="am-primary" disabled={busy} onClick={() => void send()}><Icon name="bell" /> {busy ? "Đang gửi…" : "Gửi thông báo"}</button>
        </div>
      </div>
    </Modal>}
  </section>;
}

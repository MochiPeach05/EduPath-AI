// The email channel of the compose page (AD-NOTI-04) and the connected Gmail it sends from.

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../common/admin-account-shared";
import type { MailSender } from "../../shared/notification-types";
import { AnnouncementRequestError, announcementRequest } from "./announcement-api";
import { Switch } from "./AnnouncementSwitch";

/** Whether email can be sent, and the connected Gmail, as GET /mail-sender says it. */
export type MailSenderView = { loading: boolean; failed: boolean; available: boolean; sender: MailSender | null; reload: () => void };
export function useMailSender(): MailSenderView {
  const [state, setState] = useState<Omit<MailSenderView, "reload">>({ loading: true, failed: false, available: false, sender: null });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, loading: true, failed: false }));
    announcementRequest<{ available?: unknown; sender?: MailSender | null }>("/mail-sender", { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      const sender = data.sender && typeof data.sender.address === "string" ? data.sender : null;
      setState({ loading: false, failed: false, available: data.available === true, sender });
    }, () => { if (!controller.signal.aborted) setState({ loading: false, failed: true, available: false, sender: null }); });
    return () => controller.abort();
  }, [revision]);
  return { ...state, reload: () => setRevision((n) => n + 1) };
}

/**
 * Kênh gửi: email trường của sinh viên (AD-NOTI-04). Every email leaves from the Gmail an admin connected on Cài đặt thông
 * báo (2026-11-29); the test message goes to the member's own address only (the draft, when it has a title and a text).
 */
export function EmailChannel({ mail, checked, onCheck, draft, reach, openSettings }: {
  mail: MailSenderView; checked: boolean; onCheck: (on: boolean) => void; draft: { title: string; body: string; link: string | null };
  reach: string | null;
  /** Thông báo tự động, where an admin connects the Gmail. */
  openSettings?: (() => void) | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const sender = mail.sender;
  const usable = Boolean(sender && !sender.lastError);
  const test = async () => {
    setBusy(true); setNotice(null);
    try {
      const sent = await announcementRequest<{ to: string; preview: boolean }>("/mail-sender/test", {
        method: "POST", body: JSON.stringify({ title: draft.title.trim(), body: draft.body.trim(), link: draft.link }),
      });
      setNotice({ ok: true, text: `Đã gửi ${sent.preview ? "bản thông báo đang soạn" : "thư thử"} đến ${sent.to}. Thư có thể đến sau 1–2 phút; nếu chưa thấy, hãy xem cả mục Email rác.` });
    } catch (failure) {
      if (failure instanceof AnnouncementRequestError && failure.code === "gmail_required") mail.reload();
      setNotice({ ok: false, text: (failure as Error).message });
    } finally { setBusy(false); }
  };
  let text: ReactNode;
  if (mail.loading) text = "Đang kiểm tra quyền gửi email…";
  else if (mail.failed) text = "Chưa kiểm tra được quyền gửi email.";
  else if (!mail.available) text = "Máy chủ chưa bật chức năng gửi email.";
  else if (!sender) text = "Email gửi từ hộp thư Gmail của EduPath AI, nhưng chưa có Gmail nào được kết nối. Một quản trị viên kết nối một lần ở trang Thông báo tự động.";
  else if (sender.lastError) text = `Google không còn cho phép gửi thư từ ${sender.address}. Hãy kết nối lại ở trang Thông báo tự động; email chưa gửi đã chuyển thành lỗi và gửi lại được ở trang Thông báo đã gửi.`;
  else text = <>Gửi từ hộp thư Gmail <strong>{sender.address}</strong> của EduPath AI. Mỗi sinh viên nhận một email riêng, gửi dần khoảng 25 thư mỗi phút; email đã gửi không thu hồi được.</>;
  const on = checked && usable;
  const state = mail.loading ? "Đang kiểm tra quyền gửi…" : mail.failed ? "Chưa kiểm tra được" : !mail.available ? "Máy chủ chưa bật email"
    : !sender ? "Chưa kết nối Gmail" : sender.lastError ? "Cần kết nối lại Gmail" : on ? "Gửi kèm thông báo này" : "Không gửi email";
  return <div className={`an-channel an-email${on ? " an-channel-on" : ""}`}>
    <div className="an-channel-head">
      <span className="an-channel-icon" aria-hidden="true"><Icon name="mail" /></span>
      <span className="an-channel-title"><strong>Email trường của sinh viên</strong><small>{state}</small></span>
      <Switch on={on} label="Gửi kèm email trường của sinh viên" busy={false} disabled={!usable} onClick={() => onCheck(!on)} />
    </div>
    <p className={`an-email-text${sender?.lastError ? " an-email-warn" : ""}`}>{text}</p>
    {on && reach && <p className="an-reach an-reach-ok">{reach}</p>}
    <div className="an-email-actions">
      {mail.failed && <button type="button" className="am-outline" onClick={mail.reload}><Icon name="refresh" /> Thử lại</button>}
      {!mail.loading && mail.available && !usable && openSettings && <button type="button" className="am-outline" onClick={openSettings}>
        <Icon name="settings" /> Mở Thông báo tự động</button>}
      {usable && <button type="button" className="am-outline" disabled={busy} onClick={() => void test()}>
        <Icon name="mail" /> {busy ? "Đang gửi thư thử…" : "Gửi email thử cho chính tôi"}</button>}
    </div>
    {usable && <small className="an-email-hint">Thư thử chỉ đến hộp thư của bạn; khi đã có tiêu đề và nội dung, thư thử chính là thông báo đang soạn.</small>}
    {notice && <p className={notice.ok ? "an-email-ok" : "admin-error"} role={notice.ok ? "status" : "alert"}>{notice.text}</p>}
  </div>;
}

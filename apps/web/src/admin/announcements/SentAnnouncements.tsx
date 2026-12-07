// The sent announcements page (Thông báo đã gửi): the table, the detail with its emails, and the withdrawal.

import { useState } from "react";
import { ActionMenu, Modal, Pagination, Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { ANNOUNCEMENTS_API, type Announcement, type AnnouncementEmail, type EmailProblem, type RecipientStudent } from "../../shared/notification-types";
import { announcementRequest } from "./announcement-api";
import { COMPOSE_PATH, SENDERS, deliverable, emailErrorText, emailSummary, number, pageLabel, reachedText, readShare, readText, sentTime } from "./announcement-text";

// The columns the sent list sorts by (table-sort.tsx); STT keeps the newest-first order of the server.
const sentSort: Record<string, SortRule<Announcement>> = {
  title: { value: (row) => row.title },
  target: { value: (row) => row.targetLabel },
  createdAt: { value: (row) => row.createdAt, by: "date" },
  read: { value: (row) => (row.recipients > 0 ? row.read / row.recipients : 0), by: "number" },
  // Announcements without email after those with, whatever went out.
  email: { value: (row) => (row.email ? row.email.sent / Math.max(1, deliverable(row.email)) : -1), by: "number" },
};

/** The email column: "298/300" sent, a bar, and what else happened ("Đang gửi 2 · 1 lỗi"). */
function EmailCell({ email }: { email: AnnouncementEmail | null | undefined }) {
  if (!email) return <span className="an-muted">Không gửi</span>;
  const summary = emailSummary(email);
  return <span className="an-read">
    <span>{summary.sent}</span>
    <span className="an-meter" aria-hidden="true"><i style={{ width: `${summary.share}%` }} /></span>
    {summary.notes.length > 0 && <small className={`an-email-note${summary.trouble ? " an-email-note-bad" : ""}`}>{summary.notes.join(" · ")}</small>}
  </span>;
}

/** The sent announcements: the table, its detail and the withdrawal. */
export function SentTable({ items, canManage, sortHeader, sort, page, onDetail, onWithdraw }: {
  items: Announcement[]; canManage: boolean; sortHeader: ReturnType<typeof useTableSort>["sortHeader"]; sort: ReturnType<typeof useTableSort>["sort"];
  page: number; onDetail: (row: Announcement) => void; onWithdraw: (row: Announcement) => void;
}) {
  return <div className="cm-table-scroll"><table className="cm-table an-table">
    <thead><tr>{sortHeader("STT", "stt", "cm-stt")}{sortHeader("Tiêu đề", "title")}{sortHeader("Gửi đến", "target")}{sortHeader("Thời gian", "createdAt")}{sortHeader("Đã đọc", "read")}{sortHeader("Email", "email")}<th scope="col">Thao tác</th></tr></thead>
    <tbody>{sortRows(items, sentSort, sort).slice((page - 1) * 10, page * 10).map(({ row, stt }) => <tr key={row.id} className={row.withdrawnAt ? "an-withdrawn" : undefined}>
      <td className="cm-stt">{stt}</td>
      <td><strong>{row.title}</strong>{row.withdrawnAt && <span className="an-tag">Đã thu hồi</span>}</td>
      <td>{row.targetLabel}</td>
      <td className="an-num">{sentTime(row.createdAt)}</td>
      <td className="an-num"><span className="an-read"><span>{readText(row)}</span><span className="an-meter" aria-hidden="true"><i style={{ width: `${readShare(row)}%` }} /></span></span></td>
      <td className="an-num"><EmailCell email={row.email} /></td>
      <td><ActionMenu label={`Thao tác với thông báo ${row.title}`} items={[
        { key: "detail", icon: "eye", label: "Xem chi tiết", onSelect: () => onDetail(row) },
        ...(canManage ? [{ key: "withdraw", icon: "trash", label: "Thu hồi thông báo", danger: true, disabled: Boolean(row.withdrawnAt), onSelect: () => onWithdraw(row) }] : []),
      ]} /></td>
    </tr>)}</tbody>
  </table></div>;
}

export function SentAnnouncements({ canManage, navigate }: { canManage: boolean; navigate?: (path: string) => void }) {
  const [revision, setRevision] = useState(0);
  const remote = useData<{ items: Announcement[] }>(ANNOUNCEMENTS_API, revision);
  const [page, setPage] = useState(1);
  const { sort, sortHeader } = useTableSort(() => setPage(1));
  const [selected, setSelected] = useState<Announcement | null>(null);
  const [mode, setMode] = useState<"detail" | "withdraw" | null>(null);
  const close = () => { setMode(null); setSelected(null); };
  const items = remote.data?.items ?? [];
  // The open announcement as the list last read it (the list refreshes every 30 seconds while emails go out).
  const current = selected ? items.find((row) => row.id === selected.id) ?? selected : null;
  return <section className="cm-workspace career-workspace an-workspace">
    <section className="cm-panel">
      <div className="career-list-heading">
        <div>
          <h2>Thông báo đã gửi{remote.data && <span className="am-count">{items.length}</span>}</h2>
          <p>Những thông báo Khoa đã gửi tới chuông và email của sinh viên, số sinh viên đã đọc, số email đã gửi, và thu hồi khi cần.</p>
        </div>
        {canManage && navigate && <button className="am-primary" onClick={() => navigate(COMPOSE_PATH)}><Icon name="plus" /> Gửi thông báo</button>}
      </div>
      <Status {...remote} />
      {remote.data && <>
        <SentTable items={items} canManage={canManage} sortHeader={sortHeader} sort={sort} page={page}
          onDetail={(row) => { setSelected(row); setMode("detail"); }} onWithdraw={(row) => { setSelected(row); setMode("withdraw"); }} />
        {!items.length && <p className="am-empty">Chưa gửi thông báo nào.</p>}
        <Pagination total={items.length} page={page} setPage={setPage} />
      </>}
    </section>
    {mode === "detail" && current && <AnnouncementDetail announcement={current} canManage={canManage} close={close} onWithdraw={() => setMode("withdraw")}
      onChanged={(next) => { setSelected(next); setRevision((n) => n + 1); }} />}
    {canManage && mode === "withdraw" && current && <WithdrawDialog announcement={current} close={close} done={() => { close(); setRevision((n) => n + 1); }} />}
  </section>;
}

function AnnouncementDetail({ announcement, canManage, close, onWithdraw, onChanged }: {
  announcement: Announcement; canManage: boolean; close: () => void; onWithdraw: () => void; onChanged: (next: Announcement) => void;
}) {
  return <Modal title="Chi tiết thông báo" onClose={close}>
    <div className="cm-dialog-body cm-form an-detail">
      <dl>
        <div><dt>Tiêu đề</dt><dd>{announcement.title}</dd></div>
        <div><dt>Nội dung</dt><dd className="an-detail-body">{announcement.body}</dd></div>
        <div><dt>Trang liên quan</dt><dd>{announcement.link ? pageLabel(announcement.link) ?? announcement.link : "Không có"}</dd></div>
        <div><dt>Gửi đến</dt><dd>{announcement.targetLabel}{announcement.target.students?.length ? <PickedRecipients id={announcement.id} />
          : announcement.target.picked ? <small className="an-detail-note">Danh sách sinh viên được chọn đã xóa sau 90 ngày, như thông báo trong chuông.</small> : null}</dd></div>
        <div><dt>Đã đọc</dt><dd>{readText(announcement)} sinh viên ({readShare(announcement)}%)</dd></div>
        <div><dt>Người gửi</dt><dd>{SENDERS[announcement.sender ?? "khoa"].name}</dd></div>
        <div><dt>Thời gian gửi</dt><dd>{sentTime(announcement.createdAt)}{announcement.createdBy ? ` · ${announcement.createdBy}` : ""}</dd></div>
        {announcement.withdrawnAt && <div><dt>Thu hồi lúc</dt><dd>{sentTime(announcement.withdrawnAt)}</dd></div>}
        <div><dt>Email</dt><dd>{announcement.email
          ? <EmailDetail announcement={announcement} email={announcement.email} canManage={canManage} onChanged={onChanged} />
          : "Không gửi email"}</dd></div>
      </dl>
      <div className="cm-actions cm-dialog-actions">
        <button className="am-outline" onClick={close}><Icon name="close" /> Đóng</button>
        {canManage && !announcement.withdrawnAt && <button className="am-primary am-delete" onClick={onWithdraw}><Icon name="trash" /> Thu hồi thông báo</button>}
      </div>
    </div>
  </Modal>;
}

/** AD-NOTI-05: how the emails went, the ones that did not go out and why, and "Gửi lại thư lỗi". */
function EmailDetail({ announcement, email, canManage, onChanged }: {
  announcement: Announcement; email: AnnouncementEmail; canManage: boolean; onChanged: (next: Announcement) => void;
}) {
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const summary = emailSummary(email);
  const retry = async () => {
    setBusy(true); setMessage(null);
    try {
      const result = await announcementRequest<{ announcement: Announcement; requeued: number }>(`/${encodeURIComponent(announcement.id)}/emails/retry`, { method: "POST", body: "{}" });
      setMessage(result.requeued
        ? { ok: true, text: `Đã xếp ${number(result.requeued)} email để gửi lại từ hộp thư ${result.announcement.email?.from ?? "Gmail của EduPath AI"}.` }
        : { ok: true, text: "Không còn email lỗi nào để gửi lại." });
      onChanged(result.announcement);
      setRevision((n) => n + 1);
    } catch (failure) { setMessage({ ok: false, text: (failure as Error).message }); }
    finally { setBusy(false); }
  };
  return <div className="an-email-detail">
    <p>Gửi từ {email.from ?? "hộp thư của cán bộ Khoa"} · đã gửi {summary.sent} sinh viên{summary.notes.length ? ` · ${summary.notes.join(" · ")}` : ""}.</p>
    {email.failed + email.noAddress > 0 && <EmailProblems id={announcement.id} revision={revision} />}
    {canManage && email.failed > 0 && !announcement.withdrawnAt && <button type="button" className="am-outline" disabled={busy} onClick={() => void retry()}>
      <Icon name="refresh" /> {busy ? "Đang xếp lại…" : "Gửi lại thư lỗi"}</button>}
    {message && <p className={message.ok ? "an-email-ok" : "admin-error"} role={message.ok ? "status" : "alert"}>{message.text}</p>}
  </div>;
}

/** The students an announcement was sent to by picking them (GET /:id/recipients), as they are now. */
export function RecipientList({ items }: { items: RecipientStudent[] }) {
  if (!items.length) return <p className="an-muted">Không còn tài khoản sinh viên nào trong danh sách này.</p>;
  return <div className="an-problems an-recipients"><table>
    <thead><tr><th scope="col">Sinh viên</th><th scope="col">MSSV</th><th scope="col">Lớp</th></tr></thead>
    <tbody>{items.map((item) => <tr key={item.id}>
      <td>{item.name}{item.hasEmail ? null : <small>Chưa có email</small>}</td>
      <td className="an-num">{item.studentCode ?? "—"}</td>
      <td className="an-num">{item.className ?? "—"}</td>
    </tr>)}</tbody>
  </table></div>;
}
function PickedRecipients({ id }: { id: string }) {
  const remote = useData<{ items: RecipientStudent[] }>(`${ANNOUNCEMENTS_API}/${encodeURIComponent(id)}/recipients`);
  return <div className="an-recipients-box"><Status {...remote} />{remote.data && <RecipientList items={remote.data.items} />}</div>;
}

/** The messages of an announcement that did not go out (GET /:id/emails). */
export function EmailProblemList({ items }: { items: EmailProblem[] }) {
  if (!items.length) return <p className="an-muted">Không có email lỗi.</p>;
  return <div className="an-problems"><table>
    <thead><tr><th scope="col">Sinh viên</th><th scope="col">MSSV</th><th scope="col">Lý do</th></tr></thead>
    <tbody>{items.map((item, index) => <tr key={`${item.studentCode ?? item.name}-${index}`}>
      <td>{item.name || "Không rõ tên"}{item.address && <small>{item.address}</small>}</td>
      <td className="an-num">{item.studentCode ?? "—"}</td>
      <td>{emailErrorText(item.status, item.error)}</td>
    </tr>)}</tbody>
  </table></div>;
}
function EmailProblems({ id, revision }: { id: string; revision: number }) {
  const remote = useData<{ items: EmailProblem[] }>(`${ANNOUNCEMENTS_API}/${encodeURIComponent(id)}/emails`, revision);
  return <>
    <Status {...remote} />
    {remote.data && <EmailProblemList items={remote.data.items} />}
  </>;
}

/** What withdrawing does to the emails: "2 email chưa gửi sẽ bị hủy; 298 email đã gửi không thu hồi được." or null. */
export function withdrawEmailText(email: AnnouncementEmail | null | undefined): string | null {
  if (!email) return null;
  const parts = [
    email.pending ? `${number(email.pending)} email chưa gửi sẽ bị hủy` : "",
    email.sent ? `${number(email.sent)} email đã gửi không thu hồi được` : "",
  ].filter(Boolean);
  return parts.length ? `${parts.join("; ")}.` : null;
}

function WithdrawDialog({ announcement, close, done }: { announcement: Announcement; close: () => void; done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const email = withdrawEmailText(announcement.email);
  return <Modal title="Thu hồi thông báo" onClose={close} busy={busy} size="sm">
    <div className="cm-dialog-body cm-form">
      <strong>{announcement.title}</strong>
      <p>Thông báo sẽ biến mất khỏi chuông của {reachedText(announcement)}. Việc thu hồi không hoàn tác được.</p>
      {email && <p className="an-confirm-email"><Icon name="mail" /><span>{email}</span></p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="cm-actions cm-dialog-actions">
        <button className="am-outline" disabled={busy} onClick={close}><Icon name="close" /> Hủy</button>
        <button className="am-primary am-delete" disabled={busy} onClick={async () => {
          setBusy(true); setError("");
          try { await announcementRequest(`/${encodeURIComponent(announcement.id)}/withdraw`, { method: "POST", body: "{}" }); done(); }
          catch (failure) { setError((failure as Error).message); }
          finally { setBusy(false); }
        }}><Icon name="trash" /> {busy ? "Đang thu hồi…" : "Thu hồi thông báo"}</button>
      </div>
    </div>
  </Modal>;
}

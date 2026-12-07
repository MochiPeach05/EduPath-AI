// The student's view of an announcement while it is written: the bell and the email.

import { useState } from "react";
import { Icon } from "../common/admin-account-shared";
import type { AnnouncementSender } from "../../shared/notification-types";
import { supportEmail } from "../../public-pages/public-information";
import { SENDERS, openLabel } from "./announcement-text";

/** The grey line under the email's button (ANNOUNCEMENT_NOTE of mail/messages.ts). */
export const MAIL_NOTE = "Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.";
/** The paragraphs of the email as messages.ts writes them: a blank line starts a new one; a single break stays inside. */
const mailParagraphs = (text: string) => text.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);

/**
 * The email a student receives (mail/messages.ts announcementMailMessage, in the frame of mail/email-layout.ts since
 * 2026-11-29), for the preview: the EduPath AI logo alone in the top corner, the coloured line, the title and who sends it,
 * the greeting, the text, the button and the grey note, then the signature as the school's emails sign and the school's own
 * footer banner, unchanged (2026-12-06).
 */
export function EmailPreview({ title, body, link, from, on, sender = "edupath" }: {
  title: string; body: string; link: string | null; from: string | null; on: boolean; sender?: AnnouncementSender;
}) {
  const heading = title.trim() || "Tiêu đề thông báo";
  const button = openLabel(link);
  const text = body.trim() || "Nội dung sẽ hiện ở đây khi sinh viên mở thư.";
  const who = SENDERS[sender];
  return <div className="an-mail">
    {!on && <p className="an-preview-off">Chưa bật kênh email: sinh viên chỉ nhận thông báo ở chuông.</p>}
    <div className="an-mail-frame">
      <dl className="an-mail-head">
        <div><dt>Tiêu đề</dt><dd><strong>[EduPath AI] {heading}</strong></dd></div>
        <div><dt>Từ</dt><dd>{from ?? "Gmail của EduPath AI"}</dd></div>
        <div><dt>Đến</dt><dd>Email trường của từng sinh viên</dd></div>
      </dl>
      <div className="an-mail-page">
        <div className="an-mail-card">
          <img className="an-mail-logo" src="/email-edupath-logo.png" alt="EduPath AI" width={126} height={42} />
          <div className="an-mail-body">
            <span className="an-mail-label">{who.mailLabel}</span>
            <strong className="an-mail-title">{heading}</strong>
            <span className="an-mail-meta">{who.name} · lúc bấm Gửi thông báo</span>
            <p>Xin chào <b>[họ tên sinh viên]</b>,</p>
            {mailParagraphs(text).map((part, index) => <p key={index}>{part}</p>)}
            <span className="an-mail-button">{button ? `${button} trên EduPath AI` : "Mở EduPath AI"}</span>
            <p className="an-mail-note">{MAIL_NOTE}</p>
          </div>
          <div className="an-mail-sign">
            <span>Thân mến,</span>
            <strong className="an-mail-from">{who.name.toLocaleUpperCase("vi-VN")}</strong>
            <span>Email hỗ trợ: {supportEmail} | vlu.edu.vn</span>
            <strong className="an-mail-school">TRƯỜNG ĐẠI HỌC VĂN LANG</strong>
            <span><b>Cơ sở chính:</b> 69/68 Đặng Thùy Trâm, P. Bình Lợi Trung, TP. HCM</span>
          </div>
          <img className="an-mail-footer" src="/email-vlu-footer.png" alt="Trường Đại học Văn Lang" width={598} height={100} />
        </div>
      </div>
    </div>
  </div>;
}

/** The student's view while the announcement is written: the bell (an unread row, then the opened notification) or the email. */
export function AnnouncementPreview({ title, body, link, email = false, from = null, sender = "edupath" }: {
  title: string; body: string; link: string | null; email?: boolean; from?: string | null; sender?: AnnouncementSender;
}) {
  const [view, setView] = useState<"bell" | "email">("bell");
  const who = SENDERS[sender];
  const heading = title.trim() || "Tiêu đề thông báo";
  const text = body.trim() || "Nội dung sẽ hiện ở đây khi sinh viên mở thông báo.";
  const button = openLabel(link);
  return <section className="cm-panel an-preview" aria-labelledby="an-preview-title">
    <div className="an-preview-head">
      <h2 id="an-preview-title">Sinh viên sẽ thấy</h2>
      <div className="an-seg an-seg-sm" role="group" aria-label="Xem trước">
        <button type="button" aria-pressed={view === "bell"} onClick={() => setView("bell")}><Icon name="bell" /> Chuông</button>
        <button type="button" aria-pressed={view === "email"} onClick={() => setView("email")}><Icon name="mail" /> Email</button>
      </div>
    </div>
    {view === "bell" ? <div className="an-bell">
      <div className="an-note-row">
        <span className={`an-note-icon an-note-icon-${sender}`} aria-hidden="true">{who.glyph}</span>
        <span className="an-note-text"><strong>{heading}</strong><small>{who.bell} · Vừa xong · chưa đọc</small></span>
        <span className="an-note-dot" aria-hidden="true" />
      </div>
      <div className="an-bell-detail">
        <span className={`an-bell-chip an-bell-chip-${sender}`}>{who.bell} · Vừa xong</span>
        <h3>{heading}</h3>
        <p className="an-preview-body">{text}</p>
        {button && <span className="an-preview-button">{button}</span>}
      </div>
      <p className="an-preview-note">Sinh viên thấy thông báo ở chuông trên thanh đầu trang, lọc được theo "{who.bell}", đánh dấu đã đọc hoặc xóa. Thông báo tự xóa sau 90 ngày.</p>
    </div> : <EmailPreview title={title} body={body} link={link} from={from} on={email} sender={sender} />}
  </section>;
}

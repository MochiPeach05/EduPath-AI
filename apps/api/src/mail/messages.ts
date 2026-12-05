// What a student receives by email (2026-11-23): an announcement the faculty sends with email (AD-NOTI-04; defaults the
// user approved: "[EduPath AI] <tiêu đề>", one message per student, replies go to the sending mailbox), and an automatic
// notification whose email an admin turned on in Thông báo tự động. The message holds the notification's title and text, a
// greeting by name, from whom and when, and a button to EduPath AI: nothing else about the student. Every message leaves
// from the connected Gmail (gmail.ts; 2026-11-29) in the frame of email-layout.ts (2026-11-29).
import { PORTAL_PAGES, isPortalPage } from "../notifications/model.js";
import { emailLayout, preheaderOf, vietnamTime, type MailMessage, type MailTone } from "./email-layout.js";

export { escapeHtml, vietnamTime, type InlineImage, type MailMessage, type MailResult } from "./email-layout.js";

export type AnnouncementMail = {
  to: string; name: string | null; title: string; body: string; link: string | null;
  /** Whose name it went out under (migration 068): EduPath AI, or the Khoa for announcements sent before 2026-12-06. */
  sender?: "khoa" | "edupath" | undefined;
  /** When the announcement was sent. */
  sentAt?: Date | string | null | undefined;
};
/** An automatic notification: its button's label too ("Mở Lộ trình học tập"), as the bell shows it, and its kind. */
export type NotificationMail = Omit<AnnouncementMail, "sender" | "sentAt"> & {
  linkLabel: string | null;
  kind?: string | null | undefined;
  createdAt?: Date | string | null | undefined;
};

/** The subject every email carries. */
export const announcementSubject = (title: string) => `[EduPath AI] ${title.replace(/\s+/g, " ").trim()}`;
/** The grey line under an announcement's button. */
export const ANNOUNCEMENT_NOTE = "Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.";
/** Who an announcement is from, by whose name it was sent under: its label, its line and its signature. */
export const ANNOUNCEMENT_SENDER = {
  khoa: { label: "Thông báo của Khoa", name: "Khoa Công nghệ Thông tin" },
  edupath: { label: "Thông báo từ EduPath AI", name: "EduPath AI" },
} as const;

/** The page a message opens and its address on the student portal; EduPath AI itself for any other link. */
function target(link: string | null, webOrigin: string) {
  const page = isPortalPage(link) ? link : null;
  return { page, href: new URL(`/dashboard${page ?? ""}`, `${webOrigin}/`).toString() };
}
const moment = (value: Date | string | null | undefined) => {
  if (!value) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : vietnamTime(at);
};
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function announcementMailMessage(mail: AnnouncementMail, webOrigin: string): MailMessage {
  const { page, href } = target(mail.link, webOrigin);
  const from = ANNOUNCEMENT_SENDER[mail.sender === "khoa" ? "khoa" : "edupath"];
  return emailLayout({
    to: mail.to,
    subject: announcementSubject(mail.title),
    preheader: preheaderOf(mail.body),
    label: { text: from.label, tone: "brand" },
    heading: oneLine(mail.title),
    meta: [from.name, moment(mail.sentAt) ?? ""],
    name: mail.name,
    body: mail.body,
    button: { label: page ? `Mở ${PORTAL_PAGES[page]} trên EduPath AI` : "Mở EduPath AI", href },
    note: ANNOUNCEMENT_NOTE,
    signature: from.name,
  });
}

/** What an automatic notification is about, as a student would say it, and the colour of its line: done, not done, or a heads-up. */
const KINDS: Readonly<Record<string, { label: string; tone: MailTone }>> = {
  transcript_ready: { label: "Bảng điểm", tone: "success" },
  transcript_failed: { label: "Bảng điểm", tone: "warning" },
  assessment_comment: { label: "Đánh giá năng lực", tone: "success" },
  roadmap_ready: { label: "Lộ trình AI", tone: "success" },
  roadmap_failed: { label: "Lộ trình AI", tone: "warning" },
  graduation_advice: { label: "Xét tốt nghiệp", tone: "success" },
  warning: { label: "Cảnh báo chậm tiến độ", tone: "warning" },
  catalog_updated: { label: "Cập nhật dữ liệu học tập", tone: "info" },
  advisor_action: { label: "Cố vấn học tập", tone: "info" },
};
/** The line above an automatic notification's title; "Thông báo" for an unknown kind. */
export const kindLine = (kind: string | null | undefined) => (kind ? KINDS[kind] : undefined) ?? { label: "Thông báo", tone: "info" as const };

/** An automatic notification: the bell's own button, then "trên EduPath AI" ("Mở Lộ trình học tập trên EduPath AI"). */
export function notificationMailMessage(mail: NotificationMail, webOrigin: string): MailMessage {
  const { page, href } = target(mail.link, webOrigin);
  const kind = kindLine(mail.kind);
  return emailLayout({
    to: mail.to,
    subject: announcementSubject(mail.title),
    preheader: preheaderOf(mail.body),
    label: { text: kind.label, tone: kind.tone },
    heading: oneLine(mail.title),
    meta: ["Thông báo tự động", moment(mail.createdAt) ?? ""],
    name: mail.name,
    body: mail.body,
    button: { label: page ? `${mail.linkLabel?.trim() || `Mở ${PORTAL_PAGES[page]}`} trên EduPath AI` : "Mở EduPath AI", href },
    note: "Thư này do EduPath AI gửi tự động khi bạn có thông báo mới; Khoa Công nghệ Thông tin chọn những loại thông báo được gửi qua email. Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.",
    signature: "EduPath AI",
  });
}

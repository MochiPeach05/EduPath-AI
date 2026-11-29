// What a student receives by email (2026-11-23): an announcement the faculty sends with email (AD-NOTI-04; defaults the
// user approved: "[EduPath AI] <tiêu đề>", one message per student, replies go to the sending mailbox), and an automatic
// notification whose email an admin turned on in Cài đặt thông báo. The message holds the notification's title and text, a
// greeting by name, when and from whom, and a button to EduPath AI: nothing else about the student. Every message leaves
// from the connected Gmail (gmail.ts; 2026-11-29) in the frame of email-layout.ts (2026-11-29, user: "Tôi muốn giao diện
// khi người dùng nhận mail phải đẹp như thế này").
import { PORTAL_PAGES, isPortalPage } from "../notifications/model.js";
import { NOTIFICATION_SETTINGS } from "../notifications/settings.js";
import { emailLayout, preheaderOf, vietnamTime, type MailMessage, type MailTone } from "./email-layout.js";

export { escapeHtml, vietnamTime, type InlineImage, type MailMessage, type MailResult } from "./email-layout.js";

export type AnnouncementMail = {
  to: string; name: string | null; title: string; body: string; link: string | null;
  /** Sent under EduPath AI's name (migration 068): the email names EduPath AI, never the Khoa. */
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

/** The note of an announcement's email, by whose name it was sent under. */
export const announcementFooter = (sender: AnnouncementMail["sender"]) => (sender === "edupath"
  ? "Thông báo do EduPath AI gửi. Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI."
  : "Thông báo của Khoa Công nghệ Thông tin, Trường Đại học Văn Lang, gửi qua EduPath AI. Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.");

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

export function announcementMailMessage(mail: AnnouncementMail, webOrigin: string): MailMessage {
  const { page, href } = target(mail.link, webOrigin);
  const own = mail.sender === "edupath";
  const sentAt = moment(mail.sentAt);
  return emailLayout({
    to: mail.to,
    subject: announcementSubject(mail.title),
    preheader: preheaderOf(mail.body),
    badge: { text: own ? "Thông báo từ EduPath AI" : "Thông báo của Khoa", tone: "brand" },
    heading: mail.title.replace(/\s+/g, " ").trim(),
    name: mail.name,
    body: mail.body,
    details: [
      ["Người gửi", own ? "EduPath AI" : "Khoa Công nghệ Thông tin"],
      ...(sentAt ? [["Thời gian gửi", sentAt] as const] : []),
      ...(page ? [["Xem trên EduPath AI", PORTAL_PAGES[page]!] as const] : []),
    ],
    note: announcementFooter(mail.sender),
    button: { label: page ? `Mở ${PORTAL_PAGES[page]} trên EduPath AI` : "Mở EduPath AI", href },
  });
}

/** The badge of an automatic notification, by its kind: done, not done, needs attention, or for information. */
const KIND_BADGES: Readonly<Record<string, { text: string; tone: MailTone }>> = {
  transcript_ready: { text: "Đã đọc xong", tone: "success" },
  transcript_failed: { text: "Chưa đọc được", tone: "warning" },
  assessment_comment: { text: "Đã có nhận xét", tone: "success" },
  roadmap_ready: { text: "Đã tạo xong", tone: "success" },
  roadmap_failed: { text: "Chưa tạo được", tone: "warning" },
  graduation_advice: { text: "Đã có lời khuyên", tone: "success" },
  warning: { text: "Cần chú ý", tone: "warning" },
  catalog_updated: { text: "Cập nhật", tone: "info" },
  advisor_action: { text: "Cố vấn học tập", tone: "info" },
};
/** The kind's name as Cài đặt thông báo names it ("Lộ trình AI"); null for an unknown one. */
export function kindLabel(kind: string | null | undefined): string | null {
  if (!kind) return null;
  const key = kind.startsWith("transcript_") ? "transcript" : kind.startsWith("roadmap_") ? "roadmap" : kind;
  return NOTIFICATION_SETTINGS.find((setting) => setting.key === key)?.label ?? null;
}

/** An automatic notification: the bell's own button, then "trên EduPath AI" ("Mở Lộ trình học tập trên EduPath AI"). */
export function notificationMailMessage(mail: NotificationMail, webOrigin: string): MailMessage {
  const { page, href } = target(mail.link, webOrigin);
  const badge = (mail.kind ? KIND_BADGES[mail.kind] : undefined) ?? { text: "Thông báo mới", tone: "info" as const };
  const label = kindLabel(mail.kind);
  const at = moment(mail.createdAt);
  return emailLayout({
    to: mail.to,
    subject: announcementSubject(mail.title),
    preheader: preheaderOf(mail.body),
    badge,
    heading: mail.title.replace(/\s+/g, " ").trim(),
    name: mail.name,
    body: mail.body,
    details: [
      ...(label ? [["Loại thông báo", label] as const] : []),
      ...(at ? [["Thời gian", at] as const] : []),
      ...(page ? [["Xem trên EduPath AI", PORTAL_PAGES[page]!] as const] : []),
    ],
    note: "Thư này do EduPath AI gửi tự động khi bạn có thông báo mới; Khoa Công nghệ Thông tin chọn những loại thông báo được gửi qua email. Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.",
    button: { label: page ? `${mail.linkLabel?.trim() || `Mở ${PORTAL_PAGES[page]}`} trên EduPath AI` : "Mở EduPath AI", href },
  });
}

// Paths, choices and wording of the announcement pages: recipients, reach, read and email texts (pure, tested).

import { majorOptions } from "../../shared/majors";
import type { Announcement, AnnouncementEmail, AnnouncementSender, AnnouncementTarget, EmailProblem, RecipientStudent } from "../../shared/notification-types";
import { formatVnDateTime } from "../../shared/display-format";
import { plainCode } from "./announcement-api";

export const COMPOSE_PATH = "/quantri/gui-thong-bao";
export const SENT_PATH = "/quantri/thong-bao-da-gui";
export const SETTINGS_PATH = "/quantri/cai-dat-thong-bao";

/** The choices of "Gửi đến": cohorts and the faculty's majors (programme codes of the MSSV, as student profiles hold them). */
export type AnnouncementOptions = { cohorts: string[]; majors: { code: string; name: string }[] };
/** Used until GET /options answers (or when it does not exist). */
export const FALLBACK_OPTIONS: AnnouncementOptions = {
  cohorts: ["K26", "K27", "K28", "K29", "K30", "K31", "K32"],
  majors: majorOptions.map((major) => ({ ...major })),
};
/** The student pages a notification can open, named as the student portal names them. */
export const PORTAL_PAGES: readonly { link: string; label: string }[] = [
  { link: "#overview", label: "Tổng quan" }, { link: "#profile", label: "Hồ sơ và bảng điểm" },
  { link: "#competency", label: "Đánh giá năng lực" }, { link: "#skill-gap", label: "Khoảng trống kỹ năng" },
  { link: "#career", label: "Định hướng nghề nghiệp" }, { link: "#roadmap", label: "Lộ trình học tập" },
  { link: "#curriculum", label: "Chương trình đào tạo" }, { link: "#plans", label: "Kế hoạch đào tạo" },
  { link: "#graduation", label: "Xét tốt nghiệp" }, { link: "#assistant", label: "Trợ lý AI" },
];
/** The server sends 6 messages every 15 seconds (apps/api/src/mail/worker.ts); the pages say "khoảng 25 thư mỗi phút". */
export const EMAILS_PER_MINUTE = 24;

/**
 * How each sender appears: the bell's icon and label, the page's name for it, and the email's last line (mail/messages.ts).
 * Every new announcement goes out as EduPath AI since 2026-12-06 (user: "Người gửi là kiểu hệ thống EduPath gửi á không phải
 * khoa cntt nha"); the Khoa's name stays for the ones sent before.
 */
export const SENDERS: Readonly<Record<AnnouncementSender, { glyph: string; bell: string; name: string; mailLabel: string }>> = {
  khoa: { glyph: "K", bell: "Từ Khoa", name: "Khoa Công nghệ Thông tin", mailLabel: "THÔNG BÁO CỦA KHOA" },
  edupath: { glyph: "i", bell: "Hệ thống", name: "EduPath AI", mailLabel: "THÔNG BÁO TỪ EDUPATH AI" },
};

/* ------------------------------------------------------------------ text */

/** The query of GET /reach: the chosen cohorts and majors, comma-separated; empty for every student. */
export function reachQuery(target: AnnouncementTarget): string {
  const params = new URLSearchParams();
  if (target.cohorts.length) params.set("cohorts", target.cohorts.join(","));
  if (target.majors.length) params.set("majors", target.majors.join(","));
  return params.toString();
}
/** The list with the value added, or without it when it was there. */
export const toggleValue = (list: readonly string[], value: string): string[] => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
/**
 * A major as "Gửi đến" names it: by the name GET /options gives it, else the faculty's own name for it, else
 * "Ngành khác (mã 7340201)" as the API names a programme outside the faculty's catalog — never the bare code (2026-11-04 QA).
 */
export function majorText(code: string, options: AnnouncementOptions): string {
  const named = (list: readonly { code: string; name: string }[]) => list.find((major) => major.code === code)?.name.trim();
  return named(options.majors) || named(majorOptions) || `Ngành khác (mã ${code})`;
}
/** Who receives it: "Tất cả sinh viên", "K29, K30", "Công nghệ thông tin" or "K29 · Công nghệ thông tin". */
export function targetText(target: AnnouncementTarget, options: AnnouncementOptions): string {
  const majors = target.majors.map((code) => majorText(code, options));
  const parts = [target.cohorts.join(", "), majors.join(", ")].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Tất cả sinh viên";
}
export const number = (value: number) => value.toLocaleString("vi-VN");
/** "204/312": students who read it out of those who received it. */
export const readText = (announcement: Pick<Announcement, "read" | "recipients">) => `${number(announcement.read)}/${number(announcement.recipients)}`;
/** The share read, 0–100, for the small bar beside it. */
export const readShare = (announcement: Pick<Announcement, "read" | "recipients">) =>
  (announcement.recipients > 0 ? Math.min(100, Math.round((announcement.read / announcement.recipients) * 100)) : 0);
/** "08:30 28/10/2026" in Vietnam time, as the other admin pages print a time. */
export function sentTime(iso: string): string {
  return formatVnDateTime(iso, "");
}
/** The name of the page a link opens ("Lộ trình học tập"); null for none or an unknown one. */
export const pageLabel = (link: string | null) => PORTAL_PAGES.find((page) => page.link === link)?.label ?? null;
/** The button the student sees for a page: "Mở Lộ trình học tập"; null without one. */
export const openLabel = (link: string | null) => (link ? `Mở ${pageLabel(link) ?? "trang liên quan"}` : null);
/** "Khoảng 312 sinh viên nhận được thông báo này." and its state. */
export function reachText(count: number | null, failed: boolean): { text: string; tone: "muted" | "warn" | "ok" } {
  if (failed) return { text: "Chưa tính được số sinh viên nhận. Bạn vẫn gửi được; hệ thống sẽ đếm lại khi gửi.", tone: "muted" };
  if (count === null) return { text: "Đang đếm số sinh viên nhận…", tone: "muted" };
  if (count === 0) return { text: "Không có sinh viên nào thuộc nhóm đã chọn. Hãy chọn khóa hoặc ngành khác.", tone: "warn" };
  return { text: `Khoảng ${number(count)} sinh viên nhận được thông báo này.`, tone: "ok" };
}
/** How many of them also get the email: "300 sinh viên nhận thêm email; 12 sinh viên chưa có địa chỉ email nên chỉ nhận ở chuông." */
export function emailReachText(count: number | null, withEmail: number | null): string | null {
  if (count === null || withEmail === null || count === 0) return null;
  const missing = Math.max(0, count - withEmail);
  const head = `${number(withEmail)} sinh viên nhận thêm email`;
  return missing ? `${head}; ${number(missing)} sinh viên chưa có địa chỉ email nên chỉ nhận ở chuông.` : `${head}.`;
}
/** Minutes the server needs for n messages. */
export const emailMinutes = (n: number) => Math.max(1, Math.ceil(n / EMAILS_PER_MINUTE));
/** The students an email can reach: every message except those of accounts without an address. */
export const deliverable = (email: AnnouncementEmail) => Math.max(0, email.total - email.noAddress);
/** "298/300" sent of those with an address, the share for the bar, and what else to say ("Đang gửi 2", "1 lỗi"…). */
export function emailSummary(email: AnnouncementEmail): { sent: string; share: number; notes: string[]; trouble: boolean } {
  const total = deliverable(email);
  const notes = [
    email.pending ? `Đang gửi ${number(email.pending)}` : "",
    email.failed ? `${number(email.failed)} lỗi` : "",
    email.noAddress ? `${number(email.noAddress)} chưa có email` : "",
    email.cancelled ? `${number(email.cancelled)} đã hủy` : "",
  ].filter(Boolean);
  return { sent: `${number(email.sent)}/${number(total)}`, share: total ? Math.min(100, Math.round((email.sent / total) * 100)) : 0, notes, trouble: email.failed > 0 };
}
/** Why a message did not go out, in words; Gmail's own code when there is no better text. */
export function emailErrorText(status: EmailProblem["status"], code: string | null): string {
  if (status === "no_address") return "Tài khoản chưa có địa chỉ email";
  switch (code) {
    case "grant_required": return "Chưa kết nối Gmail gửi thư, hoặc Google đã thu hồi quyền gửi thư";
    case "sender_missing": return "Tài khoản người gửi không còn";
    case "http_429": case "rateLimitExceeded": case "userRateLimitExceeded": case "dailyLimitExceeded": case "quotaExceeded":
      return "Hộp thư gửi đã chạm giới hạn số thư; đã thử lại nhiều lần";
    case "network_error": return "Không kết nối được máy chủ gửi thư; đã thử lại nhiều lần";
    case "token_failed": return "Không lấy được quyền gửi thư";
    default: {
      const safe = plainCode(code);
      if (safe && /^http_5\d\d$/.test(safe)) return "Máy chủ gửi thư gặp lỗi; đã thử lại nhiều lần";
      return safe ? `Không gửi được thư (mã ${safe})` : "Không gửi được thư";
    }
  }
}

/* ------------------------------------------------------------------ Chọn từng sinh viên (2026-11-25) */

/** "MSSV 2374802019901 · 71K29CNTT99": what tells two students of one name apart; "Chưa cập nhật MSSV" without a code. */
export function studentLine(student: Pick<RecipientStudent, "studentCode" | "className">): string {
  return [student.studentCode ? `MSSV ${student.studentCode}` : "Chưa cập nhật MSSV", student.className].filter(Boolean).join(" · ");
}
/** "Lương Khánh Vy, Tạ Minh Đức và 1 sinh viên khác": the picked students as the summary and the confirm dialog name them. */
export function pickedSummary(picked: readonly Pick<RecipientStudent, "name">[], shown = 2): string {
  if (!picked.length) return "Chưa chọn sinh viên nào";
  const names = picked.slice(0, Math.max(1, shown)).map((student) => student.name);
  const rest = picked.length - names.length;
  if (rest > 0) return `${names.join(", ")} và ${number(rest)} sinh viên khác`;
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} và ${names[names.length - 1]}` : names[0]!;
}
/** Who an announcement reached: "3 sinh viên được chọn", or "80 sinh viên (K29 · Công nghệ thông tin)". */
export const reachedText = (announcement: Pick<Announcement, "recipients" | "target" | "targetLabel">) =>
  (announcement.target.students?.length || announcement.target.picked
    ? `${number(announcement.recipients)} sinh viên được chọn` : `${number(announcement.recipients)} sinh viên (${announcement.targetLabel})`);
/** The count line of "Chọn từng sinh viên": exact, never "Khoảng". */
export function pickedReachText(count: number): { text: string; tone: "warn" | "ok" } {
  return count
    ? { text: `${number(count)} sinh viên được chọn nhận được thông báo này.`, tone: "ok" }
    : { text: "Chưa chọn sinh viên nào. Tìm và đánh dấu những sinh viên cần gửi.", tone: "warn" };
}
/** Students listed per search (the API allows up to 50). */
export const STUDENT_RESULTS = 20;
/** The line above the search results: loading (results null), failed, none, the first ones, or how many match. */
export function searchStatus(query: string, results: number | null, failed: boolean): string {
  if (failed) return "Chưa tìm được sinh viên. Vui lòng thử lại.";
  if (results === null) return "Đang tìm sinh viên…";
  if (!results) return query.trim() ? "Không có sinh viên phù hợp. Thử từ khóa khác." : "Chưa có sinh viên nào nhận được thông báo.";
  if (!query.trim()) return `${number(results)} sinh viên đầu tiên theo tên. Gõ họ tên, MSSV hoặc lớp để tìm sinh viên khác.`;
  return results >= STUDENT_RESULTS ? `${number(results)} sinh viên phù hợp đầu tiên; gõ thêm để thu hẹp.` : `${number(results)} sinh viên phù hợp.`;
}

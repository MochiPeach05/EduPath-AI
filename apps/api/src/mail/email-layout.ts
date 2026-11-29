// The frame every email of EduPath AI is drawn in (2026-11-29, user: "Tôi muốn giao diện khi người dùng nhận mail phải đẹp
// như thế này … các bộ khung xung quanh như vậy là mặc định luôn á"): a grey page and a white card with the EduPath AI logo,
// a red rule, a coloured badge, the title, a greeting, the text, a table of details, a coloured note and a red button, then
// the school's contacts and a navy band with the Van Lang logo. Tables and inline styles only, so Gmail and Outlook draw it
// alike. The two logos travel inside the message (Content-ID), so they show while the server sleeps and no client asks to
// "download pictures"; a plain-text copy goes with the HTML. The frame never names the Khoa: an announcement sent under
// EduPath AI's name must not read as the Khoa's (2026-11-25), so only what an email says names its sender.
import { readFileSync } from "node:fs";

/** A picture inside the message, shown where the HTML says `cid:<cid>`. */
export type InlineImage = { cid: string; filename: string; contentType: "image/png"; data: Buffer };
/** One email: to whom, its subject, its HTML and, when given, its plain text and the pictures inside it. */
export type MailMessage = { to: string; subject: string; html: string; text?: string; images?: InlineImage[] };
/** code: Gmail's reason ("userRateLimitExceeded", "invalidArgument"…), "http_<status>" or "network_error". */
export type MailResult = { ok: true } | { ok: false; status: number; code: string };

/** Text made safe inside HTML. */
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** "09:15 23/11/2026" in Vietnam time, as every page writes a moment. */
export function vietnamTime(at: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", hourCycle: "h23",
  }).formatToParts(at).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`;
}

const FONT = "'Segoe UI',Arial,Helvetica,sans-serif";
/** The site's own colours: the brand red of the buttons and the navy of the public footer. */
const COLOR = { red: "#b51639", navy: "#010433", ink: "#1f2330", muted: "#667085", line: "#e6e8ee", page: "#f2f3f7", panel: "#f8f9fb" } as const;

/** What the badge and the note say about the message: done, needs attention, for information, or from the school. */
export type MailTone = "success" | "warning" | "info" | "brand";
const TONE: Readonly<Record<MailTone, { badge: string; badgeText: string; note: string; bar: string }>> = {
  success: { badge: "#e6f4ea", badgeText: "#1e7b3c", note: "#eef8f1", bar: "#2f9e57" },
  warning: { badge: "#fff1dc", badgeText: "#9a5200", note: "#fff7ea", bar: "#e08a00" },
  info: { badge: "#e8effc", badgeText: "#1f4fbf", note: "#f0f5fe", bar: "#3d6fd9" },
  brand: { badge: "#fbe8ed", badgeText: "#b51639", note: "#fdf1f4", bar: "#b51639" },
};

/** The school's contacts as the site's footers print them (apps/web/src/App.tsx; supportEmail of public-information.ts). */
export const SUPPORT_EMAIL = "hotrosinhvien@vlu.edu.vn";
const CAMPUSES = [
  ["Cơ sở chính", "69/68 Đặng Thùy Trâm, P. Bình Lợi Trung, TP. HCM"],
  ["Cơ sở 1", "45 Nguyễn Khắc Nhu, P. Cầu Ông Lãnh, TP. HCM"],
  ["Cơ sở 2", "233A Phan Văn Trị, P. Bình Lợi Trung, TP. HCM"],
] as const;
const SUBTITLE = "Hệ thống đánh giá năng lực và tư vấn lộ trình học tập – Trường Đại học Văn Lang";
const TAGLINE = "AI ĐỒNG HÀNH · HỌC TẬP BỨT PHÁ";

/** The logos, from the site's public folder (apps/web/public, ASSETS.md); a file that cannot be read leaves its text. */
const IMAGE_DIR = new URL("../../../web/public/", import.meta.url);
const LOGOS = {
  edupath: { file: "email-edupath-logo.png", cid: "edupath-logo@edupath-ai", alt: "EduPath AI", width: 210, height: 70 },
  vlu: { file: "email-vlu-logo-white.png", cid: "vlu-logo@edupath-ai", alt: "Trường Đại học Văn Lang", width: 126, height: 32 },
} as const;
type LogoKey = keyof typeof LOGOS;
const logoFiles = new Map<LogoKey, Buffer | null>();
function logoFile(key: LogoKey): Buffer | null {
  if (!logoFiles.has(key)) {
    let data: Buffer | null = null;
    try { data = readFileSync(new URL(LOGOS[key].file, IMAGE_DIR)); } catch { data = null; }
    logoFiles.set(key, data);
  }
  return logoFiles.get(key) ?? null;
}

export type EmailLayout = {
  to: string;
  subject: string;
  /** The line inbox lists show after the subject. */
  preheader: string;
  badge: { text: string; tone: MailTone };
  heading: string;
  /** The greeting's name; null: "Xin chào bạn,". */
  name: string | null;
  /** The text: a blank line starts a new paragraph, a single break stays a line break. */
  body: string;
  /** Label and value rows of the box under the text. */
  details?: readonly (readonly [string, string])[];
  /** The coloured note under the details, in the badge's tone. */
  note?: string;
  button?: { label: string; href: string };
};

const paragraphsOf = (text: string) => text.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
/** The inbox preview: the start of the text on one line. */
export const preheaderOf = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line;
};

/** The email in EduPath AI's frame: HTML, its plain text and the logos inside it. */
export function emailLayout(layout: EmailLayout): MailMessage {
  const tone = TONE[layout.badge.tone];
  const details = layout.details ?? [];
  const images: InlineImage[] = [];
  const logo = (key: LogoKey, fallback: string) => {
    const meta = LOGOS[key];
    const data = logoFile(key);
    if (!data) return fallback;
    images.push({ cid: meta.cid, filename: meta.file, contentType: "image/png", data });
    return `<img src="cid:${meta.cid}" width="${meta.width}" height="${meta.height}" alt="${escapeHtml(meta.alt)}" style="display:block;border:0;outline:none;text-decoration:none;width:${meta.width}px;height:${meta.height}px;">`;
  };
  const text = (size: number, extra = "") => `font-family:${FONT};font-size:${size}px;line-height:1.6;color:${COLOR.ink};${extra}`;
  const paragraph = (html: string) => `<p style="margin:0 0 14px;${text(15, "line-height:1.65;")}">${html}</p>`;
  const greeting = layout.name ? `Xin chào <strong>${escapeHtml(layout.name)}</strong>,` : "Xin chào bạn,";
  const body = paragraphsOf(layout.body).map((part) => paragraph(escapeHtml(part).replace(/\n/g, "<br>"))).join("\n");
  const rows = details.map(([label, value], index) => {
    const pad = `padding:${index === 0 ? 14 : 5}px 16px ${index === details.length - 1 ? 14 : 5}px;`;
    return `<tr><td width="38%" valign="top" style="${pad}${text(14, `line-height:1.5;color:${COLOR.muted};`)}">${escapeHtml(label)}</td>`
      + `<td valign="top" style="${pad}${text(14, "line-height:1.5;font-weight:700;")}">${escapeHtml(value)}</td></tr>`;
  }).join("\n");
  const detailsHtml = rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.panel}" style="margin:6px 0 0;background-color:${COLOR.panel};border:1px solid ${COLOR.line};border-radius:10px;border-collapse:separate;">
${rows}
</table>` : "";
  const noteHtml = layout.note ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-collapse:separate;">
<tr><td bgcolor="${tone.note}" style="background-color:${tone.note};border-left:4px solid ${tone.bar};border-radius:8px;padding:14px 18px;${text(14)}">${escapeHtml(layout.note)}</td></tr>
</table>` : "";
  const buttonHtml = layout.button ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:26px auto 4px;">
<tr><td align="center" bgcolor="${COLOR.red}" style="background-color:${COLOR.red};border-radius:8px;"><a href="${escapeHtml(layout.button.href)}" target="_blank" style="display:inline-block;padding:13px 28px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(layout.button.label)}</a></td></tr>
</table>` : "";
  const contacts = [
    `<p style="margin:0 0 4px;${text(13, "font-weight:700;letter-spacing:0.02em;")}">TRƯỜNG ĐẠI HỌC VĂN LANG</p>`,
    `<p style="margin:0;${text(13, "line-height:1.7;")}"><strong>Hỗ trợ:</strong> <a href="mailto:${SUPPORT_EMAIL}" style="color:${COLOR.red};text-decoration:underline;">${SUPPORT_EMAIL}</a> | <a href="https://www.vlu.edu.vn" target="_blank" style="color:${COLOR.ink};text-decoration:none;">vlu.edu.vn</a></p>`,
    ...CAMPUSES.map(([name, address]) => `<p style="margin:0;${text(13, "line-height:1.7;")}"><strong>${name}:</strong> ${address}</p>`),
  ].join("\n");
  const header = logo("edupath", `<span style="font-family:${FONT};font-size:26px;font-weight:800;color:${COLOR.red};">EduPath AI</span>`);
  const band = logo("vlu", `<span style="font-family:${FONT};font-size:14px;font-weight:700;color:#ffffff;">VĂN LANG</span>`);
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${escapeHtml(layout.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.page};">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(layout.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.page}" style="background-color:${COLOR.page};">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid ${COLOR.line};border-radius:14px;border-collapse:separate;">
<tr><td style="padding:26px 32px 18px;">
${header}
<p style="margin:10px 0 0;${text(13, `line-height:1.5;color:${COLOR.muted};`)}">${SUBTITLE}</p>
</td></tr>
<tr><td height="3" bgcolor="${COLOR.red}" style="height:3px;line-height:3px;font-size:0;background-color:${COLOR.red};">&nbsp;</td></tr>
<tr><td style="padding:28px 32px 26px;">
<span style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:${tone.badge};font-family:${FONT};font-size:12px;font-weight:700;line-height:1.5;color:${tone.badgeText};">${escapeHtml(layout.badge.text)}</span>
<h1 style="margin:14px 0 10px;font-family:${FONT};font-size:24px;line-height:1.3;font-weight:700;color:${COLOR.ink};">${escapeHtml(layout.heading)}</h1>
${paragraph(greeting)}
${body}
${detailsHtml}
${noteHtml}
${buttonHtml}
</td></tr>
<tr><td style="padding:22px 32px;border-top:1px solid ${COLOR.line};">
${contacts}
</td></tr>
<tr><td bgcolor="${COLOR.navy}" style="background-color:${COLOR.navy};padding:16px 32px;border-radius:0 0 13px 13px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="padding-right:16px;border-right:1px solid #4a4f7a;">${band}</td>
<td valign="middle" style="padding-left:16px;font-family:${FONT};font-size:11px;font-weight:600;letter-spacing:0.12em;line-height:1.4;color:#ffffff;">${TAGLINE}</td>
</tr></table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const plain = [
    layout.heading, "",
    layout.name ? `Xin chào ${layout.name},` : "Xin chào bạn,", "",
    ...paragraphsOf(layout.body).flatMap((part) => [part, ""]),
    ...(details.length ? [...details.map(([label, value]) => `${label}: ${value}`), ""] : []),
    ...(layout.note ? [layout.note, ""] : []),
    ...(layout.button ? [`${layout.button.label}: ${layout.button.href}`, ""] : []),
    "--",
    "EduPath AI · Trường Đại học Văn Lang",
    `Hỗ trợ: ${SUPPORT_EMAIL} | vlu.edu.vn`,
  ].join("\n");
  return { to: layout.to, subject: layout.subject, html, text: plain, ...(images.length ? { images } : {}) };
}

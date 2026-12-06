// The frame every email of EduPath AI is drawn in (2026-11-29). The user first sent a sample email ("Tôi muốn giao diện khi
// người dùng nhận mail phải đẹp như thế này … các bộ khung xung quanh như vậy là mặc định luôn á"), then asked for a frame
// that is only alike, never a copy, with two of the school's own emails as models ("Giao diện tương tự thôi chứ không người
// ta bảo copy … phần trên thì để logo ở góc thôi không có dấu gạch ngang nữa"): a grey page and a white card with the
// EduPath AI logo alone in its top corner, a small coloured line saying what the message is, the title and a grey line of
// who and when, the greeting, the text, a red button and a grey note, then a signature as the school's emails sign
// ("Thân mến," and the sender in red, the support address, the school and its campuses) and, at the foot, the school's own
// email footer banner exactly as the user supplied it (2026-12-06: "Cái phần footer của gửi email phải giữ nguyên chứ không
// có biến tấu gì lại hết đó"; it replaced a navy band of our own). Tables and inline styles only, so Gmail and Outlook draw
// it alike. The logo and the banner travel inside the message (Content-ID), so they show while the server sleeps and no
// client asks to "download pictures"; a plain-text copy goes with the HTML. The frame itself never names the Khoa: an announcement sent under EduPath AI's name must not read as the
// Khoa's (2026-11-25), so only the message's own label, line and signature name its sender.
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
const COLOR = { red: "#b51639", navy: "#010433", ink: "#1f2330", muted: "#667085", line: "#e6e8ee", page: "#f2f3f7" } as const;

/** The colour of the line above the title: done, needs attention, for information, or from the school. */
export type MailTone = "success" | "warning" | "info" | "brand";
const TONE: Readonly<Record<MailTone, string>> = { success: "#1e7b3c", warning: "#a35a00", info: "#1f4fbf", brand: COLOR.red };

/** The school's contacts as the site's footers print them (apps/web/src/App.tsx; supportEmail of public-information.ts). */
export const SUPPORT_EMAIL = "hotrosinhvien@vlu.edu.vn";
const CAMPUSES = [
  ["Cơ sở chính", "69/68 Đặng Thùy Trâm, P. Bình Lợi Trung, TP. HCM"],
  ["Cơ sở 1", "45 Nguyễn Khắc Nhu, P. Cầu Ông Lãnh, TP. HCM"],
  ["Cơ sở 2", "233A Phan Văn Trị, P. Bình Lợi Trung, TP. HCM"],
] as const;

/**
 * The logo and the school's footer banner, from the site's public folder (apps/web/public, ASSETS.md); a logo that cannot
 * be read leaves its text, a banner that cannot be read leaves nothing. The banner file is the user's own, never redrawn.
 */
const IMAGE_DIR = new URL("../../../web/public/", import.meta.url);
const LOGOS = {
  edupath: { file: "email-edupath-logo.png", cid: "edupath-logo@edupath-ai", alt: "EduPath AI", width: 168, height: 56 },
  footer: { file: "email-vlu-footer.png", cid: "vlu-footer@edupath-ai", alt: "Trường Đại học Văn Lang", width: 598, height: 100 },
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
  /** The small coloured line above the title: what the message is ("Thông báo của Khoa", "Lộ trình AI"). */
  label: { text: string; tone: MailTone };
  heading: string;
  /** The grey line under the title, its parts joined by " · ": who sent it and when. */
  meta?: readonly string[];
  /** The greeting's name; null: "Xin chào bạn,". */
  name: string | null;
  /** The text: a blank line starts a new paragraph, a single break stays a line break. */
  body: string;
  button?: { label: string; href: string };
  /** A grey line under the button. */
  note?: string;
  /** Who signs under "Thân mến,", in red as the school's own emails sign ("Khoa Công nghệ Thông tin", "EduPath AI"). */
  signature: string;
};

const paragraphsOf = (text: string) => text.replace(/\r\n?/g, "\n").split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
/** The inbox preview: the start of the text on one line. */
export const preheaderOf = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line;
};
const upper = (text: string) => text.toLocaleUpperCase("vi-VN");

/** The email in EduPath AI's frame: HTML, its plain text and the logos inside it. */
export function emailLayout(layout: EmailLayout): MailMessage {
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
  const meta = (layout.meta ?? []).filter(Boolean).join(" · ");
  const greeting = layout.name ? `Xin chào <strong>${escapeHtml(layout.name)}</strong>,` : "Xin chào bạn,";
  const body = paragraphsOf(layout.body).map((part) => paragraph(escapeHtml(part).replace(/\n/g, "<br>"))).join("\n");
  const buttonHtml = layout.button ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 2px;">
<tr><td bgcolor="${COLOR.red}" style="background-color:${COLOR.red};border-radius:8px;"><a href="${escapeHtml(layout.button.href)}" target="_blank" style="display:inline-block;padding:12px 24px;font-family:${FONT};font-size:15px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(layout.button.label)}</a></td></tr>
</table>` : "";
  const noteHtml = layout.note ? `<p style="margin:16px 0 0;${text(13, `line-height:1.6;color:${COLOR.muted};`)}">${escapeHtml(layout.note)}</p>` : "";
  const signature = [
    `<p style="margin:0 0 4px;${text(14)}">Thân mến,</p>`,
    `<p style="margin:0;${text(14, `font-weight:700;letter-spacing:0.02em;color:${COLOR.red};`)}">${escapeHtml(upper(layout.signature))}</p>`,
    `<p style="margin:0 0 14px;${text(13, "line-height:1.7;")}">Email hỗ trợ: <a href="mailto:${SUPPORT_EMAIL}" style="color:${COLOR.red};text-decoration:underline;">${SUPPORT_EMAIL}</a> | <a href="https://www.vlu.edu.vn" target="_blank" style="color:${COLOR.ink};text-decoration:none;">vlu.edu.vn</a></p>`,
    `<p style="margin:0;${text(13, `font-weight:700;letter-spacing:0.02em;color:${COLOR.navy};`)}">TRƯỜNG ĐẠI HỌC VĂN LANG</p>`,
    ...CAMPUSES.map(([name, address]) => `<p style="margin:0;${text(13, "line-height:1.7;")}"><strong>${name}:</strong> ${address}</p>`),
  ].join("\n");
  const header = logo("edupath", `<span style="font-family:${FONT};font-size:24px;font-weight:800;color:${COLOR.red};">EduPath AI</span>`);
  // The banner fills the card's inner width (600 less its two 1-px borders) and shrinks with it on a phone.
  const footerData = logoFile("footer");
  if (footerData) images.push({ cid: LOGOS.footer.cid, filename: LOGOS.footer.file, contentType: "image/png", data: footerData });
  const footer = footerData ? `<tr><td style="padding:0;font-size:0;line-height:0;border-radius:0 0 13px 13px;">
<img src="cid:${LOGOS.footer.cid}" width="${LOGOS.footer.width}" height="${LOGOS.footer.height}" alt="${escapeHtml(LOGOS.footer.alt)}" style="display:block;border:0;outline:none;text-decoration:none;width:100%;max-width:${LOGOS.footer.width}px;height:auto;border-radius:0 0 13px 13px;">
</td></tr>` : "";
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
<tr><td style="padding:26px 36px 0;">
${header}
</td></tr>
<tr><td style="padding:26px 36px 10px;">
<p style="margin:0 0 8px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.08em;line-height:1.4;color:${TONE[layout.label.tone]};">${escapeHtml(upper(layout.label.text))}</p>
<h1 style="margin:0;font-family:${FONT};font-size:24px;line-height:1.3;font-weight:700;color:${COLOR.ink};">${escapeHtml(layout.heading)}</h1>
${meta ? `<p style="margin:8px 0 0;${text(13, `line-height:1.5;color:${COLOR.muted};`)}">${escapeHtml(meta)}</p>` : ""}
<div style="height:22px;line-height:22px;font-size:0;">&nbsp;</div>
${paragraph(greeting)}
${body}
${buttonHtml}
${noteHtml}
</td></tr>
<tr><td style="padding:22px 36px 26px;">
${signature}
</td></tr>
${footer}
</table>
</td></tr>
</table>
</body>
</html>`;
  const plain = [
    layout.heading,
    ...(meta ? [meta] : []), "",
    layout.name ? `Xin chào ${layout.name},` : "Xin chào bạn,", "",
    ...paragraphsOf(layout.body).flatMap((part) => [part, ""]),
    ...(layout.button ? [`${layout.button.label}: ${layout.button.href}`, ""] : []),
    ...(layout.note ? [layout.note, ""] : []),
    "Thân mến,",
    upper(layout.signature),
    `Email hỗ trợ: ${SUPPORT_EMAIL} | vlu.edu.vn`,
    "Trường Đại học Văn Lang",
  ].join("\n");
  return { to: layout.to, subject: layout.subject, html, text: plain, ...(images.length ? { images } : {}) };
}

// Gửi email qua Gmail (người dùng 29/11/2026: "tôi không muốn dùng mail này nữa tôi muốn chuyển qua dùng gmail tôi đã tạo 1
// gmail … để phục vụ việc gửi mail đi"). One Gmail account of EduPath AI sends every email: the faculty's announcements and
// the automatic notifications. An admin connects it once on Google's consent page (Cài đặt thông báo → "Kết nối Gmail")
// with the scope gmail.send alone, so EduPath AI can send but never read the mailbox (the user chose this over an app
// password, which opens the whole account). Google's refresh token is kept encrypted (gmail-store.ts) and renewed into
// an access token when mail goes out. Render's free plan blocks SMTP, so mail goes over HTTPS to the Gmail API.
import { createHash, randomBytes } from "node:crypto";
import { escapeHtml, vietnamTime, type MailMessage, type MailResult } from "./graph-mail.js";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
/** The name the students' mailboxes show for every message. */
export const GMAIL_FROM_NAME = "EduPath AI";

/** GOOGLE_MAIL_CLIENT_ID and GOOGLE_MAIL_CLIENT_SECRET (Render), and the callback Google sends the admin back to. */
export type GmailConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** Why Gmail cannot send now: not_connected, grant_required (Google refused the stored permission), or a temporary code. */
export class GmailError extends Error {
  public constructor(public readonly code: string, public readonly status = 0) {
    super(code);
    this.name = "GmailError";
  }
}

/** The connect request kept in the session until Google sends the admin back (auth/router.ts /google/callback). */
export type GmailConnectTransaction = { state: string; verifier: string; createdAt: number };

export function createGmailTransaction(now = Date.now()): GmailConnectTransaction {
  return { state: randomBytes(24).toString("base64url"), verifier: randomBytes(48).toString("base64url"), createdAt: now };
}

/** A request left more than 10 minutes on Google's page is refused, like Microsoft's consent. */
export const gmailTransactionFresh = (transaction: GmailConnectTransaction, now = Date.now()) =>
  now - transaction.createdAt >= 0 && now - transaction.createdAt <= 10 * 60_000;

/** Google's consent page: the address and gmail.send, offline access (a refresh token every time), PKCE S256. */
export function gmailConsentUrl(config: GmailConfig, transaction: GmailConnectTransaction): string {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", `openid email ${GMAIL_SEND_SCOPE}`);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", transaction.state);
  url.searchParams.set("code_challenge", createHash("sha256").update(transaction.verifier).digest("base64url"));
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

const SAFE_CODE = /^[A-Za-z0-9_.-]{1,80}$/;
const safeCode = (value: unknown, fallback: string) => (typeof value === "string" && SAFE_CODE.test(value) ? value : fallback);

type TokenAnswer = { access_token?: unknown; expires_in?: unknown; refresh_token?: unknown; scope?: unknown; id_token?: unknown; error?: unknown };

async function tokenRequest(fields: Record<string, string>, fetchImpl: typeof fetch): Promise<TokenAnswer> {
  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new GmailError("network_error");
  }
  const body = await response.json().catch(() => ({})) as TokenAnswer;
  if (response.ok) return body;
  // invalid_grant: the permission was taken back on the Google account, or it expired.
  if (body.error === "invalid_grant") throw new GmailError("grant_required", response.status);
  throw new GmailError(safeCode(body.error, `http_${response.status}`), response.status);
}

/** The address of Google's ID token (received straight from Google's token endpoint over TLS, so not signature-checked). */
export function idTokenEmail(idToken: unknown, clientId: string): string | null {
  if (typeof idToken !== "string") return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
    const issuer = payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com";
    const audience = payload.aud === clientId || (Array.isArray(payload.aud) && payload.aud.includes(clientId));
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    return issuer && audience && payload.email_verified === true && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null;
  } catch {
    return null;
  }
}

export type GmailGrant = { address: string; refreshToken: string; accessToken: string; expiresAt: number };

/** The code Google gave back for the consent: a refresh token, the address, and gmail.send among the scopes granted. */
export async function exchangeGmailCode(config: GmailConfig, code: string, verifier: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<GmailGrant> {
  const body = await tokenRequest({
    grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.redirectUri,
    client_id: config.clientId, client_secret: config.clientSecret,
  }, fetchImpl);
  const scopes = typeof body.scope === "string" ? body.scope.split(/\s+/) : [];
  if (!scopes.includes(GMAIL_SEND_SCOPE)) throw new GmailError("scope_missing");
  if (typeof body.access_token !== "string" || !body.access_token) throw new GmailError("no_access_token");
  if (typeof body.refresh_token !== "string" || !body.refresh_token) throw new GmailError("no_refresh_token");
  const address = idTokenEmail(body.id_token, config.clientId);
  if (!address) throw new GmailError("no_email");
  const seconds = typeof body.expires_in === "number" ? body.expires_in : 3600;
  return { address, refreshToken: body.refresh_token, accessToken: body.access_token, expiresAt: now + seconds * 1000 };
}

/** A new access token from the stored refresh token; GmailError grant_required once Google refuses it. */
export async function refreshGmailToken(config: GmailConfig, refreshToken: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<{ accessToken: string; expiresAt: number }> {
  const body = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret }, fetchImpl);
  if (typeof body.access_token !== "string" || !body.access_token) throw new GmailError("no_access_token");
  const seconds = typeof body.expires_in === "number" ? body.expires_in : 3600;
  return { accessToken: body.access_token, expiresAt: now + seconds * 1000 };
}

/** A header value in RFC 2047 encoded words of at most 45 UTF-8 bytes each, never splitting a character. */
export function encodeHeader(text: string): string {
  const clean = text.replace(/[\r\n]+/g, " ");
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  const words: string[] = [];
  let chunk = "";
  for (const character of clean) {
    if (Buffer.byteLength(chunk + character, "utf8") > 45) { words.push(chunk); chunk = ""; }
    chunk += character;
  }
  if (chunk) words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${Buffer.from(word, "utf8").toString("base64")}?=`).join("\r\n ");
}

/** The message as Gmail's API takes it: an RFC 2822 text with an HTML body in base64, the whole base64url-encoded. */
export function gmailRaw(from: { name: string; address: string }, message: MailMessage): string {
  const address = (value: string) => value.replace(/[\r\n<>",]/g, "").trim();
  const body = Buffer.from(message.html, "utf8").toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
  const text = [
    `From: "${from.name.replace(/["\r\n]/g, "")}" <${address(from.address)}>`,
    `To: ${address(message.to)}`,
    `Subject: ${encodeHeader(message.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
  return Buffer.from(text, "utf8").toString("base64url");
}

/** Gmail's limits answered with 403 or 429: worth another try later, like Graph's 429. */
const LIMIT_REASONS: ReadonlySet<string> = new Set(["rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded", "quotaExceeded"]);

/** POST /gmail/v1/users/me/messages/send. code: Gmail's reason ("invalidArgument", "dailyLimitExceeded"…), else http_<status>. */
export async function sendGmail(accessToken: string, from: { name: string; address: string }, message: MailMessage, fetchImpl: typeof fetch = fetch): Promise<MailResult> {
  let response: Response;
  try {
    response = await fetchImpl(GMAIL_SEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: gmailRaw(from, message) }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return { ok: false, status: 0, code: "network_error" };
  }
  if (response.ok) return { ok: true };
  const body = await response.json().catch(() => null) as { error?: { errors?: { reason?: unknown }[]; status?: unknown } } | null;
  const reason = body?.error?.errors?.[0]?.reason ?? body?.error?.status;
  const code = safeCode(reason, `http_${response.status}`);
  return { ok: false, status: LIMIT_REASONS.has(code) ? 429 : response.status, code };
}

/** What the pages show about the connected Gmail (gmail-store.ts). */
export type GmailStatus = { address: string; connectedAt: string; connectedBy: string | null; lastError: string | null };
/** The connected mailbox, ready to send. */
export type OpenGmail = { address: string; send(message: MailMessage): Promise<MailResult> };

/** Everything the routers and the mail worker need of Gmail; GmailMailbox below, or a fake in tests. */
export interface GmailService {
  status(): Promise<GmailStatus | null>;
  /** Throws GmailError not_connected, grant_required (also marked on the stored permission) or a temporary code. */
  open(): Promise<OpenGmail>;
  consentUrl(transaction: GmailConnectTransaction): string;
  /** Exchanges Google's code, keeps the permission encrypted and names the automatic emails' sender when none is. */
  connect(code: string, verifier: string, userId: string): Promise<GmailStatus>;
  disconnect(): Promise<boolean>;
}

/** Where GmailMailbox keeps the permission (gmail-store.ts PostgresGmailStore, or a fake in tests). */
export interface GmailStore {
  status(): Promise<GmailStatus | null>;
  /** null when there is none, or it can no longer be read (SESSION_SECRET changed). */
  load(): Promise<{ address: string; refreshToken: string } | null>;
  save(address: string, refreshToken: string, userId: string): Promise<void>;
  remove(): Promise<boolean>;
  markFailed(code: string): Promise<void>;
}

/** Gmail with the stored permission; the access token is kept in memory until a minute before it expires. */
export class GmailMailbox implements GmailService {
  private cached: { refreshToken: string; accessToken: string; expiresAt: number } | null = null;

  public constructor(
    private readonly config: GmailConfig,
    private readonly store: GmailStore,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  public status(): Promise<GmailStatus | null> {
    return this.store.status();
  }

  public consentUrl(transaction: GmailConnectTransaction): string {
    return gmailConsentUrl(this.config, transaction);
  }

  public async connect(code: string, verifier: string, userId: string): Promise<GmailStatus> {
    const grant = await exchangeGmailCode(this.config, code, verifier, this.fetchImpl, this.now());
    await this.store.save(grant.address, grant.refreshToken, userId);
    this.cached = { refreshToken: grant.refreshToken, accessToken: grant.accessToken, expiresAt: grant.expiresAt };
    return (await this.store.status()) ?? { address: grant.address, connectedAt: new Date(this.now()).toISOString(), connectedBy: null, lastError: null };
  }

  public async disconnect(): Promise<boolean> {
    this.cached = null;
    return this.store.remove();
  }

  public async open(): Promise<OpenGmail> {
    const stored = await this.store.load();
    if (!stored) {
      if (await this.store.status()) {
        await this.store.markFailed("grant_required");
        throw new GmailError("grant_required");
      }
      throw new GmailError("not_connected");
    }
    let token = this.cached && this.cached.refreshToken === stored.refreshToken && this.cached.expiresAt - 60_000 > this.now() ? this.cached.accessToken : null;
    if (!token) {
      try {
        const fresh = await refreshGmailToken(this.config, stored.refreshToken, this.fetchImpl, this.now());
        this.cached = { refreshToken: stored.refreshToken, ...fresh };
        token = fresh.accessToken;
      } catch (error) {
        if (error instanceof GmailError && error.code === "grant_required") await this.store.markFailed("grant_required");
        throw error;
      }
    }
    const accessToken = token;
    return {
      address: stored.address,
      send: async (message) => {
        const result = await sendGmail(accessToken, { name: GMAIL_FROM_NAME, address: stored.address }, message, this.fetchImpl);
        // An expired token: the next round asks Google for a new one.
        if (!result.ok && result.status === 401) this.cached = null;
        return result;
      },
    };
  }
}

/** The test message of Gmail: from EduPath AI's Gmail to the admin's own school mailbox. It carries no student data. */
export function gmailTestMessage(to: string, name: string, from: string, sentAt: Date, webOrigin: string): MailMessage {
  const page = new URL("/quantri/gui-thong-bao", `${webOrigin}/`).toString();
  const paragraph = (text: string) => `<p style="margin:0 0 12px">${text}</p>`;
  return {
    to,
    subject: "[EduPath AI] Thư thử gửi thông báo qua email",
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.55;color:#1f2330">
${paragraph(`Chào ${escapeHtml(name)},`)}
${paragraph(`Đây là thư thử của EduPath AI, gửi lúc ${vietnamTime(sentAt)} từ hộp thư Gmail ${escapeHtml(from)} đến hộp thư của bạn.`)}
${paragraph("Bạn nhận được thư này nghĩa là EduPath AI gửi được email thông báo qua Gmail. Chưa có thư nào được gửi đến sinh viên.")}
${paragraph(`<a href="${escapeHtml(page)}" style="color:#b51639;font-weight:700">Mở trang Gửi thông báo</a>`)}
<p style="margin:16px 0 0;color:#667085;font-size:12px">Thư tự động từ EduPath AI · Khoa Công nghệ Thông tin, Trường Đại học Văn Lang.</p>
</div>`,
  };
}

import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  encodeHeader, exchangeGmailCode, GmailError, GmailMailbox, gmailConsentUrl, gmailRaw, gmailTransactionFresh, idTokenEmail, refreshGmailToken,
  sendGmail, GMAIL_SEND_SCOPE, type GmailStatus, type GmailStore,
} from "./gmail.js";

// Gmail (2026-11-29): Google's endpoints answered by a fake fetch. Made-up client, tokens and addresses only.
const config = { clientId: "client-1.apps.example", clientSecret: "secret-1", redirectUri: "https://edupath.example/api/auth/google/callback" };
const jwt = (payload: Record<string, unknown>) => `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
const idToken = jwt({ iss: "https://accounts.google.com", aud: config.clientId, email: "EduPath.Mau@gmail.com", email_verified: true });
type Answer = { status: number; body: unknown };
function fakeFetch(...answers: Answer[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const answer = answers.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}
const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

describe("connecting Gmail", () => {
  it("asks Google for the address and gmail.send only, offline, with PKCE", () => {
    const url = new URL(gmailConsentUrl(config, { state: "state-1", verifier: "verifier-1", createdAt: 0 }));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code", scope: `openid email ${GMAIL_SEND_SCOPE}`,
      access_type: "offline", prompt: "consent", state: "state-1",
      code_challenge: createHash("sha256").update("verifier-1").digest("base64url"), code_challenge_method: "S256",
    });
    expect(gmailTransactionFresh({ state: "s", verifier: "v", createdAt: 1_000 }, 1_000 + 10 * 60_000)).toBe(true);
    expect(gmailTransactionFresh({ state: "s", verifier: "v", createdAt: 1_000 }, 1_001 + 10 * 60_000)).toBe(false);
  });

  it("reads a verified address of this client from Google's ID token", () => {
    expect(idTokenEmail(idToken, config.clientId)).toBe("edupath.mau@gmail.com");
    expect(idTokenEmail(jwt({ iss: "https://accounts.google.com", aud: "other", email: "a@gmail.com", email_verified: true }), config.clientId)).toBeNull();
    expect(idTokenEmail(jwt({ iss: "https://accounts.google.com", aud: config.clientId, email: "a@gmail.com", email_verified: false }), config.clientId)).toBeNull();
    expect(idTokenEmail("not a token", config.clientId)).toBeNull();
  });

  it("exchanges the code for a refresh token, refusing one without gmail.send or a refresh token", async () => {
    const ok = fakeFetch({ status: 200, body: { access_token: "access-1", expires_in: 3599, refresh_token: "refresh-1", scope: `openid ${GMAIL_SEND_SCOPE} email`, id_token: idToken } });
    expect(await exchangeGmailCode(config, "code-1", "verifier-1", ok.fetchImpl, 1_000)).toEqual({
      address: "edupath.mau@gmail.com", refreshToken: "refresh-1", accessToken: "access-1", expiresAt: 1_000 + 3_599_000,
    });
    expect(ok.calls[0]!.url).toBe("https://oauth2.googleapis.com/token");
    expect(form(ok.calls[0]!.init)).toEqual({
      grant_type: "authorization_code", code: "code-1", code_verifier: "verifier-1", redirect_uri: config.redirectUri,
      client_id: config.clientId, client_secret: config.clientSecret,
    });
    const noScope = fakeFetch({ status: 200, body: { access_token: "a", refresh_token: "r", scope: "openid email", id_token: idToken } });
    await expect(exchangeGmailCode(config, "c", "v", noScope.fetchImpl)).rejects.toMatchObject({ code: "scope_missing" });
    const noRefresh = fakeFetch({ status: 200, body: { access_token: "a", scope: GMAIL_SEND_SCOPE, id_token: idToken } });
    await expect(exchangeGmailCode(config, "c", "v", noRefresh.fetchImpl)).rejects.toMatchObject({ code: "no_refresh_token" });
    const refused = fakeFetch({ status: 400, body: { error: "invalid_grant" } });
    await expect(exchangeGmailCode(config, "c", "v", refused.fetchImpl)).rejects.toMatchObject({ code: "grant_required", status: 400 });
  });

  it("renews the access token, and says grant_required once Google refuses the refresh token", async () => {
    const ok = fakeFetch({ status: 200, body: { access_token: "access-2", expires_in: 3600 } });
    expect(await refreshGmailToken(config, "refresh-1", ok.fetchImpl, 0)).toEqual({ accessToken: "access-2", expiresAt: 3_600_000 });
    expect(form(ok.calls[0]!.init)).toMatchObject({ grant_type: "refresh_token", refresh_token: "refresh-1" });
    await expect(refreshGmailToken(config, "gone", fakeFetch({ status: 400, body: { error: "invalid_grant" } }).fetchImpl)).rejects.toBeInstanceOf(GmailError);
    await expect(refreshGmailToken(config, "x", fakeFetch({ status: 503, body: {} }).fetchImpl)).rejects.toMatchObject({ code: "http_503" });
  });
});

describe("a message through Gmail", () => {
  it("writes a Vietnamese subject in encoded words that never split a character", () => {
    expect(encodeHeader("Lich dang ky")).toBe("Lich dang ky");
    const subject = "[EduPath AI] Nhắc đăng ký kế hoạch học tập và đăng ký học phần HK2 2026–2027";
    const encoded = encodeHeader(subject);
    const words = encoded.split("\r\n ");
    expect(words.length).toBeGreaterThan(1);
    const decoded = words.map((word) => Buffer.from(/^=\?UTF-8\?B\?(.*)\?=$/.exec(word)![1]!, "base64"));
    expect(decoded.every((bytes) => bytes.length <= 45)).toBe(true);
    expect(decoded.map((bytes) => bytes.toString("utf8")).join("")).toBe(subject);
    expect(encodeHeader("Dòng 1\r\nBcc: x@example.com")).not.toContain("\n");
  });

  it("builds an RFC 2822 message with the HTML in base64, no header injection through the address", () => {
    const raw = gmailRaw({ name: "EduPath AI", address: "edupath.mau@gmail.com" }, { to: "an@example.edu\r\nBcc: x@example.com", subject: "Chào bạn", html: "<p>Xin chào Trần Minh An</p>" });
    const text = Buffer.from(raw, "base64url").toString("utf8");
    const [head, body] = text.split("\r\n\r\n");
    expect(head!.split("\r\n")).toEqual([
      "From: \"EduPath AI\" <edupath.mau@gmail.com>", "To: an@example.eduBcc: x@example.com", `Subject: ${encodeHeader("Chào bạn")}`,
      "MIME-Version: 1.0", "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64",
    ]);
    expect(Buffer.from(body!.replace(/\r\n/g, ""), "base64").toString("utf8")).toBe("<p>Xin chào Trần Minh An</p>");
  });

  it("sends a plain text beside the HTML, and the logos inside the message by Content-ID", () => {
    const image = { cid: "edupath-logo@edupath-ai", filename: "email-edupath-logo.png", contentType: "image/png" as const, data: Buffer.from("png-bytes") };
    const raw = gmailRaw({ name: "EduPath AI", address: "edupath.mau@gmail.com" }, { to: "an@example.edu", subject: "S", html: "<p>Xin chào</p>", text: "Xin chào", images: [image] }, "b1");
    const text = Buffer.from(raw, "base64url").toString("utf8");
    const decode = (part: string) => Buffer.from(part.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""), "base64").toString("utf8");
    expect(text).toContain('Content-Type: multipart/alternative; boundary="alternative-b1"');
    const [, plainPart, htmlPart] = text.split("--alternative-b1");
    expect(plainPart).toContain("Content-Type: text/plain; charset=UTF-8");
    expect(decode(plainPart!.trim())).toBe("Xin chào");
    expect(htmlPart).toContain('Content-Type: multipart/related; boundary="related-b1"');
    const [, html, picture] = htmlPart!.split("--related-b1");
    expect(decode(html!.trim())).toBe("<p>Xin chào</p>");
    expect(picture).toContain("Content-ID: <edupath-logo@edupath-ai>");
    expect(picture).toContain('Content-Disposition: inline; filename="email-edupath-logo.png"');
    expect(decode(picture!.trim())).toBe("png-bytes");
    expect(text.trimEnd().endsWith("--alternative-b1--")).toBe(true);
  });

  it("sends with the access token and reads Gmail's limits as temporary", async () => {
    const message = { to: "an@example.edu", subject: "S", html: "<p>B</p>" };
    const from = { name: "EduPath AI", address: "edupath.mau@gmail.com" };
    const ok = fakeFetch({ status: 200, body: { id: "m1" } });
    expect(await sendGmail("access-1", from, message, ok.fetchImpl)).toEqual({ ok: true });
    expect(ok.calls[0]!.url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    expect((ok.calls[0]!.init.headers as Record<string, string>).Authorization).toBe("Bearer access-1");
    expect(JSON.parse(String(ok.calls[0]!.init.body)).raw).toBe(gmailRaw(from, message));
    const limited = fakeFetch({ status: 403, body: { error: { errors: [{ reason: "userRateLimitExceeded" }], status: "PERMISSION_DENIED" } } });
    expect(await sendGmail("a", from, message, limited.fetchImpl)).toEqual({ ok: false, status: 429, code: "userRateLimitExceeded" });
    const bad = fakeFetch({ status: 400, body: { error: { errors: [{ reason: "invalidArgument" }] } } });
    expect(await sendGmail("a", from, message, bad.fetchImpl)).toEqual({ ok: false, status: 400, code: "invalidArgument" });
    const down = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await sendGmail("a", from, message, down)).toEqual({ ok: false, status: 0, code: "network_error" });
  });
});

describe("the connected mailbox", () => {
  function store(options: { status?: GmailStatus | null; stored?: { address: string; refreshToken: string } | null } = {}) {
    const status: GmailStatus | null = options.status === undefined
      ? { address: "edupath.mau@gmail.com", connectedAt: "2026-11-29T02:00:00.000Z", connectedBy: "Nguyễn Văn Cán Bộ", lastError: null } : options.status;
    const fake: GmailStore = {
      status: vi.fn(async () => status),
      load: vi.fn(async () => (options.stored === undefined ? { address: "edupath.mau@gmail.com", refreshToken: "refresh-1" } : options.stored)),
      save: vi.fn(async () => undefined), remove: vi.fn(async () => true), markFailed: vi.fn(async () => undefined),
    };
    return fake;
  }

  it("renews the token once, keeps it until a minute before it expires, and forgets it after a 401", async () => {
    let now = 0;
    const google = fakeFetch(
      { status: 200, body: { access_token: "access-1", expires_in: 3600 } }, { status: 200, body: { id: "m1" } }, { status: 200, body: { id: "m2" } },
      { status: 401, body: { error: { status: "UNAUTHENTICATED" } } }, { status: 200, body: { access_token: "access-2", expires_in: 3600 } }, { status: 200, body: {} },
    );
    const mailbox = new GmailMailbox(config, store(), google.fetchImpl, () => now);
    const box = await mailbox.open();
    expect(box.address).toBe("edupath.mau@gmail.com");
    expect(await box.send({ to: "a@example.edu", subject: "S", html: "B" })).toEqual({ ok: true });
    now = 30 * 60_000;
    expect(await (await mailbox.open()).send({ to: "b@example.edu", subject: "S", html: "B" })).toEqual({ ok: true });
    expect(google.calls.filter((call) => call.url.endsWith("/token"))).toHaveLength(1);
    expect(await (await mailbox.open()).send({ to: "c@example.edu", subject: "S", html: "B" })).toMatchObject({ ok: false, status: 401 });
    await (await mailbox.open()).send({ to: "c@example.edu", subject: "S", html: "B" });
    expect(google.calls.filter((call) => call.url.endsWith("/token"))).toHaveLength(2);
  });

  it("is not connected without a permission, and asks to connect again when Google refuses it or it cannot be read", async () => {
    await expect(new GmailMailbox(config, store({ status: null, stored: null })).open()).rejects.toMatchObject({ code: "not_connected" });
    const unreadable = store({ stored: null });
    await expect(new GmailMailbox(config, unreadable).open()).rejects.toMatchObject({ code: "grant_required" });
    expect(unreadable.markFailed).toHaveBeenCalledWith("grant_required");
    const refused = store();
    await expect(new GmailMailbox(config, refused, fakeFetch({ status: 400, body: { error: "invalid_grant" } }).fetchImpl).open()).rejects.toMatchObject({ code: "grant_required" });
    expect(refused.markFailed).toHaveBeenCalledWith("grant_required");
  });

  it("keeps the permission of a new connection and sends with its token at once", async () => {
    const kept = store();
    const google = fakeFetch(
      { status: 200, body: { access_token: "access-9", expires_in: 3600, refresh_token: "refresh-9", scope: GMAIL_SEND_SCOPE, id_token: idToken } },
      { status: 200, body: { id: "m1" } },
    );
    const mailbox = new GmailMailbox(config, { ...kept, load: vi.fn(async () => ({ address: "edupath.mau@gmail.com", refreshToken: "refresh-9" })) }, google.fetchImpl, () => 0);
    expect(await mailbox.connect("code-9", "verifier-9", "11111111-1111-4111-8111-111111111111")).toMatchObject({ address: "edupath.mau@gmail.com" });
    expect(kept.save).toHaveBeenCalledWith("edupath.mau@gmail.com", "refresh-9", "11111111-1111-4111-8111-111111111111");
    await (await mailbox.open()).send({ to: "a@example.edu", subject: "S", html: "B" });
    expect(google.calls.map((call) => call.url)).toEqual(["https://oauth2.googleapis.com/token", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"]);
    expect(await mailbox.disconnect()).toBe(true);
  });
});

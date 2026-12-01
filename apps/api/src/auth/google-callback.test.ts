import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../config.js";
import { GmailError, type GmailService, type GmailStatus } from "../mail/gmail.js";
import type { UserRepository } from "../users/user-repository.js";
import { createAuthRouter } from "./router.js";
import type { MicrosoftAuthClient } from "./types.js";

// "Kết nối Gmail" (2026-11-29): where Google sends the admin back. The session is a fake; nothing reaches Google.
const ADMIN = "11111111-1111-4111-8111-111111111111";
const config = {
  webOrigin: "https://edupath.example",
  gmail: { clientId: "client-1", clientSecret: "secret-1", redirectUri: "https://edupath.example/api/auth/google/callback" },
} as unknown as AppConfig;
const settings = "https://edupath.example/quantri/cai-dat-thong-bao";
const connected: GmailStatus = { address: "edupath.mau@gmail.com", connectedAt: "2026-11-29T02:00:00.000Z", connectedBy: "Nguyễn Văn Cán Bộ", lastError: null };

function setup(options: { role?: string | null; createdAt?: number; connect?: GmailService["connect"]; gmail?: boolean } = {}) {
  const now = new Date("2026-11-29T02:00:00Z");
  const session: Record<string, unknown> = {
    gmailConnect: { state: "state-1", verifier: "verifier-1", createdAt: options.createdAt ?? now.getTime() - 60_000 },
    save: (done: (error?: unknown) => void) => done(),
    ...(options.role === null ? {} : { user: { userId: ADMIN, tenantId: "t", role: options.role ?? "admin", name: "2374802019001 - Nguyễn Văn Cán Bộ - 71K29CNTT08" } }),
  };
  const gmail: GmailService = {
    status: vi.fn(async () => connected), open: vi.fn(), consentUrl: vi.fn(() => ""),
    connect: vi.fn(options.connect ?? (async () => connected)), disconnect: vi.fn(async () => true),
  };
  const audit = vi.fn(async () => undefined);
  const app = express();
  app.use((req, _res, next) => { Object.assign(req, { session }); next(); });
  app.use("/api/auth", createAuthRouter({
    config, microsoftAuthClient: {} as MicrosoftAuthClient, userRepository: {} as UserRepository, now: () => now,
    ...(options.gmail === false ? {} : { gmail, audit }),
  }));
  const back = async (query: Record<string, string>) => (await request(app).get("/api/auth/google/callback").query(query).expect(302)).headers.location as string;
  return { back, gmail, audit, session };
}

describe("the Gmail connection callback (2026-11-29)", () => {
  it("keeps the permission of this session's fresh request, logs it and says so on Thông báo tự động", async () => {
    const { back, gmail, audit, session } = setup();
    expect(await back({ state: "state-1", code: "code-1" })).toBe(`${settings}?gmail=connected`);
    expect(gmail.connect).toHaveBeenCalledWith("code-1", "verifier-1", ADMIN);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ userId: ADMIN, role: "admin" }), expect.objectContaining({
      kind: "notify", action: "Kết nối Gmail gửi email", summary: "Kết nối hộp thư Gmail edupath.mau@gmail.com để gửi email thông báo",
    }));
    // One use: the same answer cannot connect again.
    expect(session.gmailConnect).toBeUndefined();
    expect(await back({ state: "state-1", code: "code-1" })).toBe(`${settings}?gmail=failed&code=invalid_state`);
    expect(gmail.connect).toHaveBeenCalledTimes(1);
  });

  it("connects nothing for another request, a refusal, a stale request, a signed-out or non-admin session", async () => {
    const other = setup();
    expect(await other.back({ state: "other", code: "code-1" })).toBe(`${settings}?gmail=failed&code=invalid_state`);
    expect(await setup().back({ state: "state-1", error: "access_denied" })).toBe(`${settings}?gmail=denied&code=access_denied`);
    expect(await setup({ createdAt: new Date("2026-11-29T01:40:00Z").getTime() }).back({ state: "state-1", code: "c" })).toBe(`${settings}?gmail=expired`);
    expect(await setup({ role: null }).back({ state: "state-1", code: "c" })).toBe(`${settings}?gmail=signed_out`);
    expect(await setup({ role: "advisor" }).back({ state: "state-1", code: "c" })).toBe(`${settings}?gmail=signed_out`);
    expect(await setup({ gmail: false }).back({ state: "state-1", code: "c" })).toBe(`${settings}?gmail=failed&code=gmail_unavailable`);
    expect(await setup().back({ state: "state-1" })).toBe(`${settings}?gmail=failed&code=missing_code`);
    expect(other.gmail.connect).not.toHaveBeenCalled();
  });

  it("says why Google's code was not kept", async () => {
    const scope = setup({ connect: async () => { throw new GmailError("scope_missing"); } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await scope.back({ state: "state-1", code: "c" })).toBe(`${settings}?gmail=failed&code=scope_missing`);
    expect(scope.audit).not.toHaveBeenCalled();
  });
});

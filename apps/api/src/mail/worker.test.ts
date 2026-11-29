import { describe, expect, it, vi } from "vitest";
import type { DatabasePool } from "../db/pool.js";
import { GmailError, type GmailService, type OpenGmail } from "./gmail.js";
import type { MailMessage, MailResult } from "./messages.js";
import type { ClaimedNotificationEmail } from "./notification-outbox.js";
import type { ClaimedEmail } from "./outbox.js";
import { isTemporary, runMailTick } from "./worker.js";

// The mail worker over a fake database and a fake Gmail (every message leaves from the connected Gmail since 2026-11-29).
// Made-up students and addresses only; nothing reaches Google.
const SENDER = "11111111-1111-4111-8111-111111111111";
const OTHER = "11111111-1111-4111-8111-111111111112";
const mail = (id: string, extra: Partial<ClaimedEmail> = {}): ClaimedEmail => ({
  id, address: `${id}@example.edu`, attempts: 1, title: "Lịch đăng ký học phần", body: "Mở từ 01/12.", link: "#plans", name: "71K29 - Trần Minh An - 71K29CNTT08", ...extra,
});

function setup(options: {
  claimed?: ClaimedEmail[]; automatic?: ClaimedNotificationEmail[]; senders?: string[]; results?: MailResult[]; open?: () => Promise<OpenGmail>;
} = {}) {
  const updates: { kind: string; params: unknown[] }[] = [];
  const limits: { queue: string; sender: unknown; limit: unknown }[] = [];
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.startsWith("SELECT DISTINCT a.email_sender_id AS sender")) {
      return options.claimed ? { rowCount: 1, rows: (options.senders ?? [SENDER]).map((sender) => ({ sender })) } : { rowCount: 0, rows: [] };
    }
    if (sql.startsWith("SELECT DISTINCT e.sender_id AS sender")) return options.automatic ? { rowCount: 1, rows: [{ sender: SENDER }] } : { rowCount: 0, rows: [] };
    if (sql.startsWith("WITH picked AS") && sql.includes("FROM ad_announcement_emails e")) {
      limits.push({ queue: "announcements", sender: params[0], limit: params[1] });
      const rows = (options.claimed ?? []).slice(0, params[1] as number);
      return { rowCount: rows.length, rows };
    }
    if (sql.startsWith("WITH picked AS") && sql.includes("FROM stu_notification_emails e")) {
      limits.push({ queue: "automatic", sender: params[0], limit: params[1] });
      return { rowCount: options.automatic?.length ?? 0, rows: options.automatic ?? [] };
    }
    if (sql.startsWith("UPDATE stu_notification_emails SET status='sent'")) { updates.push({ kind: "auto-sent", params }); return { rowCount: 1, rows: [] }; }
    if (sql.startsWith("UPDATE stu_notification_emails SET status='failed',error=$2,updated_at=now() WHERE sender_id=$1")) { updates.push({ kind: "auto-failDue", params }); return { rowCount: 2, rows: [] }; }
    if (sql.startsWith("UPDATE ad_announcement_emails e SET status='failed',error=$2")) { updates.push({ kind: "failDue", params }); return { rowCount: 3, rows: [] }; }
    if (sql.startsWith("UPDATE ad_announcement_emails SET status='sent'")) { updates.push({ kind: "sent", params }); return { rowCount: 1, rows: [] }; }
    if (sql.startsWith("UPDATE ad_announcement_emails SET status='pending',error=$2")) { updates.push({ kind: "retry", params }); return { rowCount: 1, rows: [] }; }
    if (sql.startsWith("UPDATE ad_announcement_emails SET status='failed',error=$2")) { updates.push({ kind: "failed", params }); return { rowCount: 1, rows: [] }; }
    return { rowCount: 0, rows: [] };
  });
  const results = [...(options.results ?? [])];
  const sent: MailMessage[] = [];
  const gmail: GmailService = {
    status: vi.fn(async () => null), consentUrl: vi.fn(() => ""), connect: vi.fn(), disconnect: vi.fn(async () => true),
    open: vi.fn(options.open ?? (async () => ({
      address: "edupath.mau@gmail.com", send: async (message: MailMessage): Promise<MailResult> => { sent.push(message); return results.shift() ?? { ok: true }; },
    }))),
  };
  const log = vi.fn();
  const deps = { db: { query } as unknown as Pick<DatabasePool, "query">, gmail, webOrigin: "https://edupath.example", log };
  return { deps, updates, limits, gmail, sent, log, query };
}

describe("the mail worker (AD-NOTI-04; Gmail only since 2026-11-29)", () => {
  it("opens the Gmail once a round and sends each due message from it", async () => {
    const { deps, updates, gmail, sent } = setup({ claimed: [mail("a"), mail("b")] });
    expect(await runMailTick(deps)).toEqual({ sent: 2, retried: 0, failed: 0 });
    expect(gmail.open).toHaveBeenCalledTimes(1);
    expect(sent.map((message) => message.to)).toEqual(["a@example.edu", "b@example.edu"]);
    expect(sent[0]!.subject).toBe("[EduPath AI] Lịch đăng ký học phần");
    // The greeting names the student, not the whole display name.
    expect(sent[0]!.html).toContain("Xin chào <strong>Trần Minh An</strong>,");
    expect(updates.map((update) => [update.kind, update.params[0]])).toEqual([["sent", "a"], ["sent", "b"]]);
  });

  it("leaves the Gmail closed when nothing is due", async () => {
    const { deps, gmail } = setup();
    expect(await runMailTick(deps)).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(gmail.open).not.toHaveBeenCalled();
  });

  it("sends the automatic notifications' emails within the same 6 a round, after the announcements", async () => {
    const automatic: ClaimedNotificationEmail[] = [
      { id: "n1", address: "n1@example.edu", attempts: 1, title: "Lộ trình AI đã sẵn sàng", body: "Mở Lộ trình học tập để xem.", link: "#roadmap", linkLabel: "Mở Lộ trình học tập", name: "Trần Minh An",
        kind: "roadmap_ready", createdAt: new Date("2026-11-29T03:05:00Z") },
    ];
    const { deps, updates, limits, sent } = setup({ claimed: [mail("a"), mail("b")], automatic });
    expect(await runMailTick(deps)).toEqual({ sent: 3, retried: 0, failed: 0 });
    expect(limits).toEqual([{ queue: "announcements", sender: SENDER, limit: 6 }, { queue: "automatic", sender: SENDER, limit: 4 }]);
    expect(sent.map((message) => message.to)).toEqual(["a@example.edu", "b@example.edu", "n1@example.edu"]);
    expect(sent[2]!.subject).toBe("[EduPath AI] Lộ trình AI đã sẵn sàng");
    expect(sent[2]!.html).toContain(">Mở Lộ trình học tập trên EduPath AI</a>");
    expect(sent[2]!.html).toContain("Thư này do EduPath AI gửi tự động");
    // The notification's kind and moment reach the email.
    expect(sent[2]!.html).toContain(">LỘ TRÌNH AI</p>");
    expect(sent[2]!.html).toContain(">Thông báo tự động · 10:05 29/11/2026</p>");
    expect(updates.map((update) => [update.kind, update.params[0]])).toEqual([["sent", "a"], ["sent", "b"], ["auto-sent", "n1"]]);

    // A full round of announcements leaves no room this round.
    const full = setup({ claimed: ["a", "b", "c", "d", "e", "f"].map((id) => mail(id)), automatic });
    await runMailTick(full.deps);
    expect(full.sent).toHaveLength(6);
    expect(full.limits.find((item) => item.queue === "automatic")?.limit ?? 0).toBe(0);
  });

  it("shares one round's 6 messages among the senders, since they all leave the same Gmail", async () => {
    const { deps, limits, sent } = setup({ claimed: ["a", "b", "c", "d"].map((id) => mail(id)), senders: [SENDER, OTHER] });
    expect(await runMailTick(deps)).toEqual({ sent: 6, retried: 0, failed: 0 });
    expect(sent).toHaveLength(6);
    expect(limits.filter((item) => item.queue === "announcements")).toEqual([
      { queue: "announcements", sender: SENDER, limit: 6 }, { queue: "announcements", sender: OTHER, limit: 2 },
    ]);
  });

  it("tries a temporary failure again later, a limit of Google's included, and gives a permanent one up", async () => {
    const { deps, updates } = setup({
      claimed: [mail("a"), mail("b", { attempts: 4 }), mail("c"), mail("d", { address: null })],
      results: [{ ok: false, status: 429, code: "userRateLimitExceeded" }, { ok: false, status: 503, code: "http_503" }, { ok: false, status: 400, code: "invalidArgument" }],
    });
    expect(await runMailTick(deps)).toEqual({ sent: 0, retried: 1, failed: 3 });
    expect(updates.map((update) => [update.kind, ...update.params])).toEqual([
      ["retry", "a", "userRateLimitExceeded", 1],
      // The fourth attempt was the last.
      ["failed", "b", "http_503"],
      ["failed", "c", "invalidArgument"],
      ["failed", "d", "no_address"],
    ]);
    expect(isTemporary({ ok: false, status: 0, code: "network_error" })).toBe(true);
    expect(isTemporary({ ok: false, status: 403, code: "insufficientPermissions" })).toBe(false);
  });

  it("fails the due messages while no Gmail is connected or Google refuses it, and waits when Google does not answer", async () => {
    for (const code of ["not_connected", "grant_required"]) {
      const none = setup({ claimed: [mail("a")], open: async () => { throw new GmailError(code); } });
      expect(await runMailTick(none.deps, { tidy: false })).toEqual({ sent: 0, retried: 0, failed: 5 });
      // Both queues: the announcements' and the automatic notifications'.
      expect(none.updates).toEqual([{ kind: "failDue", params: [SENDER, "grant_required"] }, { kind: "auto-failDue", params: [SENDER, "grant_required"] }]);
      expect(none.sent).toEqual([]);
    }
    const passing = setup({ claimed: [mail("a")], open: async () => { throw new GmailError("network_error"); } });
    expect(await runMailTick(passing.deps, { tidy: false })).toEqual({ sent: 0, retried: 0, failed: 0 });
    expect(passing.updates).toEqual([]);
    expect(passing.log).toHaveBeenCalledWith(expect.stringContaining("network_error"));
  });
});

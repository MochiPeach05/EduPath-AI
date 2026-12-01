// The mail worker of the API process (AD-NOTI-04, 2026-11-23; Gmail only since 2026-11-29, user: "Xóa phần gửi Microsoft
// luôn đi xóa hẳn luôn"): every 15 seconds it sends the due emails from the one connected Gmail (gmail.ts): the
// announcement emails (outbox.ts) and the automatic notifications' emails an admin turned on in Thông báo tự động
// (notification-outbox.ts), together at most 6 a round. Render's free instance sleeps after a while without visits;
// whatever is still queued then goes out when it wakes, so the queues live in the database, never in memory.
import type { DatabasePool } from "../db/pool.js";
import { personName } from "../users/person-name.js";
import { GmailError, type GmailService, type OpenGmail } from "./gmail.js";
import { announcementMailMessage, notificationMailMessage, type MailMessage, type MailResult } from "./messages.js";
import {
  claimDueNotificationEmails, failDueNotificationEmails, sendersWithDueNotificationEmails, tidyNotificationEmails,
} from "./notification-outbox.js";
import {
  claimDueEmails, EMAILS_PER_TICK, failDueEmails, markEmailFailed, markEmailRetry, markEmailSent, MAX_ATTEMPTS, retryDelayMinutes,
  sendersWithDueEmails, tidyEmails, type EmailTable,
} from "./outbox.js";

export type MailWorkerDeps = {
  db: Pick<DatabasePool, "query">;
  /** The connected Gmail every message leaves from. */
  gmail: GmailService;
  webOrigin: string;
  perTick?: number;
  log?: (line: string) => void;
};

/** Gmail's answer worth another try later: no answer, an expired token, a limit reached or a server error. */
export const isTemporary = (result: Extract<MailResult, { ok: false }>) =>
  result.status === 0 || result.status === 401 || result.status === 408 || result.status === 429 || result.status >= 500;

export type TickOutcome = { sent: number; retried: number; failed: number };
/** One message to send: its queue, row, address, attempts so far (this one included) and what it says. */
type Job = { table: EmailTable; id: string; address: string | null; attempts: number; message: (to: string) => MailMessage };

/** Every due message of a sender, in both queues, fails with `code`. */
const failSender = async (db: MailWorkerDeps["db"], sender: string, code: string) =>
  (await failDueEmails(db, sender, code)) + (await failDueNotificationEmails(db, sender, code));

/**
 * One round: tidy the queues (when `tidy`), then, when anything is due, open the Gmail and send at most perTick messages
 * in all, sender by sender, announcements first.
 */
export async function runMailTick(deps: MailWorkerDeps, options: { tidy?: boolean } = {}): Promise<TickOutcome> {
  const { db } = deps;
  const log = deps.log ?? ((line: string) => console.error(line));
  const outcome: TickOutcome = { sent: 0, retried: 0, failed: 0 };
  if (options.tidy ?? true) {
    await tidyEmails(db);
    await tidyNotificationEmails(db);
  }
  const senders = [...new Set([...await sendersWithDueEmails(db), ...await sendersWithDueNotificationEmails(db)])];
  if (!senders.length) return outcome;
  let mailbox: OpenGmail;
  try {
    mailbox = await deps.gmail.open();
  } catch (error) {
    const code = error instanceof GmailError ? error.code : "token_failed";
    if (code === "not_connected" || code === "grant_required") {
      // No Gmail connected, or Google refused it: Thông báo tự động says so, and "Gửi lại email lỗi" sends these later.
      for (const sender of senders) outcome.failed += await failSender(db, sender, "grant_required");
    } else {
      log(`[MAIL] Gmail did not answer (${code}); the messages wait for the next round`);
    }
    return outcome;
  }
  // One mailbox for everyone: the round's room is shared by the senders in turn.
  let room = deps.perTick ?? EMAILS_PER_TICK;
  for (const sender of senders) {
    if (room <= 0) break;
    const jobs = await claimJobs(deps, sender, room);
    room -= jobs.length;
    await sendJobs(db, jobs, (message) => mailbox.send(message), outcome);
  }
  return outcome;
}

/** A sender's due messages, at most `limit`, announcements first. */
async function claimJobs(deps: MailWorkerDeps, sender: string, limit: number): Promise<Job[]> {
  const { db, webOrigin } = deps;
  const announcements = await claimDueEmails(db, sender, limit);
  const notifications = await claimDueNotificationEmails(db, sender, limit - announcements.length);
  const name = (value: string | null) => (value ? personName(value) : null);
  return [
    ...announcements.map((mail): Job => ({ table: "ad_announcement_emails", id: mail.id, address: mail.address, attempts: mail.attempts,
      message: (to) => announcementMailMessage({
        to, name: name(mail.name), title: mail.title, body: mail.body, link: mail.link, sender: mail.sender, sentAt: mail.createdAt,
      }, webOrigin) })),
    ...notifications.map((mail): Job => ({ table: "stu_notification_emails", id: mail.id, address: mail.address, attempts: mail.attempts,
      message: (to) => notificationMailMessage({
        to, name: name(mail.name), title: mail.title, body: mail.body, link: mail.link, linkLabel: mail.linkLabel, kind: mail.kind, createdAt: mail.createdAt,
      }, webOrigin) })),
  ];
}

/** Sends the claimed messages one by one: sent, a later try for a temporary failure (1, 5, 15 minutes), else failed. */
async function sendJobs(db: MailWorkerDeps["db"], jobs: readonly Job[], send: (message: MailMessage) => Promise<MailResult>, outcome: TickOutcome): Promise<void> {
  for (const job of jobs) {
    if (!job.address) {
      await markEmailFailed(db, job.id, "no_address", job.table);
      outcome.failed += 1;
      continue;
    }
    const result = await send(job.message(job.address));
    if (result.ok) {
      await markEmailSent(db, job.id, job.table);
      outcome.sent += 1;
    } else if (isTemporary(result) && job.attempts < MAX_ATTEMPTS) {
      await markEmailRetry(db, job.id, result.code, retryDelayMinutes(job.attempts), job.table);
      outcome.retried += 1;
    } else {
      await markEmailFailed(db, job.id, result.code, job.table);
      outcome.failed += 1;
    }
  }
}

/** Runs runMailTick every `intervalMs` (15 s), tidying once a minute, never two rounds at once; stop() ends it. */
export function startMailWorker(deps: MailWorkerDeps, intervalMs = 15_000) {
  let running = false;
  let round = 0;
  const log = deps.log ?? ((line: string) => console.error(line));
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    const tidy = round % 4 === 0;
    round += 1;
    void runMailTick(deps, { tidy })
      .then((outcome) => { if (outcome.sent || outcome.failed) console.log(`[MAIL] ${outcome.sent} sent, ${outcome.failed} failed, ${outcome.retried} to retry`); })
      .catch((error: unknown) => log(`[MAIL] The mail round failed (${(error as { code?: string } | null)?.code ?? "error"})`))
      .finally(() => { running = false; });
  }, intervalMs);
  timer.unref?.();
  return { stop: () => clearInterval(timer) };
}

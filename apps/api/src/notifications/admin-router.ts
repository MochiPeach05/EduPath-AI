// Faculty announcements (AD-NOTI-01 "Gửi thông báo cho sinh viên", AD-NOTI-02/03 "Xem thông báo đã gửi", AD-NOTI-04/05
// email and its outcome, AD-NOTI-06 "Thông báo tự động"), mounted at /api/admin/announcements (contract:
// apps/web/src/shared/notification-types.ts). An announcement reaches the active student accounts of the chosen cohorts and majors
// (none chosen: every student), or since 2026-11-25 the students picked one by one (user: "thêm tính năng có thể gửi tới
// từng bạn sinh viên mình chọn"), as a notification in their bell. Since 2026-11-23 the sender may also send it by email
// (user: "Làm cả 04, 05, 06", "Chỉ sinh viên đã có tài khoản", "Dùng mặc định"), one message per student, sent by the mail
// worker (mail/worker.ts). Since 2026-11-29 (user: "tôi muốn chuyển qua dùng gmail") every email leaves from the one Gmail
// an admin connected on Thông báo tự động (mail/gmail.ts), whoever sends it; the sending from each admin's own school
// mailbox through Microsoft is gone (user: "Xóa phần gửi Microsoft luôn đi xóa hẳn luôn").
import { Router, type ErrorRequestHandler } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { adminRoles, type AuthenticatedUser } from "../auth/types.js";
import type { DatabasePool } from "../db/pool.js";
import { iso } from "../db/timestamp.js";
import { createGmailTransaction, GmailError, gmailTestMessage, type GmailService, type GmailStatus, type OpenGmail } from "../mail/gmail.js";
import { announcementMailMessage } from "../mail/messages.js";
import { emailProblems, RECIPIENT_ADDRESS, retryFailedEmails } from "../mail/outbox.js";
import { requireAdminAccess } from "../middleware/authorization.js";
import { personName } from "../users/person-name.js";
import {
  ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_SENDERS, ANNOUNCEMENT_STUDENTS_MAX, ANNOUNCEMENT_TITLE_MAX, isPortalPage, type AnnouncementRow, type AnnouncementTarget,
} from "./model.js";
import {
  ANNOUNCEMENT_SORT, announcementOptions, announcementStudents, findAnnouncement, listAnnouncements, reachCount, searchRecipients, sendAnnouncement,
  targetLabel, withdrawAnnouncement,
} from "./repository.js";
import {
  listNotificationSettings, nameQueueOwner, NOTIFICATION_SETTING_KEYS, NOTIFICATION_SETTINGS, retryFailedNotificationEmails, saveNotificationSetting,
} from "./settings.js";

class AnnouncementError extends Error {
  constructor(readonly code: string, readonly status: number, readonly detail: Record<string, string> = {}) { super(code); }
}

const id = z.guid();
const cohort = z.string().regex(/^K\d{1,3}$/);
const major = z.string().regex(/^\d{7}$/);
/** "K29,K30" in a query string. */
const list = (item: z.ZodString) => z.string().max(400).optional()
  .transform((value) => (value ? value.split(",").map((part) => part.trim()).filter(Boolean) : []))
  .pipe(z.array(item).max(30));
const reachQuery = z.object({ cohorts: list(cohort), majors: list(major) }).strict();
const sortKeys = Object.keys(ANNOUNCEMENT_SORT) as [string, ...string[]];
const listQuery = z.object({
  sort: z.enum(["stt", ...sortKeys]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  /** The contract's name for dir. */
  order: z.enum(["asc", "desc"]).optional(),
}).strict();
const sendBody = z.object({
  title: z.string().max(ANNOUNCEMENT_TITLE_MAX * 2),
  body: z.string().max(ANNOUNCEMENT_BODY_MAX * 2),
  link: z.string().max(40).nullable().optional(),
  cohorts: z.array(cohort).max(30).default([]),
  majors: z.array(major).max(10).default([]),
  /** The students picked one by one (account ids); then no cohort and no major is given. */
  students: z.array(id).max(ANNOUNCEMENT_STUDENTS_MAX).default([]),
  /** Also by email, from the connected Gmail (AD-NOTI-04). */
  email: z.boolean().default(false),
  /** Under EduPath AI's name (default since 2026-12-06); "khoa" is kept for announcements sent before (migration 068). */
  sender: z.enum(ANNOUNCEMENT_SENDERS).default("edupath"),
}).strict();
/** "Chọn sinh viên": the words typed (name, MSSV, class) and how many students to list. */
const studentsQuery = z.object({ q: z.string().max(80).optional(), limit: z.coerce.number().int().min(1).max(50).optional() }).strict();
/** "Gửi email thử cho chính tôi": the draft, when it has a title and a text, as a student would receive it. */
const testBody = z.object({
  title: z.string().max(ANNOUNCEMENT_TITLE_MAX * 2).optional(),
  body: z.string().max(ANNOUNCEMENT_BODY_MAX * 2).optional(),
  link: z.string().max(40).nullable().optional(),
  sender: z.enum(ANNOUNCEMENT_SENDERS).optional(),
}).strict();
/** A kind's bell notification and/or its email (Thông báo tự động); at least one of them. */
const settingBody = z.object({ enabled: z.boolean().optional(), email: z.boolean().optional() }).strict()
  .refine((body) => body.enabled !== undefined || body.email !== undefined);

const unique = (values: readonly string[]) => [...new Set(values)].sort();
const count = (value: unknown) => (typeof value === "number" ? value : Number(value) || 0);
export const presentAnnouncement = (row: AnnouncementRow) => {
  const target: AnnouncementTarget = {
    cohorts: row.target?.cohorts ?? [], majors: row.target?.majors ?? [], ...(row.target?.students?.length ? { students: row.target.students } : {}),
    ...(row.target?.picked ? { picked: row.target.picked } : {}),
  };
  const email = row.emailRequested ? {
    from: row.emailFrom ?? null, total: count(row.email?.total), sent: count(row.email?.sent), pending: count(row.email?.pending),
    failed: count(row.email?.failed), cancelled: count(row.email?.cancelled), noAddress: count(row.email?.noAddress),
  } : null;
  return {
    id: row.id, title: row.title, body: row.body, link: row.link, target, targetLabel: targetLabel(target),
    recipients: row.recipients, read: row.read ?? 0, createdAt: iso(row.createdAt)!, createdBy: row.createdBy ?? null, withdrawnAt: iso(row.withdrawnAt),
    email, sender: row.sender ?? "khoa",
  };
};
// Kept precomposed (NFC), as every other text of the app (LỖI-09 of the automated tests: an announcement typed with
// combining tones, as some keyboards and text copied from a PDF give, was shown but never found by Tìm kiếm thông báo).
const cleanTitle = (text: string | undefined) => (text ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const cleanBody = (text: string | undefined) => (text ?? "").normalize("NFC").replace(/\r\n?/g, "\n").trim();

/** The admin is still an active account of an admin role (as the other admin routers check). */
async function access(db: Pick<DatabasePool, "query"> | PoolClient, actor: AuthenticatedUser, lock = false) {
  const row = await db.query(
    `SELECT id FROM users WHERE id=$1 AND entra_tenant_id=$2 AND is_active AND COALESCE(role_override,role)=ANY($3::text[])${lock ? " FOR SHARE" : ""}`,
    [actor.userId, actor.tenantId, adminRoles]);
  if (!row.rowCount) throw new AnnouncementError("insufficient_role", 403);
}

export type AnnouncementsRouterOptions = {
  /** Staff mailbox domains (config.staffEmailDomains): such accounts never use the student portal, so they receive nothing. */
  staffEmailDomains?: ReadonlySet<string>;
  /** Email (AD-NOTI-04; Gmail since 2026-11-29): the one connected Gmail every email leaves from. Without it: bell only. */
  gmail?: GmailService;
};

/** The connected Gmail as the pages show a sender (MailSender of notification-types.ts). */
const gmailSenderView = (status: GmailStatus | null) => (status ? { address: status.address, grantedAt: status.connectedAt, lastError: status.lastError } : null);

export function createAnnouncementsRouter(pool: DatabasePool | undefined, webOrigin: string, options: AnnouncementsRouterOptions = {}) {
  const router = Router();
  const staff = [...(options.staffEmailDomains ?? [])].map((domain) => domain.toLowerCase());
  const gmail = options.gmail;

  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.use(requireAdminAccess);
  router.use(async (req, res, next) => {
    if (!pool) { res.status(503).json({ error: "database_required" }); return; }
    if (!["GET", "HEAD"].includes(req.method) && req.get("origin") !== webOrigin) { res.status(403).json({ error: "invalid_origin" }); return; }
    await access(pool, req.session.user!);
    next();
  });

  /**
   * The connected Gmail, usable now: 503 mail_unavailable when the server has no Google settings, 409 gmail_required while
   * none is connected or Google refused it (connect again on Thông báo tự động).
   */
  const usableGmail = async (): Promise<GmailStatus> => {
    if (!gmail) throw new AnnouncementError("mail_unavailable", 503);
    const status = await gmail.status();
    if (!status || status.lastError) throw new AnnouncementError("gmail_required", 409);
    return status;
  };

  router.get("/", async (req, res) => {
    const query = listQuery.parse(req.query);
    const rows = await listAnnouncements(pool!, query.sort, query.dir ?? query.order);
    res.json({ items: rows.map(presentAnnouncement) });
  });

  router.get("/options", async (req, res) => {
    z.object({}).strict().parse(req.query);
    res.json(await announcementOptions(pool!, staff));
  });

  router.get("/reach", async (req, res) => {
    const query = reachQuery.parse(req.query);
    res.json(await reachCount(pool!, { cohorts: unique(query.cohorts), majors: unique(query.majors) }, staff));
  });

  /** "Chọn sinh viên": the students an announcement may be sent to that match the words typed. */
  router.get("/students", async (req, res) => {
    const query = studentsQuery.parse(req.query);
    res.json({ items: await searchRecipients(pool!, query.q ?? "", staff, query.limit ?? 20) });
  });

  /** Whether email can be sent at all, and the connected Gmail. */
  router.get("/mail-sender", async (req, res) => {
    z.object({}).strict().parse(req.query);
    res.json({ available: Boolean(gmail), sender: gmail ? gmailSenderView(await gmail.status()) : null });
  });

  /**
   * "Kết nối Gmail" (Thông báo tự động): the address of Google's consent page; Google sends the admin back to
   * /api/auth/google/callback (auth/router.ts), which keeps the permission. One request at a time per session.
   */
  router.post("/gmail/connect", async (req, res) => {
    z.object({}).strict().parse(req.body ?? {});
    if (!gmail) throw new AnnouncementError("gmail_unavailable", 503);
    const transaction = createGmailTransaction();
    req.session.gmailConnect = transaction;
    await new Promise<void>((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
    res.json({ url: gmail.consentUrl(transaction) });
  });

  /** "Ngắt kết nối Gmail": EduPath AI forgets Google's permission at once; nothing is sent until an admin connects again. */
  router.delete("/gmail", async (req, res) => {
    z.object({}).strict().parse(req.body ?? {});
    if (!gmail) throw new AnnouncementError("gmail_unavailable", 503);
    const before = await gmail.status();
    if (!await gmail.disconnect()) throw new AnnouncementError("not_found", 404);
    res.json({ address: before?.address ?? null, mail: await autoMailState() });
  });

  /**
   * "Gửi email thử cho chính tôi": one message from the connected Gmail to the caller's own address, the draft when it has a
   * title and a text.
   */
  router.post("/mail-sender/test", async (req, res) => {
    const input = testBody.parse(req.body ?? {});
    const user = req.session.user!;
    await usableGmail();
    let box: OpenGmail;
    try {
      box = await gmail!.open();
    } catch (error) {
      const code = error instanceof GmailError ? error.code : "token_failed";
      if (code === "grant_required" || code === "not_connected") throw new AnnouncementError("gmail_required", 409);
      throw new AnnouncementError("send_failed", 502, { code });
    }
    const to = (await pool!.query<{ address: string | null }>(`SELECT ${RECIPIENT_ADDRESS} AS address FROM users u WHERE u.id=$1`, [user.userId])).rows[0]?.address;
    if (!to) throw new AnnouncementError("no_mailbox", 409);
    const title = cleanTitle(input.title), body = cleanBody(input.body);
    const link = isPortalPage(input.link) ? input.link : null;
    const preview = Boolean(title && body);
    const name = personName(user.name);
    const message = preview
      ? announcementMailMessage({ to, name, title, body, link, sender: input.sender ?? "edupath", sentAt: new Date() }, webOrigin)
      : gmailTestMessage(to, name, box.address, new Date(), webOrigin);
    const result = await box.send(message);
    if (!result.ok) throw new AnnouncementError("send_failed", 502, { code: result.code });
    res.json({ sent: true, to, preview });
  });

  router.post("/", async (req, res) => {
    const parsed = sendBody.safeParse(req.body ?? {});
    if (!parsed.success) throw new AnnouncementError("invalid_input", 400);
    const title = cleanTitle(parsed.data.title);
    const body = cleanBody(parsed.data.body);
    if (!title) throw new AnnouncementError("title_required", 400);
    if (!body) throw new AnnouncementError("body_required", 400);
    if (Array.from(title).length > ANNOUNCEMENT_TITLE_MAX || Array.from(body).length > ANNOUNCEMENT_BODY_MAX) throw new AnnouncementError("invalid_input", 400);
    const link = parsed.data.link?.trim() || null;
    if (link !== null && !isPortalPage(link)) throw new AnnouncementError("invalid_input", 400);
    const students = [...new Set(parsed.data.students)];
    // Either a group (cohorts, majors) or picked students, never both.
    if (students.length && (parsed.data.cohorts.length || parsed.data.majors.length)) throw new AnnouncementError("invalid_input", 400);
    const target: AnnouncementTarget = students.length
      ? { cohorts: [], majors: [], students } : { cohorts: unique(parsed.data.cohorts), majors: unique(parsed.data.majors) };
    const user = req.session.user!;
    const email = parsed.data.email ? { senderId: user.userId, from: (await usableGmail()).address } : null;
    const client = await pool!.connect();
    try {
      await client.query("BEGIN");
      await access(client, user, true);
      const sent = await sendAnnouncement(client, user.userId, { title, body, link, target, sender: parsed.data.sender }, staff, email);
      if (!sent) throw new AnnouncementError("no_recipients", 400);
      await client.query("COMMIT");
      res.status(201).json({ announcement: presentAnnouncement(sent) });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });

  router.post("/:id/withdraw", async (req, res) => {
    z.object({}).strict().parse(req.body ?? {});
    const announcementId = id.parse(req.params.id);
    const client = await pool!.connect();
    try {
      await client.query("BEGIN");
      await access(client, req.session.user!, true);
      const outcome = await withdrawAnnouncement(client, announcementId);
      if (outcome === "missing") throw new AnnouncementError("not_found", 404);
      if (outcome === "withdrawn") throw new AnnouncementError("already_withdrawn", 409);
      await client.query("COMMIT");
      res.json({ announcement: presentAnnouncement(outcome) });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });

  /** The students an announcement was sent to by picking them (none for one sent to cohorts and majors). */
  router.get("/:id/recipients", async (req, res) => {
    z.object({}).strict().parse(req.query);
    const found = await findAnnouncement(pool!, id.parse(req.params.id));
    if (!found) throw new AnnouncementError("not_found", 404);
    res.json({ items: await announcementStudents(pool!, found.target?.students ?? []) });
  });

  /** AD-NOTI-05: the messages of an announcement that did not go out, and why. */
  router.get("/:id/emails", async (req, res) => {
    z.object({}).strict().parse(req.query);
    const announcementId = id.parse(req.params.id);
    if (!await findAnnouncement(pool!, announcementId)) throw new AnnouncementError("not_found", 404);
    res.json({ items: await emailProblems(pool!, announcementId) });
  });

  /** "Gửi lại thư lỗi": the failed messages go again from the connected Gmail, under the member who asks. */
  router.post("/:id/emails/retry", async (req, res) => {
    z.object({}).strict().parse(req.body ?? {});
    const announcementId = id.parse(req.params.id);
    const user = req.session.user!;
    const sender = await usableGmail();
    const client = await pool!.connect();
    try {
      await client.query("BEGIN");
      await access(client, user, true);
      const found = await findAnnouncement(client, announcementId);
      if (!found) throw new AnnouncementError("not_found", 404);
      if (found.withdrawnAt) throw new AnnouncementError("already_withdrawn", 409);
      const requeued = await retryFailedEmails(client, announcementId, user.userId, sender.address);
      await client.query("COMMIT");
      res.json({ announcement: presentAnnouncement((await findAnnouncement(pool!, announcementId))!), requeued });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });

  /** The email of the settings page: whether the server sends any, and the connected Gmail (null while none is). */
  const autoMailState = async () => ({ available: Boolean(gmail), gmail: gmail ? await gmail.status() : null });

  /** AD-NOTI-06 Thông báo tự động: the kinds of automatic notifications, whether each is on and goes by email. */
  router.get("/settings", async (req, res) => {
    z.object({}).strict().parse(req.query);
    res.json({ items: await listNotificationSettings(pool!), mail: await autoMailState() });
  });

  /**
   * Turns a kind's bell notification and/or its email on or off. An email goes on only with its bell notification and while
   * the Gmail is connected; the queue then has an account to hold the emails under (nameQueueOwner).
   */
  router.put("/settings/:setting", async (req, res) => {
    const key = z.enum(NOTIFICATION_SETTING_KEYS).parse(req.params.setting);
    const change = settingBody.parse(req.body ?? {});
    const user = req.session.user!;
    if (NOTIFICATION_SETTINGS.find((item) => item.key === key)!.bellLocked && change.enabled === false) throw new AnnouncementError("bell_locked", 400);
    if (change.email === true) {
      if (change.enabled === false) throw new AnnouncementError("invalid_input", 400);
      if (!gmail) throw new AnnouncementError("mail_unavailable", 503);
      const current = (await listNotificationSettings(pool!)).find((item) => item.key === key)!;
      if (!current.enabled && change.enabled !== true) throw new AnnouncementError("bell_off", 409);
      await usableGmail();
      await nameQueueOwner(pool!, user.userId);
    }
    res.json({ setting: await saveNotificationSetting(pool!, key, change, user.userId), mail: await autoMailState() });
  });

  /** "Gửi lại email lỗi": the failed automatic emails of the last 30 days go again from the connected Gmail. */
  router.post("/settings/retry-emails", async (req, res) => {
    z.object({}).strict().parse(req.body ?? {});
    await usableGmail();
    const owner = await nameQueueOwner(pool!, req.session.user!.userId);
    res.json({ requeued: await retryFailedNotificationEmails(pool!, owner), items: await listNotificationSettings(pool!) });
  });

  router.use((_req, res) => { res.status(404).json({ error: "not_found" }); });
  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof AnnouncementError) { res.status(error.status).json({ error: error.code, ...error.detail }); return; }
    if (error instanceof z.ZodError) { res.status(400).json({ error: "invalid_input" }); return; }
    next(error);
  };
  router.use(errors);
  return router;
}

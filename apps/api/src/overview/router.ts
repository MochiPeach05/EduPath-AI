// GET /api/student/overview (Tổng quan, STU-PROG-01…03, 2026-10-30): the student dashboard in one read-only snapshot.
// Contract: apps/web/src/student/overview/overview-types.ts. Errors: 401, 403 account_unavailable, 400 invalid_input, 503 database_required.
import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import type { PoolClient } from "pg";
import type { DatabasePool } from "../db/pool.js";
import { inReadOnlySnapshot } from "../db/transaction.js";
import { snapshotReads, type ReferenceCache } from "../db/reference-cache.js";
import type { StudentRowCache } from "../db/student-row-cache.js";
import { requireAuthentication } from "../middleware/authorization.js";
import { studentAccess } from "../middleware/student-access.js";
import { studentUser } from "../advisors/access.js";
import { notifyWarnings } from "../notifications/notify.js";
import { readOverview } from "./overview.js";
import type { OverviewResponse } from "./types.js";

/**
 * The "Cần chú ý" warnings become notifications of the bell, each one once (notifications/notify.ts notifyWarnings,
 * keyed by the warning's kind and key): after a transcript import (app.ts afterTranscriptImport) and whenever Tổng quan
 * is read. Best effort: a failure is logged with its name only, never thrown.
 */
export async function refreshWarningNotifications(pool: DatabasePool, userId: string, now: Date = new Date(), overview?: OverviewResponse): Promise<void> {
  try {
    const current = overview ?? await inReadOnlySnapshot(pool, (client) => readOverview(client, userId, now));
    await notifyWarnings(pool, userId, current.warnings.items);
  } catch (error) {
    console.error(`[overview] warning notifications not written (${error instanceof Error ? error.name : "error"})`);
  }
}

export function createOverviewRouter(pool: DatabasePool | undefined, options: { now?: () => Date; reference?: ReferenceCache; rows?: StudentRowCache } = {}) {
  const router = Router();
  const now = options.now ?? (() => new Date());
  router.use(requireAuthentication);
  router.use(studentAccess(pool, { reuseAccountCheck: true }));

  router.get("/", async (req, res) => {
    z.object({}).strict().parse(req.query);
    // The CTĐT, KHĐT, standards and skill configuration from the shared reference cache, and each other read once in the
    // snapshot (db/reference-cache.ts, 2026-11-10: 45 round trips to the database a request); the reader comes first,
    // after the cache asked whether anything was written from outside the app (at most every 30 seconds).
    await options.reference?.validate();
    const reader = options.reference?.reader();
    const client = await pool!.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      // readOverview and every part of it only call query() (checked 2026-11-10).
      // The stored transcript and the newest competency result come only when they changed (db/student-row-cache.ts).
      const overview = await readOverview(snapshotReads(options.rows ? options.rows.reads(client) : client, reader) as PoolClient, studentUser(req).userId, now());
      await client.query("COMMIT");
      res.json(overview);
      void refreshWarningNotifications(pool!, studentUser(req).userId, now(), overview);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });

  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof z.ZodError) { res.status(400).json({ error: "invalid_input" }); return; }
    next(error);
  };
  router.use(errors);
  return router;
}

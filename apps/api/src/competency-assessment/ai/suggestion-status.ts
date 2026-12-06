// GET /status of the admin AI-suggestion routers (careers/ai-suggestions, competencies/ai), which wrote the same route
// twice: whether the feature is on, and whether a worker that takes the router's job kind was seen within
// WORKER_ONLINE_SECONDS. Stuck jobs are expired on the way, as on every read of those routers.
import type { RequestHandler } from "express";
import { z } from "zod";
import type { DatabasePool } from "../../db/pool.js";
import { iso } from "../../db/timestamp.js";
import { WORKER_ONLINE_SECONDS } from "./queue.js";

export function suggestionStatusRoute(pool: DatabasePool, options: { enabled: boolean; kind: string; expireQuietly: () => Promise<unknown> }): RequestHandler {
  return async (req, res) => {
    z.object({}).strict().parse(req.query);
    if (!options.enabled) {
      res.json({ enabled: false, worker: { online: false, supportsSuggestions: false, seenAt: null } });
      return;
    }
    const status = await pool.query<{ seenAt: Date | string; online: boolean; kinds: string[] | null }>(
      `SELECT seen_at AS "seenAt",seen_at>now()-make_interval(secs => $1) AS online,kinds FROM stu_comp_ai_worker_status WHERE id=1`,
      [WORKER_ONLINE_SECONDS]);
    await options.expireQuietly();
    const row = status.rows[0];
    const online = row?.online === true;
    res.json({ enabled: true, worker: {
      online,
      supportsSuggestions: online && (row?.kinds ?? []).includes(options.kind),
      seenAt: row ? iso(row.seenAt) : null
    } });
  };
}

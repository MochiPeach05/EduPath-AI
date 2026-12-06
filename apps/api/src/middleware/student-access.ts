// What every /api/student router asks before its routes, after requireAuthentication (the routers wrote this block out
// one by one): answers are never cached, the database must be configured (503 database_required), and the account of
// studentUser(request) (the student, or the student a cố vấn học tập works for) must still be active in its tenant
// (403 account_unavailable). The options are the three ways the routers differ; the order of the checks is theirs.
import type { RequestHandler } from "express";
import { studentAccountChecked, studentUser } from "../advisors/access.js";
import type { DatabasePool } from "../db/pool.js";

export type StudentAccessOptions = {
  /** A router that changes data: a write (anything but GET/HEAD) must come from this origin, else 403 invalid_origin. Checked before the account. */
  writesFrom?: string;
  /** A router that only reads: anything but GET/HEAD answers 405 read_only (Allow: GET, HEAD). Checked after the account. */
  readOnly?: boolean;
  /** Skip the account query when the /api check of this request already found the student's own account active (access.ts studentAccountChecked). */
  reuseAccountCheck?: boolean;
};

export function studentAccess(pool: DatabasePool | undefined, options: StudentAccessOptions = {}): RequestHandler {
  const checksOrigin = "writesFrom" in options;
  return async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!pool) { res.status(503).json({ error: "database_required" }); return; }
    const write = !["GET", "HEAD"].includes(req.method);
    if (checksOrigin && write && req.get("origin") !== options.writesFrom) { res.status(403).json({ error: "invalid_origin" }); return; }
    const user = studentUser(req);
    if (!(options.reuseAccountCheck && studentAccountChecked(req, res))) {
      const active = await pool.query("SELECT id FROM users WHERE id=$1 AND entra_tenant_id=$2 AND is_active", [user.userId, user.tenantId]);
      if (!active.rowCount) { res.status(403).json({ error: "account_unavailable" }); return; }
    }
    if (options.readOnly && write) {
      res.setHeader("Allow", "GET, HEAD");
      res.status(405).json({ error: "read_only" });
      return;
    }
    next();
  };
}

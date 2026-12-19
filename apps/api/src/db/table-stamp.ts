// "Did anything write these tables?" in one small answer (2026-12-19, the Supabase egress warning: the database sent
// about 11 GB a month, most of it the same catalog rows read again and again to see whether they had changed).
import type { DatabasePool } from "./pool.js";
import { REFERENCE_TABLES } from "./reference-cache.js";

type Db = Pick<DatabasePool, "query">;

/**
 * PostgreSQL counts the rows inserted, updated and deleted in every table (pg_stat_user_tables, kept for autovacuum).
 * The md5 of those counters changes whenever one of `tables` is written, by the app, a script or the database console,
 * and costs one read of the statistics (32 characters back) instead of the tables themselves.
 * A transaction's counters are reported after it ends, at most about 10 seconds later, never before its commit: whoever
 * sees a new stamp then reads the committed rows. Rolled-back writes and a statistics reset change it too, which only
 * costs one read too many.
 */
const STAMP_SQL = `SELECT COALESCE(md5(string_agg(relid::text||':'||n_tup_ins::text||':'||n_tup_upd::text||':'||n_tup_del::text, ',' ORDER BY relid)), '') AS stamp
  FROM pg_stat_user_tables WHERE schemaname = current_schema() AND relname = ANY($1::text[])`;

/** The write stamp of `tables` in the current schema; throws when the statistics name none of them. */
export async function readTableStamp(db: Db, tables: Iterable<string>): Promise<string> {
  const result = await db.query<{ stamp: string }>(STAMP_SQL, [[...tables]]);
  const stamp = result.rows[0]?.stamp;
  if (typeof stamp !== "string" || !stamp) throw new Error("table_stamp_unavailable");
  return stamp;
}

/**
 * The write stamp of the reference tables (CTĐT, KHĐT, graduation standards, skill configuration, careers): what the
 * student pages' reference cache (reference-cache.ts) and the knowledge index of Trợ lý AI are current against.
 */
export const readReferenceStamp = (db: Db): Promise<string> => readTableStamp(db, REFERENCE_TABLES);

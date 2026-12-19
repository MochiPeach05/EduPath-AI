// The two big rows of a student that the pages read on every request (2026-12-19, the Supabase egress warning): the
// stored transcript (24 kB as text) and the newest competency result (156 kB). Tổng quan alone read both on every load and
// again every 30 seconds while its tab was open, about 0.75 GB of the 7.3 GB the database sent in 19 days.
//
// Here the database decides on every read: the statement carries the version of the copy this process holds, and the
// database sends the big column only when its row is another one (an HTTP "If-None-Match" in SQL). Nothing is ever
// answered without asking, so a new transcript, a new assessment, a deleted row, a rolled-back write or an edit in the
// database console all show at once; only the bytes of an unchanged row stay home.
import type { PoolClient } from "pg";
import { NEWEST_ASSESSMENT_SQL, TRANSCRIPT_SQL } from "./student-rows.js";

type Db = Pick<PoolClient, "query">;
type Rows = { rows: unknown[]; rowCount: number | null; command: string };
/** How a statement reaches the database on the caller's own pool or connection (its transaction, its snapshot). */
type Send = (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>;
type Found = Record<string, unknown> & { tag: string; same: boolean | null; body: string | null };

/**
 * What tells one stored row from another: its own version and the transaction that wrote it (xmin). The app gives every
 * transcript write a new version and never rewrites a result; xmin also catches an edit made in place from outside.
 */
type Read = {
  name: string;
  /** $1 the student, $2 and $3 the version and xmin of the copy held (NULL: none): `same` says the row is that copy, and then `body` is NULL. */
  sql: string;
  version(found: Found): string;
  /** The row as the original statement returns it. */
  row(found: Found, value: unknown): Record<string, unknown>;
};

const READS = new Map<string, Read>([
  [TRANSCRIPT_SQL, {
    name: "transcript",
    sql: `SELECT version,updated_at,xmin::text AS tag,(version::text=$2::text AND xmin::text=$3::text) IS TRUE AS same,
      CASE WHEN version::text=$2::text AND xmin::text=$3::text THEN NULL ELSE parsed_data::text END AS body
      FROM student_transcripts WHERE user_id=$1`,
    version: (found) => String(found.version),
    row: (found, data) => ({ version: found.version, data, updated_at: found.updated_at }),
  }],
  [NEWEST_ASSESSMENT_SQL, {
    name: "assessment",
    // The newest row is found first, so only its result is ever turned into text.
    sql: `SELECT a.id,a.created_at AS "createdAt",a.xmin::text AS tag,(a.id::text=$2::text AND a.xmin::text=$3::text) IS TRUE AS same,
      CASE WHEN a.id::text=$2::text AND a.xmin::text=$3::text THEN NULL ELSE a.computed::text END AS body
      FROM (SELECT id FROM stu_comp_assessments WHERE user_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1) newest
      JOIN stu_comp_assessments a ON a.id=newest.id`,
    version: (found) => String(found.id),
    row: (found, computed) => ({ id: found.id, createdAt: found.createdAt, computed }),
  }],
]);

type Held = { version: string; tag: string; body: Buffer; usedAt: number };

export type StudentRowCache = {
  /**
   * The answer to one of the two statements (TRANSCRIPT_SQL, NEWEST_ASSESSMENT_SQL with the student's id), asked through
   * `send` with the held copy's version; null for any other statement, which the caller sends itself.
   */
  answer(text: string, values: unknown[] | undefined, send: Send): Promise<Rows> | null;
  /** `db` with those two statements answered that way; everything else is `db`'s. For code that only calls query(). */
  reads<T extends Db>(db: T): T;
  /** For tests: the number of rows held and their bytes. */
  size(): number;
  bytes(): number;
};

/**
 * Holds at most maxBytes of JSON text (32 MB: about 170 students with both rows), the row unused the longest goes first,
 * and no row longer than maxIdleMs (2 hours) after its last read: what a student deleted does not stay in memory.
 */
export function createStudentRowCache(options: { maxBytes?: number; maxIdleMs?: number; now?: () => number } = {}): StudentRowCache {
  const maxBytes = options.maxBytes ?? 32 * 1024 * 1024;
  const maxIdleMs = options.maxIdleMs ?? 2 * 60 * 60_000;
  const now = options.now ?? Date.now;
  // In the order of the last read: the first is the one unused the longest.
  const held = new Map<string, Held>();
  let bytes = 0;

  const drop = (key: string) => {
    const old = held.get(key);
    if (!old) return;
    bytes -= old.body.length;
    held.delete(key);
  };
  const keep = (key: string, value: Held) => {
    drop(key);
    if (value.body.length > maxBytes) return;
    held.set(key, value);
    bytes += value.body.length;
    while (bytes > maxBytes) drop(held.keys().next().value!);
  };
  const dropIdle = () => {
    const oldest = now() - maxIdleMs;
    for (const [key, value] of held) {
      if (value.usedAt > oldest) break;
      drop(key);
    }
  };

  const answer = (text: string, values: unknown[] | undefined, send: Send): Promise<Rows> | null => {
    const read = READS.get(text);
    const userId = values?.length === 1 ? values[0] : null;
    if (!read || typeof userId !== "string") return null;
    return (async () => {
      const key = `${read.name}:${userId}`;
      dropIdle();
      // The copy whose version is sent: "same" in the answer means this one, whatever is kept meanwhile.
      const mine = held.get(key);
      const result = await send(read.sql, [userId, mine?.version ?? null, mine?.tag ?? null]);
      const found = result.rows[0] as Found | undefined;
      if (!found) {
        drop(key);
        return { rows: [], rowCount: 0, command: "SELECT" };
      }
      let body: Buffer;
      if (mine && found.same === true && mine.version === read.version(found) && mine.tag === found.tag) {
        body = mine.body;
        mine.usedAt = now();
        if (held.get(key) === mine) {
          // Used again: the last to go when the cache is full.
          held.delete(key);
          held.set(key, mine);
        }
      } else {
        body = Buffer.from(found.body ?? "null", "utf8");
        keep(key, { version: read.version(found), tag: found.tag, body, usedAt: now() });
      }
      // Every caller parses its own copy, as it would from the database.
      return { rows: [read.row(found, JSON.parse(body.toString("utf8")))], rowCount: 1, command: "SELECT" };
    })();
  };

  const reads = <T extends Db>(db: T): T => {
    const send: Send = (text, values) => db.query(text, values);
    const query = (...args: unknown[]) => {
      const answered = typeof args[0] === "string" && args.length <= 2 && (args[1] === undefined || Array.isArray(args[1]))
        ? answer(args[0], args[1] as unknown[] | undefined, send) : null;
      return answered ?? (db.query as unknown as (...rest: unknown[]) => unknown)(...args);
    };
    return new Proxy(db, {
      get(target, property) {
        if (property === "query") return query;
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === "function" ? (value as (...rest: unknown[]) => unknown).bind(target) : value;
      },
    });
  };

  return { answer, reads, size: () => held.size, bytes: () => bytes };
}

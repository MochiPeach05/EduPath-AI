// The pool the student API reads through (2026-12-19, the Supabase egress warning): the database sent about 11 GB a
// month, and a sixth of it was the same reference rows (graduation standards, CTĐT courses, the skill configuration) read
// again by every student page, which the web asks again every 30 seconds. Only Tổng quan and Định hướng nghề nghiệp kept
// them between requests (db/reference-cache.ts); through this pool every student route does, with no change to its code.
import type { PoolClient, QueryResult } from "pg";
import type { DatabasePool } from "./pool.js";
import { queryKey, readsOnlyReference, writesReference, type ReferenceCache } from "./reference-cache.js";
import type { StudentRowCache } from "./student-row-cache.js";

type Rows = { rows: unknown[]; rowCount: number | null; command: string };
type Kind = "reference" | "write" | "other";
type Send = (...args: unknown[]) => Promise<QueryResult>;

/** A call the cache may answer: a statement text, at most an array of parameters, no callback (a query object goes to the database). */
const plain = (args: unknown[]): args is [string, unknown[]?] =>
  typeof args[0] === "string" && args.length <= 2 && (args[1] === undefined || Array.isArray(args[1]));

/** The cache key of a statement, or null when its parameters have no JSON form (the statement then goes to the database). */
function keyOf(text: string, values: unknown): string | null {
  try { return queryKey(text, values); } catch { return null; }
}

async function rowsOf(send: () => Promise<QueryResult>): Promise<Rows> {
  const result = await send();
  return { rows: result.rows, rowCount: result.rowCount, command: result.command };
}

/**
 * `pool` for code that never writes the reference tables (the student API): a statement that only reads them
 * (readsOnlyReference) is answered from `cache` while it is current, each caller with its own copy of the rows (rows,
 * rowCount and command only); every other statement goes to the database unchanged, on the pool or on the connection it
 * was sent on, so a transaction keeps its own reads and writes.
 *
 * A connection's reader is created before the connection is taken, so before its transaction's snapshot: rows read in an
 * older snapshot are never kept after a newer write (reference-cache.ts). The stamp is asked there too, never while the
 * connection is held. Should a statement write a reference table after all, the cache is emptied at once and again when
 * the connection is released, and that connection reads the database from then on (its transaction sees its own rows).
 *
 * With `rows` (student-row-cache.ts), the student's stored transcript and newest competency result are asked for with the
 * version of the copy held here, on the pool or the connection the statement was sent on: the database sends the big
 * column only when the row changed.
 *
 * Never for the admin API or the AI worker's routes, whose transactions write these tables and read them back.
 */
export function referenceReads(pool: DatabasePool, cache: ReferenceCache, rows?: StudentRowCache): DatabasePool {
  // Statement texts are constants of the code, a few hundred of them; one built from its input is forgotten with the rest.
  const kinds = new Map<string, Kind>();
  const kindOf = (text: string): Kind => {
    let kind = kinds.get(text);
    if (!kind) {
      kind = readsOnlyReference(text) ? "reference" : writesReference(text) ? "write" : "other";
      if (kinds.size >= 5000) kinds.clear();
      kinds.set(text, kind);
    }
    return kind;
  };

  const query = async (...args: unknown[]) => {
    const send = () => (pool.query as unknown as Send)(...args);
    if (!plain(args)) return send();
    const row = rows?.answer(args[0], args[1], (text, values) => pool.query(text, values));
    if (row) return row;
    const kind = kindOf(args[0]);
    if (kind === "write") {
      cache.invalidate();
      try { return await send(); } finally { cache.invalidate(); }
    }
    const key = kind === "reference" ? keyOf(args[0], args[1]) : null;
    if (key === null) return send();
    await cache.validate();
    return cache.reader().read(key, () => rowsOf(send));
  };

  const connect = async (...args: unknown[]) => {
    // The callback form is not used by the app: it gets the pool's own connection.
    if (args.length) return (pool.connect as unknown as (...rest: unknown[]) => unknown)(...args);
    await cache.validate();
    const reader = cache.reader();
    const client = await pool.connect();
    let wrote = false;
    const clientQuery = async (...queryArgs: unknown[]) => {
      const send = () => (client.query as unknown as Send)(...queryArgs);
      if (!plain(queryArgs)) return send();
      const row = rows?.answer(queryArgs[0], queryArgs[1], (text, values) => client.query(text, values));
      if (row) return row;
      const kind = kindOf(queryArgs[0]);
      if (kind === "write" && !wrote) {
        wrote = true;
        cache.invalidate();
      }
      const key = kind === "reference" && !wrote ? keyOf(queryArgs[0], queryArgs[1]) : null;
      return key === null ? send() : reader.read(key, () => rowsOf(send));
    };
    const release = (...releaseArgs: unknown[]) => {
      try { (client.release as unknown as (...rest: unknown[]) => void)(...releaseArgs); } finally { if (wrote) cache.invalidate(); }
    };
    return new Proxy(client, {
      get(target, property) {
        if (property === "query") return clientQuery;
        if (property === "release") return release;
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === "function" ? (value as (...rest: unknown[]) => unknown).bind(target) : value;
      },
    }) as PoolClient;
  };

  return new Proxy(pool, {
    get(target, property) {
      if (property === "query") return query;
      if (property === "connect") return connect;
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? (value as (...rest: unknown[]) => unknown).bind(target) : value;
    },
  });
}

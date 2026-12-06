// One transaction on a connection of its own, the way every module ran it by hand: BEGIN, the work, COMMIT; on any error
// ROLLBACK (a failing ROLLBACK is ignored) and the error goes on to the caller; the connection is always released.
import type { PoolClient } from "pg";
import type { DatabasePool } from "./pool.js";

async function run<T>(pool: Pick<DatabasePool, "connect">, begin: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(begin);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** A read-write transaction (BEGIN … COMMIT) around `work`. */
export function inTransaction<T>(pool: Pick<DatabasePool, "connect">, work: (client: PoolClient) => Promise<T>): Promise<T> {
  return run(pool, "BEGIN", work);
}

/** `work` in one REPEATABLE READ READ ONLY snapshot: every read of it sees the database at the same moment. */
export function inReadOnlySnapshot<T>(pool: Pick<DatabasePool, "connect">, work: (client: PoolClient) => Promise<T>): Promise<T> {
  return run(pool, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY", work);
}

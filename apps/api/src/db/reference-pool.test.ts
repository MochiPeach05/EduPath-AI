import { describe, expect, it, vi } from "vitest";
import type { DatabasePool } from "./pool.js";
import { createReferenceCache } from "./reference-cache.js";
import { referenceReads } from "./reference-pool.js";
import { createStudentRowCache } from "./student-row-cache.js";
import { NEWEST_ASSESSMENT_SQL, PROFILE_SQL, TRANSCRIPT_SQL } from "./student-rows.js";

const STANDARD_SQL = "SELECT g.cohort_code,r.data FROM graduation_standards g JOIN graduation_revisions r ON r.id=g.current_revision WHERE g.is_active AND g.cohort_code=ANY($1::text[])";
const COURSES_SQL = "SELECT code,name,credits FROM curriculum_courses WHERE revision_id=$1 ORDER BY position";
const SKILL_WRITE_SQL = "UPDATE ad_comp_skills SET is_active=false WHERE skill_id=$1";

type Sent = { on: string; text: string; values?: unknown[] };

/** A pool that records what reaches the database, on the pool and on each connection ("c1", "c2", …). */
function fakePool(answer: (text: string) => unknown[] = () => [{ data: { credits: 3 }, at: new Date("2026-12-19T00:00:00Z") }]) {
  const sent: Sent[] = [];
  const released: string[] = [];
  let clients = 0;
  const run = (on: string) => vi.fn(async (text: unknown, values?: unknown[]) => {
    const sql = typeof text === "string" ? text : (text as { text: string }).text;
    sent.push({ on, text: sql, ...(values ? { values } : {}) });
    const rows = answer(sql);
    return { rows, rowCount: rows.length, command: "SELECT", fields: [], oid: 0 };
  });
  const pool = {
    query: run("pool"),
    connect: vi.fn(async () => {
      const name = `c${++clients}`;
      return { name, query: run(name), release: vi.fn(() => { released.push(name); }), listenerCount: () => 0 };
    }),
    totalCount: 7,
    on: vi.fn(function on(this: unknown) { return this; }),
  };
  return { pool: pool as unknown as DatabasePool, raw: pool, sent, released, texts: (on?: string) => sent.filter((item) => !on || item.on === on).map((item) => item.text) };
}

describe("referenceReads", () => {
  it("answers a reference read from memory after the first, each caller with its own copy", async () => {
    const { pool, sent } = fakePool();
    const db = referenceReads(pool, createReferenceCache());
    const first = await db.query(STANDARD_SQL, [["K29"]]);
    (first.rows[0] as { data: { credits: number } }).data.credits = 99;
    const second = await db.query(STANDARD_SQL, [["K29"]]);
    expect(sent).toHaveLength(1);
    expect(second.rows).toEqual([{ data: { credits: 3 }, at: new Date("2026-12-19T00:00:00Z") }]);
    expect(second.rowCount).toBe(1);
    expect(second.command).toBe("SELECT");
    // Other parameters are another read.
    await db.query(STANDARD_SQL, [["K30"]]);
    expect(sent).toHaveLength(2);
  });

  it("sends every other statement to the database each time, unchanged", async () => {
    const { pool, sent, raw } = fakePool();
    const db = referenceReads(pool, createReferenceCache());
    await db.query(PROFILE_SQL, ["u1"]);
    await db.query(PROFILE_SQL, ["u1"]);
    await db.query("SELECT deleted_at FROM career_positions WHERE id=$1 FOR SHARE", ["c"]);
    await db.query("SELECT deleted_at FROM career_positions WHERE id=$1 FOR SHARE", ["c"]);
    // A query object is not looked at.
    await db.query({ text: COURSES_SQL, values: ["r1"] });
    await db.query({ text: COURSES_SQL, values: ["r1"] });
    expect(sent).toHaveLength(6);
    expect(raw.query).toHaveBeenNthCalledWith(1, PROFILE_SQL, ["u1"]);
    expect(raw.query).toHaveBeenNthCalledWith(5, { text: COURSES_SQL, values: ["r1"] });
  });

  it("answers reference reads on a connection too, and leaves its transaction and its other statements alone", async () => {
    const { pool, texts, released } = fakePool();
    const db = referenceReads(pool, createReferenceCache());
    await db.query(COURSES_SQL, ["r1"]);
    const client = await db.connect();
    await client.query("BEGIN");
    await client.query(PROFILE_SQL, ["u1"]);
    expect((await client.query(COURSES_SQL, ["r1"])).rows).toHaveLength(1);
    await client.query(COURSES_SQL, ["r2"]);
    await client.query("COMMIT");
    client.release();
    expect(texts("c1")).toEqual(["BEGIN", PROFILE_SQL, COURSES_SQL, "COMMIT"]);
    expect(released).toEqual(["c1"]);
    // What the connection read is kept for the next request.
    await db.query(COURSES_SQL, ["r2"]);
    expect(texts("pool")).toEqual([COURSES_SQL]);
  });

  it("keeps nothing a connection read after a write that came after it was taken (its snapshot may be older)", async () => {
    const { pool, texts } = fakePool();
    const cache = createReferenceCache();
    const db = referenceReads(pool, cache);
    const client = await db.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    cache.invalidate();
    await client.query(COURSES_SQL, ["r1"]);
    client.release();
    expect(cache.size()).toBe(0);
    await db.query(COURSES_SQL, ["r1"]);
    expect(texts("pool")).toEqual([COURSES_SQL]);
  });

  it("asks the stamp before a connection is taken and before a reference read, never for another statement", async () => {
    const order: string[] = [];
    const { pool, raw } = fakePool();
    raw.connect.mockImplementation(async () => { order.push("connect"); return { query: vi.fn(async () => ({ rows: [], rowCount: 0, command: "SELECT" })), release: vi.fn() }; });
    let clock = 0;
    const cache = createReferenceCache({ now: () => clock, checkEveryMs: 30_000, stamp: async () => { order.push("stamp"); return "s1"; } });
    const db = referenceReads(pool, cache);
    await db.query(PROFILE_SQL, ["u1"]);
    expect(order).toEqual([]);
    (await db.connect()).release();
    expect(order).toEqual(["stamp", "connect"]);
    clock = 30_000;
    await db.query(COURSES_SQL, ["r1"]);
    expect(order).toEqual(["stamp", "connect", "stamp"]);
  });

  it("reads again after the stamp changed", async () => {
    const { pool, sent } = fakePool();
    let clock = 0;
    let stamp = "s1";
    const db = referenceReads(pool, createReferenceCache({ now: () => clock, checkEveryMs: 30_000, stamp: async () => stamp }));
    await db.query(COURSES_SQL, ["r1"]);
    stamp = "s2";
    clock = 10_000;
    await db.query(COURSES_SQL, ["r1"]);
    expect(sent).toHaveLength(1);
    clock = 30_000;
    await db.query(COURSES_SQL, ["r1"]);
    expect(sent).toHaveLength(2);
  });

  it("empties the cache around a write to a reference table, and the writing connection reads the database from then on", async () => {
    const { pool, texts } = fakePool();
    const cache = createReferenceCache();
    const db = referenceReads(pool, cache);
    await db.query(COURSES_SQL, ["r1"]);
    expect(cache.size()).toBe(1);
    const client = await db.connect();
    await client.query("BEGIN");
    await client.query(SKILL_WRITE_SQL, ["s1"]);
    expect(cache.size()).toBe(0);
    await client.query(COURSES_SQL, ["r1"]);
    await client.query(COURSES_SQL, ["r1"]);
    await client.query("COMMIT");
    // Another request read meanwhile: what it kept goes when the writer is done.
    await db.query(COURSES_SQL, ["r1"]);
    expect(cache.size()).toBe(1);
    client.release();
    expect(cache.size()).toBe(0);
    expect(texts("c1")).toEqual(["BEGIN", SKILL_WRITE_SQL, COURSES_SQL, COURSES_SQL, "COMMIT"]);
    // On the pool itself: emptied before and after.
    await db.query(COURSES_SQL, ["r1"]);
    await db.query(SKILL_WRITE_SQL, ["s1"]);
    expect(cache.size()).toBe(0);
  });

  it("passes a failed read on and keeps nothing of it", async () => {
    const { pool, raw } = fakePool();
    const cache = createReferenceCache();
    const db = referenceReads(pool, cache);
    raw.query.mockRejectedValueOnce(Object.assign(new Error("terminating connection"), { code: "57P01" }));
    await expect(db.query(COURSES_SQL, ["r1"])).rejects.toMatchObject({ code: "57P01" });
    expect(cache.size()).toBe(0);
    expect((await db.query(COURSES_SQL, ["r1"])).rows).toHaveLength(1);
  });

  it("sends a read whose parameters have no JSON form to the database", async () => {
    const { pool, sent } = fakePool();
    const db = referenceReads(pool, createReferenceCache());
    await db.query(COURSES_SQL, [10n]);
    await db.query(COURSES_SQL, [10n]);
    expect(sent).toHaveLength(2);
  });

  it("asks for a student's transcript and newest result with the version it holds, on the pool or the connection used", async () => {
    // The database of this test always answers "another row": version v1, written by transaction 700.
    const { pool, sent } = fakePool((text) => text.includes("AS body")
      ? [text.includes("student_transcripts") ? { version: "v1", updated_at: null, tag: "700", body: "{\"sections\":[]}" } : { id: "a1", createdAt: null, tag: "700", body: "{\"groups\":[]}" }]
      : [{ data: 1 }]);
    const db = referenceReads(pool, createReferenceCache(), createStudentRowCache());
    expect((await db.query(TRANSCRIPT_SQL, ["u1"])).rows).toEqual([{ version: "v1", data: { sections: [] }, updated_at: null }]);
    const client = await db.connect();
    await client.query("BEGIN");
    expect((await client.query(TRANSCRIPT_SQL, ["u1"])).rows).toEqual([{ version: "v1", data: { sections: [] }, updated_at: null }]);
    expect((await client.query(NEWEST_ASSESSMENT_SQL, ["u1"])).rows).toEqual([{ id: "a1", createdAt: null, computed: { groups: [] } }]);
    await client.query("COMMIT");
    client.release();
    expect(sent.map((item) => [item.on, item.text.includes("AS body") ? item.values : item.text])).toEqual([
      ["pool", ["u1", null, null]], ["c1", "BEGIN"], ["c1", ["u1", "v1", "700"]], ["c1", ["u1", null, null]], ["c1", "COMMIT"],
    ]);
    // Without the row cache the statements go as they are.
    const plainPool = fakePool();
    await referenceReads(plainPool.pool, createReferenceCache()).query(TRANSCRIPT_SQL, ["u1"]);
    expect(plainPool.texts()).toEqual([TRANSCRIPT_SQL]);
  });

  it("is the pool for everything else", async () => {
    const { pool, raw } = fakePool();
    const db = referenceReads(pool, createReferenceCache());
    expect(db.totalCount).toBe(7);
    db.on("error", () => undefined);
    expect(raw.on).toHaveBeenCalledOnce();
    const client = await db.connect();
    expect((client as unknown as { name: string }).name).toBe("c1");
    expect(client.listenerCount("error")).toBe(0);
  });
});

import { describe, expect, it, vi } from "vitest";
import { createStudentRowCache } from "./student-row-cache.js";
import { NEWEST_ASSESSMENT_SQL, PROFILE_SQL, TRANSCRIPT_SQL } from "./student-rows.js";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

type Stored = { version: string; tag: string; value: unknown; at: Date };
type Sent = { text: string; values: unknown[]; bodyBytes: number };

/**
 * A database with one transcript and one newest assessment per student, answering the conditional statements as
 * PostgreSQL does: the body only when the version or the tag sent is not the stored one.
 */
function fakeDb() {
  const transcripts = new Map<string, Stored>();
  const assessments = new Map<string, Stored>();
  const sent: Sent[] = [];
  const query = vi.fn(async (text: string, values: unknown[] = []) => {
    // A query object (never answered by the cache) is just passed.
    if (typeof text !== "string") return { rows: [{ passed: true }], rowCount: 1, command: "SELECT" };
    const table = text.includes("FROM student_transcripts") ? transcripts : text.includes("stu_comp_assessments") ? assessments : null;
    if (!table || !text.includes("AS body")) { sent.push({ text, values, bodyBytes: 0 }); return { rows: [{ passed: true }], rowCount: 1, command: "SELECT" }; }
    const row = table.get(values[0] as string);
    if (!row) { sent.push({ text, values, bodyBytes: 0 }); return { rows: [], rowCount: 0, command: "SELECT" }; }
    const same = row.version === values[1] && row.tag === values[2];
    // A stored NULL (value undefined) is sent as NULL, like the body of an unchanged row.
    const body = same || row.value === undefined ? null : JSON.stringify(row.value);
    sent.push({ text, values, bodyBytes: body?.length ?? 0 });
    return {
      rows: [table === transcripts ? { version: row.version, updated_at: row.at, tag: row.tag, same, body } : { id: row.version, createdAt: row.at, tag: row.tag, same, body }],
      rowCount: 1, command: "SELECT",
    };
  });
  return { db: { query } as never as { query: (text: string, values?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> }, query, sent, transcripts, assessments };
}

const at = new Date("2026-12-19T03:00:00Z");
const transcript = (gpa: number) => ({ sections: [{ term: "HK1", courses: [{ code: "71ITSE30103", grade: gpa }] }], summary: { gpa } });

describe("createStudentRowCache", () => {
  it("returns the transcript as the original statement does, and asks for its text only once while it is unchanged", async () => {
    const { db, sent, transcripts } = fakeDb();
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    const cache = createStudentRowCache();
    const reads = cache.reads(db);
    const first = await reads.query(TRANSCRIPT_SQL, [USER]);
    expect(first.rows).toEqual([{ version: "v1", data: transcript(3.2), updated_at: at }]);
    expect(first.rowCount).toBe(1);
    // The caller may change what it got: the next caller still reads the stored row.
    first.rows[0].data.summary.gpa = 0;
    const second = await reads.query(TRANSCRIPT_SQL, [USER]);
    expect(second.rows).toEqual([{ version: "v1", data: transcript(3.2), updated_at: at }]);
    expect(sent.map((item) => item.values)).toEqual([[USER, null, null], [USER, "v1", "700"]]);
    expect(sent[0]!.bodyBytes).toBeGreaterThan(0);
    expect(sent[1]!.bodyBytes).toBe(0);
  });

  it("returns the newest assessment with its result, by its id and the transaction that wrote it", async () => {
    const { db, sent, assessments } = fakeDb();
    const computed = { meta: { calcVersion: "comp-calc-v27" }, groups: [{ key: "g1", level: 75 }], career: null };
    assessments.set(USER, { version: "a1", tag: "801", value: computed, at });
    const reads = createStudentRowCache().reads(db);
    expect((await reads.query(NEWEST_ASSESSMENT_SQL, [USER])).rows).toEqual([{ id: "a1", createdAt: at, computed }]);
    expect((await reads.query(NEWEST_ASSESSMENT_SQL, [USER])).rows).toEqual([{ id: "a1", createdAt: at, computed }]);
    expect(sent[1]!.values).toEqual([USER, "a1", "801"]);
    expect(sent[1]!.bodyBytes).toBe(0);
    // The AI comment was stored on the row (a new xmin): the result is sent once more, then held again.
    assessments.set(USER, { version: "a1", tag: "802", value: computed, at });
    await reads.query(NEWEST_ASSESSMENT_SQL, [USER]);
    await reads.query(NEWEST_ASSESSMENT_SQL, [USER]);
    expect(sent.map((item) => item.bodyBytes > 0)).toEqual([true, false, true, false]);
  });

  it("shows a new transcript, a new assessment and an edit in place at the very next read", async () => {
    const { db, transcripts, assessments } = fakeDb();
    const reads = createStudentRowCache().reads(db);
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    assessments.set(USER, { version: "a1", tag: "801", value: { groups: 1 }, at });
    await reads.query(TRANSCRIPT_SQL, [USER]);
    await reads.query(NEWEST_ASSESSMENT_SQL, [USER]);
    transcripts.set(USER, { version: "v2", tag: "900", value: transcript(3.6), at });
    assessments.set(USER, { version: "a2", tag: "901", value: { groups: 2 }, at });
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.6));
    expect((await reads.query(NEWEST_ASSESSMENT_SQL, [USER])).rows[0]).toMatchObject({ id: "a2", computed: { groups: 2 } });
    // The same version rewritten from outside the app: another xmin.
    transcripts.set(USER, { version: "v2", tag: "950", value: transcript(3.7), at });
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.7));
  });

  it("answers no rows for a student without the row, also after the row was deleted", async () => {
    const { db, transcripts } = fakeDb();
    const cache = createStudentRowCache();
    const reads = cache.reads(db);
    expect(await reads.query(TRANSCRIPT_SQL, [USER])).toMatchObject({ rows: [], rowCount: 0 });
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    await reads.query(TRANSCRIPT_SQL, [USER]);
    expect(cache.size()).toBe(1);
    transcripts.delete(USER);
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows).toEqual([]);
    expect(cache.size()).toBe(0);
    expect(cache.bytes()).toBe(0);
  });

  it("never gives one student another student's row", async () => {
    const { db, sent, transcripts } = fakeDb();
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    transcripts.set(OTHER, { version: "v9", tag: "701", value: transcript(2.1), at });
    const reads = createStudentRowCache().reads(db);
    await reads.query(TRANSCRIPT_SQL, [USER]);
    expect((await reads.query(TRANSCRIPT_SQL, [OTHER])).rows[0].data).toEqual(transcript(2.1));
    expect(sent[1]!.values).toEqual([OTHER, null, null]);
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.2));
  });

  it("uses the copy whose version it sent when two requests cross", async () => {
    const { db, query, transcripts } = fakeDb();
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    const reads = createStudentRowCache().reads(db);
    await reads.query(TRANSCRIPT_SQL, [USER]);
    // Request A is told "unchanged" for v1, but answers late; meanwhile request B read the new transcript v2.
    let release = () => undefined as void;
    const original = query.getMockImplementation()!;
    query.mockImplementationOnce(async (text: string, values: unknown[] = []) => {
      const result = await original(text, values);
      await new Promise<void>((resolve) => { release = resolve; });
      return result;
    });
    const late = reads.query(TRANSCRIPT_SQL, [USER]);
    await Promise.resolve();
    transcripts.set(USER, { version: "v2", tag: "900", value: transcript(3.6), at });
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.6));
    release();
    expect((await late).rows[0]).toMatchObject({ version: "v1", data: transcript(3.2) });
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.6));
  });

  it("holds at most maxBytes, the row unused the longest goes first", async () => {
    const { db, sent, transcripts } = fakeDb();
    const users = ["a", "b", "c"].map((letter) => letter.repeat(8));
    for (const user of users) transcripts.set(user, { version: `v-${user}`, tag: "1", value: { text: "x".repeat(1000) }, at });
    const cache = createStudentRowCache({ maxBytes: 2100 });
    const reads = cache.reads(db);
    await reads.query(TRANSCRIPT_SQL, [users[0]]);
    await reads.query(TRANSCRIPT_SQL, [users[1]]);
    await reads.query(TRANSCRIPT_SQL, [users[0]]);
    await reads.query(TRANSCRIPT_SQL, [users[2]]);
    expect(cache.size()).toBe(2);
    expect(cache.bytes()).toBeLessThanOrEqual(2100);
    sent.length = 0;
    await reads.query(TRANSCRIPT_SQL, [users[0]]);
    await reads.query(TRANSCRIPT_SQL, [users[1]]);
    expect(sent.map((item) => item.bodyBytes > 0)).toEqual([false, true]);
  });

  it("never takes an empty column of a changed row for an unchanged row", async () => {
    const { db, assessments } = fakeDb();
    const reads = createStudentRowCache().reads(db);
    assessments.set(USER, { version: "a1", tag: "801", value: { groups: 1 }, at });
    await reads.query(NEWEST_ASSESSMENT_SQL, [USER]);
    // A newer row whose result is NULL: its body is NULL too, but it is not the copy held.
    assessments.set(USER, { version: "a2", tag: "802", value: undefined, at });
    expect((await reads.query(NEWEST_ASSESSMENT_SQL, [USER])).rows).toEqual([{ id: "a2", createdAt: at, computed: null }]);
    expect((await reads.query(NEWEST_ASSESSMENT_SQL, [USER])).rows).toEqual([{ id: "a2", createdAt: at, computed: null }]);
  });

  it("forgets a row no one read for maxIdleMs", async () => {
    const { db, sent, transcripts } = fakeDb();
    let time = 1_000_000;
    const cache = createStudentRowCache({ maxIdleMs: 60_000, now: () => time });
    const reads = cache.reads(db);
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    transcripts.set(OTHER, { version: "v9", tag: "701", value: transcript(2.1), at });
    await reads.query(TRANSCRIPT_SQL, [USER]);
    time += 50_000;
    await reads.query(TRANSCRIPT_SQL, [OTHER]);
    time += 20_000;
    // 70 s after the first student's read, 20 s after the second's: any read drops the first one's copy.
    await reads.query(TRANSCRIPT_SQL, [OTHER]);
    expect(cache.size()).toBe(1);
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.2));
    expect(sent.map((item: Sent) => item.bodyBytes > 0)).toEqual([true, true, false, true]);
    // A read keeps a row: 50 s after its last read it is still held.
    time += 50_000;
    await reads.query(TRANSCRIPT_SQL, [USER]);
    expect(sent.at(-1)!.bodyBytes).toBe(0);
  });

  it("leaves every other statement and every other way to call query() to the database", async () => {
    const { db, query } = fakeDb();
    const cache = createStudentRowCache();
    const reads = cache.reads(db);
    expect((await reads.query(PROFILE_SQL, [USER])).rows).toEqual([{ passed: true }]);
    await reads.query("SELECT version FROM student_transcripts WHERE user_id=$1 FOR UPDATE", [USER]);
    await (reads.query as unknown as (config: unknown) => Promise<unknown>)({ text: TRANSCRIPT_SQL, values: [USER] });
    await reads.query(TRANSCRIPT_SQL, [USER, "extra"]);
    expect(query.mock.calls.map((call) => call[0])).toEqual([
      PROFILE_SQL, "SELECT version FROM student_transcripts WHERE user_id=$1 FOR UPDATE", { text: TRANSCRIPT_SQL, values: [USER] }, TRANSCRIPT_SQL,
    ]);
    expect(cache.size()).toBe(0);
    expect(cache.answer(PROFILE_SQL, [USER], async () => ({ rows: [] }))).toBeNull();
  });

  it("passes a database error on and keeps what it held", async () => {
    const { db, query, transcripts } = fakeDb();
    transcripts.set(USER, { version: "v1", tag: "700", value: transcript(3.2), at });
    const cache = createStudentRowCache();
    const reads = cache.reads(db);
    await reads.query(TRANSCRIPT_SQL, [USER]);
    query.mockRejectedValueOnce(Object.assign(new Error("terminating connection"), { code: "57P01" }));
    await expect(reads.query(TRANSCRIPT_SQL, [USER])).rejects.toMatchObject({ code: "57P01" });
    expect(cache.size()).toBe(1);
    expect((await reads.query(TRANSCRIPT_SQL, [USER])).rows[0].data).toEqual(transcript(3.2));
  });
});

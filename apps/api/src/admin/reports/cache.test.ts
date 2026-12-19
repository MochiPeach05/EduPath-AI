import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabasePool } from "../../db/pool.js";
import { createReferenceCache } from "../../db/reference-cache.js";
import { createStudentRowCache } from "../../db/student-row-cache.js";
import { NEWEST_ASSESSMENT_SQL, TRANSCRIPT_SQL } from "../../db/student-rows.js";
import { catalogStampSql, createReportRowSource, createRowCache, identityOf, runLimited, STUDENTS_SQL } from "./cache.js";
import { readReportRow, type ReportIdentity } from "./rows.js";
import { reportRow } from "./test-rows.js";

// The reads of one row are replaced in "the rows from the database" below; everything else of rows.ts is the real one.
vi.mock("./rows.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./rows.js")>();
  return { ...original, readReportRow: vi.fn(original.readReportRow) };
});

// The row cache over fake reads: a row is computed again only when its fingerprint or the catalog changes.
type Student = {
  userId: string; name: string; studentCode: string | null; cohortCode: string | null; majorCode: string | null; specialty: string | null; fingerprint: string;
  className?: string | null; advisorName?: string | null;
};
const student = (userId: string, fingerprint = "v1", over: Partial<Student> = {}): Student => ({
  userId, name: `Sinh Viên ${userId}`, studentCode: `99${userId}`, cohortCode: "k29 ", majorCode: "7480201", specialty: "CNPM", fingerprint, ...over,
});

function setup(students: Student[], options: { fail?: Set<string>; delay?: number } = {}) {
  const list = { students };
  const stamp = { value: "catalog-1" };
  let running = 0, maxRunning = 0;
  const computeRow = vi.fn(async (identity: ReportIdentity, now: Date) => {
    running++; maxRunning = Math.max(maxRunning, running);
    await new Promise((resolve) => setTimeout(resolve, options.delay ?? 1));
    running--;
    if (options.fail?.has(identity.userId)) throw new Error("boom");
    return reportRow({ ...identity, computedAt: now.toISOString() });
  });
  const cache = createRowCache({ listStudents: async () => list.students, sharedStamp: async () => stamp.value, computeRow, concurrency: 2 });
  return { cache, computeRow, list, stamp, maxRunning: () => maxRunning };
}

describe("the report row cache", () => {
  it("computes each student once, then reuses the rows while nothing changed", async () => {
    const { cache, computeRow } = setup([student("1"), student("2")]);
    const first = await cache.rows(new Date("2026-10-31T02:00:00Z"));
    expect(first.rows.map((row) => row.userId)).toEqual(["1", "2"]);
    expect(first.rows[0]).toMatchObject({ cohort: "K29", specialtyCode: "CNPM", name: "Sinh Viên 1" });
    expect(computeRow).toHaveBeenCalledTimes(2);
    const second = await cache.rows(new Date("2026-10-31T03:00:00Z"));
    expect(computeRow).toHaveBeenCalledTimes(2);
    expect(second.generatedAt).toBe("2026-10-31T02:00:00.000Z");
  });

  it("recomputes a student whose inputs changed, every student after a catalog change, and forgets removed students", async () => {
    const { cache, computeRow, list, stamp } = setup([student("1"), student("2")]);
    await cache.rows(new Date("2026-10-31T02:00:00Z"));
    list.students = [student("1", "v2")];
    const after = await cache.rows(new Date("2026-10-31T03:00:00Z"));
    expect(computeRow).toHaveBeenCalledTimes(3);
    expect(after.rows.map((row) => row.userId)).toEqual(["1"]);
    expect(cache.size()).toBe(1);
    stamp.value = "catalog-2";
    await cache.rows(new Date("2026-10-31T04:00:00Z"));
    expect(computeRow).toHaveBeenCalledTimes(4);
  });

  it("computes a few at a time and shares a row being computed between requests", async () => {
    const { cache, computeRow, maxRunning } = setup(["1", "2", "3", "4", "5"].map((id) => student(id)), { delay: 5 });
    const [a, b] = await Promise.all([cache.rows(new Date()), cache.rows(new Date())]);
    expect(a.rows).toHaveLength(5);
    expect(b.rows).toHaveLength(5);
    expect(computeRow).toHaveBeenCalledTimes(5);
    expect(maxRunning()).toBeLessThanOrEqual(4);
  });

  it("counts a student whose row failed as 'Chưa đủ dữ liệu', and tries again next time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fail = new Set(["2"]);
    const { cache, computeRow } = setup([student("1"), student("2")], { fail });
    const first = await cache.rows(new Date());
    expect(first.rows.map((row) => [row.userId, row.status])).toEqual([["1", "on_track"], ["2", "unknown"]]);
    fail.clear();
    const second = await cache.rows(new Date());
    expect(second.rows.map((row) => row.status)).toEqual(["on_track", "on_track"]);
    expect(computeRow).toHaveBeenCalledTimes(3);
  });

  it("reads identities as the profiles hold them", () => {
    expect(identityOf(student("9", "x", { name: "  ", cohortCode: null, specialty: "unknown", studentCode: " " }))).toEqual({
      userId: "9", name: "(chưa có tên)", studentCode: null, cohort: null, majorCode: "7480201", specialtyCode: null, className: null, advisorName: null,
    });
  });

  it("puts the current class and cố vấn học tập on a cached row without computing it again (2026-12-01)", async () => {
    const { cache, computeRow, list } = setup([student("1", "v1", { className: "71K29CNTT01", advisorName: " Cố Vấn Một " })]);
    expect((await cache.rows(new Date())).rows[0]).toMatchObject({ className: "71K29CNTT01", advisorName: "Cố Vấn Một" });
    list.students = [student("1", "v1", { className: "71K29CNTT01", advisorName: "Cố Vấn Hai" })];
    expect((await cache.rows(new Date())).rows[0]).toMatchObject({ className: "71K29CNTT01", advisorName: "Cố Vấn Hai" });
    list.students = [student("1", "v1", { className: null, advisorName: null })];
    expect((await cache.rows(new Date())).rows[0]).toMatchObject({ className: null, advisorName: null });
    expect(computeRow).toHaveBeenCalledTimes(1);
  });
});

// 2026-12-19, the Supabase egress warning: a minute after every server start the rows of all 88 students were computed,
// each reading the whole catalog again and its transcript and competency result two or three times: 41 MB a start.
describe("the rows from the database", () => {
  const CATALOG = "SELECT code,name FROM curriculum_courses WHERE revision_id=$1";
  const isTranscript = (sql: string) => sql.includes("FROM student_transcripts WHERE user_id=$1") && sql.includes("AS same");
  const isResult = (sql: string) => sql.includes("JOIN stu_comp_assessments a ON a.id=newest.id") && sql.includes("AS same");
  /** What each computed row read, in order. */
  let read: { userId: string; transcript: unknown; again: unknown; result: unknown; catalog: unknown }[] = [];

  /** A database with a catalog statement, and a stored transcript and competency result for every student. */
  function database(ids: string[]) {
    const state = { stamp: "catalog-1", fingerprint: "v1" };
    const sent: string[] = [];
    let bodies = 0;
    const query = vi.fn(async (text: string, values?: unknown[]) => {
      sent.push(text);
      if (text === STUDENTS_SQL) return { rows: ids.map((id) => student(id, state.fingerprint)) };
      if (text.includes("information_schema.columns")) return { rows: [{ table_name: "curricula", columns: ["id", "updated_at"] }] };
      if (text.startsWith("SELECT md5(string_agg(part")) return { rows: [{ stamp: state.stamp }] };
      if (text === CATALOG) {
        // Slow enough for rows computed together to ask for it before the first of them has it.
        await new Promise((resolve) => setTimeout(resolve, 3));
        return { rows: [{ code: "COS120", name: "Cấu trúc dữ liệu" }], rowCount: 1, command: "SELECT" };
      }
      if (text === TRANSCRIPT_SQL) { bodies += 1; return { rows: [{ version: "3", data: { student: values?.[0] }, updated_at: "2026-12-01T00:00:00Z" }], rowCount: 1, command: "SELECT" }; }
      if (text === NEWEST_ASSESSMENT_SQL) { bodies += 1; return { rows: [{ id: "a1", createdAt: "2026-12-02T00:00:00Z", computed: { overall: 70 } }], rowCount: 1, command: "SELECT" }; }
      if (isTranscript(text)) {
        const same = values?.[1] === "3" && values?.[2] === "70";
        if (!same) bodies += 1;
        return { rows: [{ version: "3", updated_at: "2026-12-01T00:00:00Z", tag: "70", same, body: same ? null : JSON.stringify({ student: values?.[0] }) }], rowCount: 1, command: "SELECT" };
      }
      if (isResult(text)) {
        const same = values?.[1] === "a1" && values?.[2] === "80";
        if (!same) bodies += 1;
        return { rows: [{ id: "a1", createdAt: "2026-12-02T00:00:00Z", tag: "80", same, body: same ? null : JSON.stringify({ overall: 70 }) }], rowCount: 1, command: "SELECT" };
      }
      return { rows: [], rowCount: 0, command: text.split(" ")[0] };
    });
    const connect = vi.fn(async () => ({ query, release: vi.fn() }));
    return {
      pool: { query, connect } as unknown as DatabasePool, state, connect,
      count: (wanted: (sql: string) => boolean) => sent.filter(wanted).length,
      /** How many times the database sent a whole transcript or result. */
      bodies: () => bodies,
    };
  }

  beforeEach(() => {
    read = [];
    // As readOverview and readReportRow do: the catalog, the transcript by two of its parts, the newest result.
    vi.mocked(readReportRow).mockReset().mockImplementation(async (db, identity, now) => {
      const catalog = (await db.query(CATALOG, ["revision-1"])).rows;
      const transcript = (await db.query(TRANSCRIPT_SQL, [identity.userId])).rows[0];
      const again = (await db.query(TRANSCRIPT_SQL, [identity.userId])).rows[0];
      const result = (await db.query(NEWEST_ASSESSMENT_SQL, [identity.userId])).rows[0];
      read.push({ userId: identity.userId, transcript, again, result, catalog });
      return reportRow({ ...identity, computedAt: now.toISOString() });
    });
  });

  it("read the catalog once for all students, and a student's transcript and result once and then only when they changed", async () => {
    const db = database(["1", "2", "3"]);
    const source = createReportRowSource(db.pool, { reference: createReferenceCache(), rows: createStudentRowCache(), concurrency: 1, stampTtlMs: 0 });
    expect((await source.rows(new Date("2026-12-19T14:00:00Z"))).rows.map((row) => row.userId)).toEqual(["1", "2", "3"]);
    expect(db.count((sql) => sql === CATALOG)).toBe(1);
    // Never the statements that always send the whole row; the transcript once a row, though two parts read it.
    expect(db.count((sql) => sql === TRANSCRIPT_SQL || sql === NEWEST_ASSESSMENT_SQL)).toBe(0);
    expect([db.count(isTranscript), db.count(isResult), db.bodies()]).toEqual([3, 3, 6]);
    expect(read[0]).toEqual({
      userId: "1", catalog: [{ code: "COS120", name: "Cấu trúc dữ liệu" }],
      transcript: { version: "3", data: { student: "1" }, updated_at: "2026-12-01T00:00:00Z" },
      again: { version: "3", data: { student: "1" }, updated_at: "2026-12-01T00:00:00Z" },
      result: { id: "a1", createdAt: "2026-12-02T00:00:00Z", computed: { overall: 70 } },
    });
    // Every row again (the students' own inputs changed): the database is asked, and sends no transcript or result twice.
    db.state.fingerprint = "v2";
    await source.rows(new Date("2026-12-19T14:01:00Z"));
    expect(readReportRow).toHaveBeenCalledTimes(6);
    expect(db.count((sql) => sql === CATALOG)).toBe(1);
    expect([db.count(isTranscript), db.count(isResult), db.bodies()]).toEqual([6, 6, 6]);
    expect(read[3]).toEqual(read[0]);
  });

  it("warm up one student at a time, so the first students of a class do not each read the catalog", async () => {
    const db = database(["1", "2", "3", "4", "5", "6"]);
    const source = createReportRowSource(db.pool, { reference: createReferenceCache(), rows: createStudentRowCache() });
    await source.warm();
    expect(readReportRow).toHaveBeenCalledTimes(6);
    expect(db.count((sql) => sql === CATALOG)).toBe(1);
    expect(read.map((row) => row.catalog)).toEqual(Array.from({ length: 6 }, () => [{ code: "COS120", name: "Cấu trúc dữ liệu" }]));
    expect([db.count(isTranscript), db.count(isResult), source.size()]).toEqual([6, 6, 6]);
    // A report asked for afterwards finds every row.
    await source.rows(new Date());
    expect(readReportRow).toHaveBeenCalledTimes(6);
  });

  it("give every row what the plain statements give (no shared rows: each row reads everything itself, as before)", async () => {
    const plain = database(["1", "2", "3"]);
    await createReportRowSource(plain.pool, { concurrency: 1 }).rows(new Date("2026-12-19T14:00:00Z"));
    expect([plain.count((sql) => sql === CATALOG), plain.count((sql) => sql === TRANSCRIPT_SQL), plain.count((sql) => sql === NEWEST_ASSESSMENT_SQL)]).toEqual([3, 6, 3]);
    expect(plain.count((sql) => isTranscript(sql) || isResult(sql))).toBe(0);
    const direct = read;
    read = [];
    const shared = database(["1", "2", "3"]);
    await createReportRowSource(shared.pool, { reference: createReferenceCache(), rows: createStudentRowCache(), concurrency: 1 }).rows(new Date("2026-12-19T14:00:00Z"));
    expect(read).toEqual(direct);
    expect(shared.bodies()).toBe(6);
    expect(plain.bodies()).toBe(9);
  });

  it("empty the shared catalog rows before the first rows and whenever the catalog's own stamp changes", async () => {
    const db = database(["1", "2"]);
    const reference = createReferenceCache();
    const invalidate = vi.spyOn(reference, "invalidate");
    const source = createReportRowSource(db.pool, { reference, rows: createStudentRowCache(), concurrency: 1, stampTtlMs: 0 });
    await source.rows(new Date("2026-12-19T14:00:00Z"));
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate.mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(readReportRow).mock.invocationCallOrder[0]!);
    await source.rows(new Date("2026-12-19T14:01:00Z"));
    expect(invalidate).toHaveBeenCalledTimes(1);
    // A change made outside the app, which the shared rows learn of later: no row is computed from the older catalog rows.
    db.state.stamp = "catalog-2";
    await source.rows(new Date("2026-12-19T14:02:00Z"));
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(readReportRow).toHaveBeenCalledTimes(4);
    expect(invalidate.mock.invocationCallOrder[1]!).toBeLessThan(vi.mocked(readReportRow).mock.invocationCallOrder[2]!);
    expect(db.count((sql) => sql === CATALOG)).toBe(2);
  });

  it("ask the write stamp and take the reader before the row's snapshot starts", async () => {
    const db = database(["1"]);
    const reference = createReferenceCache();
    const validate = vi.spyOn(reference, "validate");
    const reader = vi.spyOn(reference, "reader");
    await createReportRowSource(db.pool, { reference, concurrency: 1 }).rows(new Date("2026-12-19T14:00:00Z"));
    expect(validate.mock.invocationCallOrder[0]!).toBeLessThan(reader.mock.invocationCallOrder[0]!);
    expect(reader.mock.invocationCallOrder[0]!).toBeLessThan(db.connect.mock.invocationCallOrder[0]!);
    // Without the big-row cache the transcript is still asked once a row (the same statement twice in one snapshot).
    expect([db.count((sql) => sql === CATALOG), db.count((sql) => sql === TRANSCRIPT_SQL)]).toEqual([1, 1]);
  });
});

describe("helpers", () => {
  it("run at most `limit` tasks at once", async () => {
    let running = 0, max = 0;
    const done: number[] = [];
    await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      running++; max = Math.max(max, running);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--; done.push(item);
    });
    expect(max).toBe(3);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("stamp the catalog from the tables and columns that exist only", () => {
    const sql = catalogStampSql(new Map([
      ["curricula", new Set(["id", "created_at", "updated_at"])],
      ["ad_comp_course_links", new Set(["config_id", "skill_id", "weight"])],
      ["ad_comp_skills", new Set(["id", "updated_at", "deleted_at", "version"])],
      ["not_a_catalog_table", new Set(["updated_at"])],
    ]))!;
    expect(sql).toContain("FROM curricula x");
    expect(sql).toContain("max(GREATEST(created_at,updated_at))");
    expect(sql).toContain("sum(hashtext(x::text))");
    expect(sql).toContain("string_agg(version::text");
    expect(sql).not.toContain("not_a_catalog_table");
    expect(catalogStampSql(new Map())).toBeNull();
  });

  it("list every student account with the versions of the row's inputs", () => {
    expect(STUDENTS_SQL).toContain("COALESCE(u.role_override,u.role)='student' OR u.is_student");
    for (const input of ["student_transcripts", "stu_study_plans", "stu_comp_assessments", "stu_roadmaps", "data_consents", "career_position_id"]) expect(STUDENTS_SQL).toContain(input);
    // The class as the other admin pages match it (class list first) and its cố vấn học tập, outside the fingerprint.
    for (const part of ["ad_class_students", "ad_advisor_classes", "ad_advisors", 'AS "className"', 'AS "advisorName"']) expect(STUDENTS_SQL).toContain(part);
    expect(STUDENTS_SQL.slice(STUDENTS_SQL.indexOf("md5("), STUDENTS_SQL.indexOf("AS fingerprint"))).not.toContain("advisor");
  });
});

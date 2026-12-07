// The test database: schema e2e_test (or E2E_SCHEMA) in the LOCAL PostgreSQL, built from scratch by every run.
// 1. Every migration of apps/api/migrations (scripts/lib/disposable-schema.mjs, the same files the API applies).
// 2. The catalog copied from the local public schema inside the database (CTĐT, KHĐT, graduation standards, careers,
//    skills, course–skill links). No user, student, advisor, history, AI job, syllabus or announcement is copied; actor
//    columns become NULL and the graduation-standard source workbooks are replaced by a placeholder.
// 3. Synthetic accounts (obviously fake names, codes and mailboxes) with signed sessions for the local test server.
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyMigrations } from "../../scripts/lib/disposable-schema.mjs";
import { SCHEMA, SCHEMA_MARKER, STATE_DIR, TENANT_ID, localDatabaseUrl, pg, type AccountState } from "./environment.js";

type Client = InstanceType<typeof pg.Client>;

/** Catalog tables in foreign-key order. */
const CATALOG = [
  "course_catalog",
  "career_fields", "career_positions", "career_skills", "career_requirements",
  "competency_groups", "competency_skills", "competency_criteria", "competency_weights", "competency_seed_sources",
  "ad_comp_groups", "ad_comp_skills", "ad_comp_skill_groups", "ad_comp_courses", "ad_comp_course_aliases",
  "curricula", "curriculum_revisions", "curriculum_courses", "curriculum_relations",
  "competency_course_links", "competency_course_scopes",
  "ad_comp_course_configs", "ad_comp_course_links",
  "training_plans", "training_plan_revisions", "training_plan_items",
  "graduation_standards", "graduation_revisions", "graduation_courses",
  "assessment_configuration_drafts", "career_gap_configuration_drafts",
];
/** Tables whose current_revision points at a revision copied after them: set once the revisions exist. */
const CURRENT_REVISION = ["curricula", "training_plans", "graduation_standards"];
const PLACEHOLDER = "convert_to('EduPath E2E placeholder: source workbook not copied', 'UTF8')";

export interface Account {
  key: string;
  role: "admin" | "faculty_board" | "department_head" | "lecturer" | "advisor" | "student";
  name: string;
  email: string;
  student?: { code: string; cohort: string; year: number; className: string; specialty: string | null; fullName: string; onboarded: boolean };
}

/** Synthetic people of the run. MSSV pattern of the school (yy + 7480201 + serial), class 71K..CNTT99 that does not exist. */
export const ACCOUNTS: Account[] = [
  { key: "admin", role: "admin", name: "Quản trị viên Kiểm thử", email: "kiemthu.quantri@vlu.edu.vn" },
  { key: "bcnk", role: "faculty_board", name: "Ban chủ nhiệm khoa Kiểm thử", email: "kiemthu.bcnk@vlu.edu.vn" },
  { key: "truongbm", role: "department_head", name: "Trưởng bộ môn Kiểm thử", email: "kiemthu.truongbomon@vlu.edu.vn" },
  { key: "giangvien", role: "lecturer", name: "Giảng viên Kiểm thử", email: "kiemthu.giangvien@vlu.edu.vn" },
  { key: "cvht", role: "advisor", name: "Cố vấn học tập Kiểm thử", email: "kiemthu.covan@vlu.edu.vn" },
  ...([
    ["sv_moi", "K29", 2023, null, false, "01"],
    ["sv_k29", "K29", 2023, "CNPM", true, "02"],
    ["sv_k30", "K30", 2024, "CNDL", true, "03"],
    ["sv_k31", "K31", 2025, "TTNT", true, "04"],
    ["sv_khoa", "K29", 2023, "CNPM", true, "05"],
  ] as const).map(([key, cohort, year, specialty, onboarded, serial]) => {
    const code = `${String(year).slice(2)}748020109${serial}`;
    const className = `71${cohort}CNTT99`;
    const fullName = `Sinh viên Kiểm thử ${serial}`;
    return {
      key, role: "student" as const, name: `${code} - ${fullName} - ${className}`, email: `kiemthu.${code}@vanlanguni.vn`,
      student: { code, cohort, year, className, specialty, fullName, onboarded },
    };
  }),
];

async function columns(client: Client, schema: string, table: string): Promise<string[]> {
  const rows = (await client.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2
    ORDER BY ordinal_position`, [schema, table])).rows as { column_name: string }[];
  return rows.map((row) => row.column_name);
}

/** Columns of `table` that reference users (actors): copied as NULL. */
async function userColumns(client: Client, table: string): Promise<Set<string>> {
  const rows = (await client.query(`SELECT a.attname FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND c.conrelid = to_regclass($1) AND c.confrelid = to_regclass($2)`,
  [`${SCHEMA}.${table}`, `${SCHEMA}.users`])).rows as { attname: string }[];
  return new Set(rows.map((row) => row.attname));
}

async function copyCatalog(client: Client): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  // Tables the migrations still create (some older ones were dropped by later migrations).
  const present = new Set(((await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = $1`, [SCHEMA])).rows as
    { table_name: string }[]).map((row) => row.table_name));
  const tables = CATALOG.filter((table) => present.has(table));
  // Some migrations seed catalog rows (fields, skills): the copy replaces them.
  await client.query(`TRUNCATE ${tables.map((table) => `${SCHEMA}.${table}`).join(", ")} CASCADE`);
  for (const table of tables) {
    const target = await columns(client, SCHEMA, table);
    const source = new Set(await columns(client, "public", table));
    if (!target.length || !source.size) continue;
    const actors = await userColumns(client, table);
    const shared = target.filter((name) => source.has(name));
    const select = shared.map((name) => {
      if (actors.has(name)) return "NULL";
      if (name === "current_revision" && CURRENT_REVISION.includes(table)) return "NULL";
      if (name === "source_data" && table === "graduation_revisions") return PLACEHOLDER;
      return `"${name}"`;
    });
    await client.query(`ALTER TABLE ${SCHEMA}.${table} DISABLE TRIGGER USER`);
    const result = await client.query(`INSERT INTO ${SCHEMA}.${table} (${shared.map((name) => `"${name}"`).join(",")})
      SELECT ${select.join(",")} FROM public.${table}`);
    await client.query(`ALTER TABLE ${SCHEMA}.${table} ENABLE TRIGGER USER`);
    counts[table] = result.rowCount ?? 0;
  }
  for (const table of CURRENT_REVISION) {
    await client.query(`ALTER TABLE ${SCHEMA}.${table} DISABLE TRIGGER USER`);
    await client.query(`UPDATE ${SCHEMA}.${table} AS t SET current_revision = s.current_revision FROM public.${table} AS s WHERE s.id = t.id`);
    await client.query(`ALTER TABLE ${SCHEMA}.${table} ENABLE TRIGGER USER`);
  }
  // Code sequences (NN…, field and skill codes) continue where the catalog stands.
  const sequences = (await client.query(`SELECT s.sequencename, s.last_value FROM pg_sequences s
    WHERE s.schemaname = 'public' AND s.last_value IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_sequences t WHERE t.schemaname = $1 AND t.sequencename = s.sequencename)`, [SCHEMA])).rows as
    { sequencename: string; last_value: string }[];
  for (const sequence of sequences) await client.query(`SELECT setval($1, $2)`, [`${SCHEMA}.${sequence.sequencename}`, sequence.last_value]);
  // A leftover entry of the local catalog (code NN021, named "test") is left out, so no list or answer of the run shows it.
  for (const table of ["career_requirements", "career_positions"]) await client.query(`ALTER TABLE ${SCHEMA}.${table} DISABLE TRIGGER USER`);
  const junk = `SELECT id FROM ${SCHEMA}.career_positions WHERE code = 'NN021' AND name_vi = 'test'`;
  const requirements = (await client.query(`DELETE FROM ${SCHEMA}.career_requirements WHERE career_position_id IN (${junk})`)).rowCount ?? 0;
  const positions = (await client.query(`DELETE FROM ${SCHEMA}.career_positions WHERE id IN (${junk})`)).rowCount ?? 0;
  counts.career_requirements = (counts.career_requirements ?? 0) - requirements;
  counts.career_positions = (counts.career_positions ?? 0) - positions;
  for (const table of ["career_requirements", "career_positions"]) await client.query(`ALTER TABLE ${SCHEMA}.${table} ENABLE TRIGGER USER`);
  return counts;
}

/** A session row like express-session's (connect-pg-simple) and the signed cookie that opens it. The stored cookie is
 * `secure` as in production (sessions there start over HTTPS), so the server re-sends it only on HTTPS requests. */
function signedSession(secret: string, user: Record<string, unknown>, maxAgeMs: number) {
  const sid = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + maxAgeMs);
  const sess = { cookie: { originalMaxAge: maxAgeMs, expires: expires.toISOString(), secure: true, httpOnly: true, path: "/", sameSite: "lax" }, user };
  const signature = createHmac("sha256", secret).update(sid).digest("base64").replace(/=+$/, "");
  return { sid, sess, expires, cookieValue: `s:${sid}.${signature}` };
}

export interface BuiltDatabase {
  counts: Record<string, number>;
  migrations: number;
  accounts: Record<string, AccountState>;
}

/** Rebuilds the test schema and returns the accounts with their storage-state files (written in STATE_DIR). */
export async function buildTestDatabase(sessionSecret: string, baseUrl: string): Promise<BuiltDatabase> {
  const client: Client = new pg.Client({ connectionString: localDatabaseUrl() });
  await client.connect();
  try {
    const existing = (await client.query(`SELECT obj_description(oid, 'pg_namespace') AS note FROM pg_namespace WHERE nspname = $1`, [SCHEMA])).rows[0] as { note: string | null } | undefined;
    if (existing && existing.note !== SCHEMA_MARKER) throw new Error(`Schema ${SCHEMA} exists without the E2E marker: not touched`);
    if (existing) await client.query(`DROP SCHEMA ${SCHEMA} CASCADE`);
    await client.query(`CREATE SCHEMA ${SCHEMA}`);
    await client.query(`COMMENT ON SCHEMA ${SCHEMA} IS '${SCHEMA_MARKER}'`);
    const pool = new pg.Pool({ connectionString: localDatabaseUrl(), max: 1 });
    let migrations: string[];
    try { migrations = await applyMigrations(pool, SCHEMA); } finally { await pool.end(); }
    const counts = await copyCatalog(client);

    const accounts: Record<string, AccountState> = {};
    const maxAgeMs = 12 * 3600 * 1000;
    const host = new URL(baseUrl).hostname;
    for (const [index, account] of ACCOUNTS.entries()) {
      const userId = randomUUID();
      const objectId = `00000000-0000-4000-9000-${String(0xe2e000 + index).padStart(12, "0")}`;
      const student = account.student;
      await client.query(`INSERT INTO ${SCHEMA}.users (id, entra_tenant_id, entra_object_id, entra_subject, display_name, email, username, role,
          role_override, is_student, is_active, first_login_at, last_login_at)
        VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, true, now(), now())`,
      [userId, TENANT_ID, objectId, `e2e:${account.key}`, account.name, account.email, account.role,
        account.role === "student" ? null : account.role, account.role === "student"]);
      if (student) {
        await client.query(`INSERT INTO ${SCHEMA}.student_profiles (user_id, student_code, cohort_year, current_semester, onboarding_completed,
            full_name, cohort_code, class_name, specialty)
          VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8)
          ON CONFLICT (user_id) DO UPDATE SET student_code = EXCLUDED.student_code, cohort_year = EXCLUDED.cohort_year,
            onboarding_completed = EXCLUDED.onboarding_completed, full_name = EXCLUDED.full_name, cohort_code = EXCLUDED.cohort_code,
            class_name = EXCLUDED.class_name, specialty = EXCLUDED.specialty`,
        [userId, student.code, student.year, student.onboarded, student.fullName, student.cohort, student.className, student.specialty]);
      }
      const user = { authVersion: 0, userId, identityKey: `${TENANT_ID}:${objectId}`, tenantId: TENANT_ID, objectId, name: account.name,
        email: account.email, username: account.email, role: account.role, signedInAt: new Date().toISOString() };
      // Every account gets its session; the admin and one student a second one that the sign-out tests may end.
      let session = signedSession(sessionSecret, user, maxAgeMs);
      for (const suffix of ["", ...(["admin", "sv_k31"].includes(account.key) ? ["-logout"] : [])]) {
        const own = suffix ? signedSession(sessionSecret, user, maxAgeMs) : session;
        await client.query(`INSERT INTO ${SCHEMA}.user_sessions (sid, sess, expire) VALUES ($1, $2, $3)`, [own.sid, JSON.stringify(own.sess), own.expires]);
        writeFileSync(join(STATE_DIR, `${account.key}${suffix}.json`), JSON.stringify({
          cookies: [{ name: "edupath.sid", value: encodeURIComponent(own.cookieValue), domain: host, path: "/",
            expires: Math.floor(own.expires.getTime() / 1000), httpOnly: true, secure: false, sameSite: "Lax" }],
          origins: [],
        }, null, 1));
        if (!suffix) session = own;
      }
      const storageState = join(STATE_DIR, `${account.key}.json`);
      accounts[account.key] = {
        key: account.key, userId, role: account.role, name: account.name, email: account.email, storageState,
        cookie: `edupath.sid=${encodeURIComponent(session.cookieValue)}`,
        ...(student ? { studentCode: student.code, cohort: student.cohort, className: student.className, specialty: student.specialty } : {}),
      };
    }
    // The advisor of the test class (AD-AST-*): one class, the K29 test students.
    const advisor = accounts.cvht!;
    await client.query(`INSERT INTO ${SCHEMA}.ad_advisors (user_id, full_name, staff_code, unit) VALUES ($1, $2, 'KT0001', 'Khoa Công nghệ Thông tin')`,
      [advisor.userId, "Cố vấn học tập Kiểm thử"]);
    await client.query(`INSERT INTO ${SCHEMA}.ad_advisor_classes (class_name, advisor_user_id) VALUES ('71K29CNTT99', $1)`, [advisor.userId]);
    return { counts, migrations: migrations.length, accounts };
  } finally {
    await client.end();
  }
}

/** Read-only look into the test schema (counts and states, never shown outside the run's own logs). */
export async function withTestDatabase<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client: Client = new pg.Client({ connectionString: localDatabaseUrl(), options: `-c search_path=${SCHEMA}` });
  await client.connect();
  try { return await work(client); } finally { await client.end(); }
}

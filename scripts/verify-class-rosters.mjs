// Migration 065 (danh sách lớp, reviewer note 2026-11-14): applies every migration in a throwaway schema of the LOCAL
// database (apps/api/.env), then imports class lists with the real repositories and signs a listed student in for the
// first time. Checks: the advisor imports only their own classes (an admin any class); the list shows the students who
// never signed in as such; a first sign-in links the account to the list's row by the MSSV (one account, one row, the
// list's class); a student moved by a list belongs to the new class for the advisors' rights too; importing the same tệp
// again changes nothing and an edited tệp updates only what changed; "Xóa khỏi danh sách lớp" removes only a student who
// never signed in, of a class the account may import; the listed students are no accounts, so the pages built on accounts
// (Sinh viên, Thống kê, notifications, AI, acting) do not see them. Since 2026-12-16 the tệp has the six columns of the
// school's class list (STT, Mã sinh viên, Họ lót, Tên, Lớp học phần; Email optional, other columns such as Ngày sinh passed over):
// the page's Import danh sách sinh viên button puts each student in the class of their row, the ⋮ menu of a class imports
// into that class only. Since 2026-12-16 (migration 075) opening the page of a listed student who never signed in makes
// their account, which an import renames, their first sign-in binds by the MSSV and a removal deletes with what was done
// for them; announcements and emails never reach it. Names and codes are made up.
// Usage (after npm run build -w @edupath/api): node scripts/verify-class-rosters.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import dotenv from "dotenv";
import pg from "pg";
import ExcelJS from "exceljs";
import { PostgresRosterRepository } from "../apps/api/dist/advisors/roster-repository.js";
import { readRosterWorkbook } from "../apps/api/dist/advisors/roster.js";
import { PostgresAdvisorRepository } from "../apps/api/dist/advisors/repository.js";
import { advisedStudent } from "../apps/api/dist/advisors/access.js";
import { PostgresStudentProfileRepository } from "../apps/api/dist/admin/student-profiles.js";
import { PostgresUserRepository } from "../apps/api/dist/users/postgres-user-repository.js";
import { advisorAction, notify } from "../apps/api/dist/notifications/notify.js";
import { reachCount, searchRecipients } from "../apps/api/dist/notifications/repository.js";
import { applyMigrations } from "./lib/disposable-schema.mjs";

const env = dotenv.parse(await readFile("apps/api/.env", "utf8"));
if (!["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname)) throw new Error("Local database required");
const schema = `verify_rosters_${Date.now()}`;
// search_path is the throwaway schema ONLY, so a missing table can never fall through to public.
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 4, options: `-c search_path=${schema}` });
const admin = new pg.Client({ connectionString: env.DATABASE_URL });
const checks = [];
const check = (name, ok) => { checks.push([name, ok]); console.log(`${ok ? "PASS" : "FAIL"} ${name}`); };
let created = false;

const tenant = randomUUID();
async function account(role, displayName, email, signedIn = true) {
  const id = randomUUID();
  await pool.query(`INSERT INTO users (id, entra_tenant_id, entra_object_id, entra_subject, display_name, email, username, role, role_override, is_student,
      first_login_at, last_login_at) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $10)`,
  [id, tenant, signedIn ? randomUUID() : null, signedIn ? `subject-${id}` : null, displayName, email, role, role === "student" ? null : role, role === "student",
    signedIn ? new Date() : null]);
  return { userId: id, tenantId: tenant, objectId: randomUUID(), identityKey: `${tenant}:x`, name: displayName, email, username: email, role, signedInAt: new Date().toISOString() };
}
async function advisor(user, name, classes) {
  await pool.query("INSERT INTO ad_advisors(user_id, full_name) VALUES ($1, $2)", [user.userId, name]);
  for (const className of classes) await pool.query("INSERT INTO ad_advisor_classes(class_name, advisor_user_id) VALUES ($1, $2)", [className, user.userId]);
}
async function workbook(rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Danh sách lớp");
  sheet.addRow(["TRƯỜNG ĐẠI HỌC VĂN LANG"]);
  // The school's columns in another order, with a score column the import passes over.
  sheet.addRow(["STT", "Mã sinh viên", "Họ lót", "Tên", "Lớp học phần", "Ngày sinh", "Điểm cuối", "Email"]);
  rows.forEach((row, index) => {
    const cut = row[1].lastIndexOf(" ");
    sheet.addRow([index + 1, row[0], row[1].slice(0, cut), row[1].slice(cut + 1), row[2] ?? "", "01/01/2005", 80, row[3] ?? ""]);
  });
  return Buffer.from(await book.xlsx.writeBuffer());
}
const listQuery = { q: "", status: "all", page: 1, pageSize: 100 };

await admin.connect();
try {
  await admin.query(`CREATE SCHEMA ${schema}`);
  created = true;
  // Every migration, 065 among them; the later ones (066…) must keep the class lists working.
  const files = await applyMigrations(pool, schema);
  const sqlFiles = (await readdir("apps/api/migrations")).filter((name) => name.endsWith(".sql"));
  check(`all ${files.length} migrations apply (065 included, ${files.at(-1)} last)`,
    files.length === sqlFiles.length && files.includes("065_class_students.sql"));
  const table = await pool.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'ad_class_students'`, [schema]);
  check("ad_class_students holds only MSSV, name, class, email and who/when", table.rows[0].n === 8);
  const rls = await pool.query(`SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relname = 'ad_class_students'`, [schema]);
  check("row level security on", rls.rows[0]?.relrowsecurity === true);
  await assert.rejects(pool.query("INSERT INTO ad_class_students(student_code, full_name, class_name) VALUES ('SV-1', 'X', '71K29CNTT99')"));
  await assert.rejects(pool.query("INSERT INTO ad_class_students(student_code, full_name, class_name, email) VALUES ('2374802010001', 'X', '71k29cntt99', NULL)"));
  check("the table refuses an MSSV the sign-in never reads and a class not in its canonical form", true);

  const khoa = await account("admin", "Quản trị viên Thử", "qtv.thu@vlu.edu.vn");
  const one = await account("advisor", "Cố vấn Một", "covan.mot@vlu.edu.vn");
  const two = await account("advisor", "Cố vấn Hai", "covan.hai@vlu.edu.vn");
  const none = await account("lecturer", "Giảng viên Không Lớp", "gv.khonglop@vlu.edu.vn");
  await advisor(one, "Cố vấn Một", ["71K29CNTT99"]);
  await advisor(two, "Cố vấn Hai", ["71K29CNTT98"]);
  // A student who signed in before any list: class CNTT98 by the Microsoft display name.
  const early = await account("student", "2374802010994 - Sinh Viên Sớm - 71K29CNTT98", "som.2374802010994@vanlanguni.vn");
  const accountsBefore = (await pool.query("SELECT count(*)::int AS n FROM users WHERE role = 'student'")).rows[0].n;

  const roster = new PostgresRosterRepository(pool);
  const advisors = new PostgresAdvisorRepository(pool, new Set(["vlu.edu.vn"]));
  const file = await workbook([
    ["2374802010991", "Nguyễn Văn An", "71K29CNTT99", "an.2374802010991@vanlanguni.vn"],
    ["2374802010992", "TRẦN THỊ BÌNH", "71K29CNTT99", ""],
    ["2374802010994", "Sinh Viên Sớm", "71K29CNTT99", ""],
    ["2374802010995", "Lớp Người Khác", "71K29CNTT98", ""],
  ]);
  // The page's Import danh sách sinh viên button: no class, each student in the class of their row.
  const sheet = await readRosterWorkbook(file, null);
  check("the reader never keeps the date of birth", !JSON.stringify(sheet).includes("01/01/2005"));
  const preview = await roster.preview(one, "ds.xlsx", sheet);
  check("preview by the advisor: 2 add, 1 move of a signed-in student, 1 refused (another advisor's class)",
    preview.summary.add === 2 && preview.summary.update === 1 && preview.summary.error === 1 && preview.summary.moved === 1 && preview.summary.signedIn === 1);
  check("the refused row names the class", preview.items.find((item) => item.studentCode === "2374802010995")?.problems[0]
    === "Lớp 71K29CNTT98 không thuộc các lớp bạn phụ trách nên không import được sinh viên này.");
  check("the move names the class and its advisor", preview.items.find((item) => item.studentCode === "2374802010994")?.changes[0]
    === "Chuyển từ lớp 71K29CNTT98 (cố vấn Cố vấn Hai) sang lớp 71K29CNTT99");
  check("a preview stores nothing", (await pool.query("SELECT count(*)::int AS n FROM ad_class_students")).rows[0].n === 0);
  const applied = await roster.apply(one, "ds.xlsx", sheet);
  check("import: added 2, updated 1, skipped 1", applied.added === 2 && applied.updated === 1 && applied.skipped === 1);
  const stored = (await pool.query("SELECT student_code, full_name, class_name, email FROM ad_class_students ORDER BY student_code")).rows;
  check("stored rows: the two new students and the moved one, nothing of another class", JSON.stringify(stored) === JSON.stringify([
    { student_code: "2374802010991", full_name: "Nguyễn Văn An", class_name: "71K29CNTT99", email: "an.2374802010991@vanlanguni.vn" },
    { student_code: "2374802010992", full_name: "Trần Thị Bình", class_name: "71K29CNTT99", email: null },
    { student_code: "2374802010994", full_name: "Sinh Viên Sớm", class_name: "71K29CNTT99", email: null },
  ]));

  const ownList = await advisors.students(one, listQuery);
  check("the advisor's list: 3 students, 2 of them Chưa đăng nhập without an account", ownList.total === 3
    && ownList.items.filter((row) => !row.signedIn && row.userId === null).length === 2
    && ownList.items.find((row) => row.studentCode === "2374802010994")?.userId === early.userId);
  check("Chưa đăng nhập filter", (await advisors.students(one, { ...listQuery, status: "not_signed_in" })).total === 2);
  check("Đã đủ các bước never lists a student who never signed in", (await advisors.students(one, { ...listQuery, status: "complete" })).total === 0);
  const otherList = await advisors.students(two, listQuery);
  check("the other advisor sees neither the listed students nor the moved one", otherList.total === 0);
  const classes = await advisors.classes(one);
  check("the class counts the whole list and who signed in", classes.length === 1 && classes[0].students === 3 && classes[0].signedIn === 1);
  check("the moved student is the new advisor's for acting, not the old one's",
    (await advisedStudent(pool, one, early.userId))?.className === "71K29CNTT99" && (await advisedStudent(pool, two, early.userId)) === null);
  const everyClass = await advisors.classes(khoa);
  check("admins see the class of the list among every class", everyClass.some((row) => row.className === "71K29CNTT99" && row.students === 3));
  const advisorRow = (await advisors.list({ q: "" })).find((row) => row.userId === one.userId);
  check("the advisor list counts the whole class too", advisorRow?.students === 3);

  // An account with classes of nobody imports nothing; an admin imports any class.
  check("an account that advises no class is refused every row", (await roster.preview(none, "ds.xlsx", sheet)).summary.error === 4);
  const byKhoa = await roster.apply(khoa, "ds.xlsx", await readRosterWorkbook(await workbook([["2374802010995", "Lớp Người Khác", "71K29CNTT98", ""]]), null));
  check("an admin imports a student of any class", byKhoa.added === 1);
  check("the other advisor now sees that student", (await advisors.students(two, listQuery)).total === 1);

  // The first Microsoft sign-in of a listed student: their display name even says another class.
  const users = new PostgresUserRepository(pool);
  const signedIn = await users.upsertMicrosoftUser({ tenantId: tenant, objectId: randomUUID(), subject: `subject-${randomUUID()}`,
    name: "2374802010991 - Nguyễn Văn An - 71K29CNTT05", email: "an.2374802010991@vanlanguni.vn", username: "an.2374802010991@vanlanguni.vn",
    loginHint: null, roles: [], nonce: "n", audience: "a", issuer: "i", expiresAt: 0 }, "student");
  const after = await advisors.students(one, listQuery);
  const linked = after.items.filter((row) => row.studentCode === "2374802010991");
  check("first sign-in: one row for the MSSV, the account, in the list's class", linked.length === 1 && linked[0].userId === signedIn.userId
    && linked[0].signedIn && linked[0].className === "71K29CNTT99" && after.total === 3);
  check("first sign-in: one account with the MSSV, the list's row kept", (await pool.query(
    "SELECT (SELECT count(*)::int FROM student_profiles WHERE student_code = '2374802010991') AS profiles, (SELECT count(*)::int FROM ad_class_students WHERE student_code = '2374802010991') AS rows"))
    .rows.every((row) => row.profiles === 1 && row.rows === 1));
  check("the class counts one more signed in", (await advisors.classes(one))[0].signedIn === 2);
  check("the advisor may now open and act for the student", (await advisedStudent(pool, one, signedIn.userId))?.studentCode === "2374802010991");

  // Importing again from the ⋮ menu of the class: the same tệp changes nothing (the row of another class is refused); an
  // edited one updates only what changed, and a row without a class goes to the class being imported.
  const scoped = await readRosterWorkbook(file, "71K29CNTT99");
  check("the ⋮ import of a class refuses the row of another class", scoped.items.find((row) => row.studentCode === "2374802010995")?.problems[0]
    ?.endsWith("sinh viên thuộc lớp 71K29CNTT98, không phải lớp 71K29CNTT99 đang import.") === true);
  const again = await roster.apply(one, "ds.xlsx", scoped);
  check("the same tệp again: nothing added or updated", again.added === 0 && again.updated === 0 && again.unchanged === 3 && again.skipped === 1);
  const edited = await roster.apply(one, "ds-sua.xlsx", await readRosterWorkbook(await workbook([
    ["2374802010991", "Nguyễn Văn An", "71K29CNTT99", "an.2374802010991@vanlanguni.vn"],
    ["2374802010992", "Trần Thị Bình", "", "binh.2374802010992@vanlanguni.vn"],
    ["2374802010994", "Sinh Viên Sớm", "71K29CNTT99", ""],
  ]), "71K29CNTT99"));
  check("an edited tệp: one update (an email added), the rest kept", edited.updated === 1 && edited.unchanged === 2 && edited.added === 0);

  // Xóa khỏi danh sách lớp: a student who never signed in, of a class the account may import; never one with an account.
  const refused = async (work, code) => { try { await work(); return false; } catch (error) { return error.code === code; } };
  check("an advisor cannot remove a student of another advisor's class", await refused(() => roster.remove(one, "2374802010995"), "class_not_advised"));
  check("nobody removes a student who signed in", await refused(() => roster.remove(khoa, "2374802010991"), "listed_student_signed_in"));
  check("a student who is not in a list is not found", await refused(() => roster.remove(one, "2374802010777"), "listed_student_not_found"));
  const gone = await roster.remove(one, "2374802010992");
  check("the advisor removes a student of their class who never signed in", gone.studentCode === "2374802010992" && gone.className === "71K29CNTT99"
    && (await advisors.students(one, listQuery)).total === 2 && (await advisors.classes(one))[0].students === 2);
  check("the other advisor removes theirs", (await roster.remove(two, "2374802010995")).className === "71K29CNTT98" && (await advisors.students(two, listQuery)).total === 0);

  // The listed students are no accounts: Sinh viên, Thống kê, notifications and AI read accounts only.
  const accountsAfter = (await pool.query("SELECT count(*)::int AS n FROM users WHERE role = 'student'")).rows[0].n;
  check("no account was created for a listed student (only the one who signed in)", accountsAfter === accountsBefore + 1);
  const profiles = await new PostgresStudentProfileRepository(pool).list(khoa, { q: "", page: 1, pageSize: 50 });
  check("Sinh viên lists the accounts only", profiles.total === accountsAfter);
  check("Sinh viên shows the moved student in the list's class", profiles.items.find((row) => row.id === early.userId)?.classCode === "71K29CNTT99");

  // 074 (user 2026-12-16: "Có nó cũng là một sinh viên và mã đó có tồn tại á"): the 14-character MSSV of international
  // students (nine digits, two letters, three digits) is read by the list (any case), stored, and met by the first sign-in.
  const foreignList = await readRosterWorkbook(await workbook([["237480201is991", "Sinh Viên Quốc Tế", "71K29CNTT99", "quocte.237480201is991@vanlanguni.vn"]]), null);
  check("the list reads a 14-character MSSV in upper case", foreignList.items[0]?.studentCode === "237480201IS991" && foreignList.items[0].problems.length === 0
    && foreignList.items[0].email === "quocte.237480201is991@vanlanguni.vn");
  check("…and the advisor imports it", (await roster.apply(one, "ds-quoc-te.xlsx", foreignList)).added === 1);
  const foreign = await users.upsertMicrosoftUser({ tenantId: tenant, objectId: randomUUID(), subject: `subject-${randomUUID()}`,
    name: "237480201IS991 - Sinh Viên Quốc Tế - 71K29CNTT99", email: "quocte.237480201is991@vanlanguni.vn", username: "quocte.237480201is991@vanlanguni.vn",
    loginHint: null, roles: [], nonce: "n", audience: "a", issuer: "i", expiresAt: 0 }, "student");
  const foreignProfile = (await pool.query("SELECT student_code, cohort_code, class_name, major_code FROM student_profiles WHERE user_id = $1", [foreign.userId])).rows[0];
  check("first sign-in with a 14-character MSSV: code, cohort, class and major in the profile", JSON.stringify(foreignProfile)
    === JSON.stringify({ student_code: "237480201IS991", cohort_code: "K29", class_name: "CNTT99", major_code: "7480201" }));
  const foreignRow = (await advisors.students(one, { ...listQuery, q: "237480201IS991" })).items;
  check("…and one row in the advisor's list, the account linked to the list's row", foreignRow.length === 1 && foreignRow[0].userId === foreign.userId && foreignRow[0].signedIn);

  // 075 (user 2026-12-16: "CVHT hay Quản trị viên vẫn có quyền thao tác như các bạn sinh viên khác dù sinh viên đã đăng
  // nhập hay chưa"): Xem chi tiết of a listed student who never signed in.
  await roster.apply(khoa, "ds-075.xlsx", await readRosterWorkbook(await workbook([
    ["2374802010981", "Lê Văn Chưa", "71K29CNTT99", ""],
    ["2374802010982", "Phạm Thị Xóa", "71K29CNTT99", ""],
    ["2374802010983", "Đỗ Văn Khác", "71K29CNTT98", ""],
  ]), null));
  const before075 = (await advisors.classes(one))[0];
  const reachBefore = (await reachCount(pool, { cohorts: ["K29"], majors: [] }, ["vlu.edu.vn"])).count;
  const opened = await advisors.openListed(one, "2374802010981", "/api/admin/advisor-portal/students/2374802010981/open");
  const madeId = new URL(opened.url, "http://localhost").searchParams.get("sv");
  const made = (await pool.query(`SELECT u.entra_object_id, u.email, u.username, u.role, u.is_student, u.first_login_at, u.display_name,
      p.student_code, p.full_name, p.cohort_code, p.class_name, p.major_code, p.cohort_year
    FROM users u JOIN student_profiles p ON p.user_id = u.id WHERE u.id = $1`, [madeId])).rows[0];
  check("075: Xem chi tiết of a listed student makes their account: not signed in, no email, no sign-in name", Boolean(made) && made.entra_object_id === null
    && made.email === null && made.username === null && made.role === "student" && made.is_student === true && made.first_login_at === null
    && made.display_name === "2374802010981 - Lê Văn Chưa - 71K29CNTT99");
  check("…its profile filled from the list's row as a first sign-in fills it (MSSV, name, cohort, class, major)", JSON.stringify({
    code: made?.student_code, name: made?.full_name, cohort: made?.cohort_code, className: made?.class_name, major: made?.major_code, year: made?.cohort_year,
  }) === JSON.stringify({ code: "2374802010981", name: "Lê Văn Chưa", cohort: "K29", className: "CNTT99", major: "7480201", year: 2023 }));
  const madeLog = (await pool.query("SELECT action FROM ad_audit_log WHERE target_id = $1 ORDER BY created_at, action", [madeId])).rows.map((row) => row.action);
  check("…logged: Tạo hồ sơ cho sinh viên chưa đăng nhập, then Mở trang sinh viên", madeLog.length === 2
    && madeLog.includes("Tạo hồ sơ cho sinh viên chưa đăng nhập") && madeLog.includes("Mở trang sinh viên"));
  const madeRow = (await advisors.students(one, { ...listQuery, q: "2374802010981" })).items;
  check("…one row in the list, with the account, still Chưa đăng nhập", madeRow.length === 1 && madeRow[0].userId === madeId && madeRow[0].signedIn === false);
  check("…Chưa đăng nhập filter keeps it", (await advisors.students(one, { ...listQuery, status: "not_signed_in" })).items.some((row) => row.userId === madeId));
  const after075 = (await advisors.classes(one))[0];
  check("…the class counts the same students and the same signed in", after075.students === before075.students && after075.signedIn === before075.signedIn);
  check("…the advisor works for them in the student portal (advisedStudent)", (await advisedStudent(pool, one, madeId))?.studentCode === "2374802010981");
  check("…a second Xem chi tiết opens the same account", (await advisors.openListed(one, "2374802010981", "/x")).url === opened.url
    && (await pool.query("SELECT count(*)::int AS n FROM student_profiles WHERE student_code = '2374802010981'")).rows[0].n === 1);
  check("an advisor cannot open a listed student of another class", await refused(() => advisors.openListed(one, "2374802010983", "/x"), "student_not_advised"));
  check("nobody opens a student in no class list", await refused(() => advisors.openListed(khoa, "2374802010777", "/x"), "listed_student_not_found"));
  check("an admin opens a listed student of any class", (await advisors.openListed(khoa, "2374802010983", "/x")).url.startsWith("/dashboard?sv="));
  // What is done for them lands in their bell; no email and no announcement reach them before they sign in.
  await pool.query("INSERT INTO ad_notification_settings(setting, enabled, email_enabled) VALUES ('advisor_action', true, true) ON CONFLICT (setting) DO UPDATE SET email_enabled = true");
  await pool.query("INSERT INTO ad_notification_mail(id, sender_id) VALUES (true, $1) ON CONFLICT (id) DO UPDATE SET sender_id = EXCLUDED.sender_id", [khoa.userId]);
  const action = advisorAction("Cố vấn Một", "đã import bảng điểm", "#profile", "2026-12-16", `transcript:${one.userId}`);
  await notify(pool, madeId, action);
  await notify(pool, signedIn.userId, action);
  const mails = (await pool.query(`SELECT (SELECT count(*)::int FROM stu_notifications WHERE user_id = $1) AS bell,
    (SELECT count(*)::int FROM stu_notification_emails WHERE user_id = $1) AS made_mail, (SELECT count(*)::int FROM stu_notification_emails WHERE user_id = $2) AS signed_mail`,
  [madeId, signedIn.userId])).rows[0];
  check("…a notification of what was done waits in their bell, with no email; a student who signed in gets the email", mails.bell === 1 && mails.made_mail === 0 && mails.signed_mail === 1);
  check("…announcements do not count them, and the student picker does not find them",
    (await reachCount(pool, { cohorts: ["K29"], majors: [] }, ["vlu.edu.vn"])).count === reachBefore
    && (await searchRecipients(pool, "2374802010981", ["vlu.edu.vn"], 10)).length === 0 && (await searchRecipients(pool, "2374802010991", ["vlu.edu.vn"], 10)).length === 1);
  // An import renames the account with its row.
  await roster.apply(one, "ds-doi-ten.xlsx", await readRosterWorkbook(await workbook([["2374802010981", "Lê Văn Đổi Tên", "71K29CNTT99", ""]]), null));
  const renamed = (await pool.query("SELECT u.display_name, p.full_name FROM users u JOIN student_profiles p ON p.user_id = u.id WHERE u.id = $1", [madeId])).rows[0];
  check("…an import renames it with its row", renamed.full_name === "Lê Văn Đổi Tên" && renamed.display_name === "2374802010981 - Lê Văn Đổi Tên - 71K29CNTT99"
    && (await advisors.students(one, { ...listQuery, q: "2374802010981" })).items[0]?.name === "Lê Văn Đổi Tên");
  // Their first sign-in binds the account by the MSSV: the same account, signed in, with what was done for them.
  const first = await users.upsertMicrosoftUser({ tenantId: tenant, objectId: randomUUID(), subject: `subject-${randomUUID()}`,
    name: "2374802010981 - Lê Văn Đổi Tên - 71K29CNTT99", email: "doiten.2374802010981@vanlanguni.vn", username: "doiten.2374802010981@vanlanguni.vn",
    loginHint: null, roles: [], nonce: "n", audience: "a", issuer: "i", expiresAt: 0 }, "student");
  const bound = (await pool.query("SELECT entra_object_id IS NOT NULL AS bound, email, first_login_at IS NOT NULL AS first FROM users WHERE id = $1", [madeId])).rows[0];
  check("first sign-in binds the account made for them: the same account, now signed in, with its email", first.userId === madeId && bound.bound && bound.first
    && bound.email === "doiten.2374802010981@vanlanguni.vn");
  check("…their bell keeps what was done for them, one profile with the MSSV", (await pool.query(`SELECT (SELECT count(*)::int FROM stu_notifications WHERE user_id = $1) AS bell,
    (SELECT count(*)::int FROM student_profiles WHERE student_code = '2374802010981') AS profiles`, [madeId])).rows.every((row) => row.bell === 1 && row.profiles === 1));
  const boundRow = (await advisors.students(one, { ...listQuery, q: "2374802010981" })).items;
  check("…and the list shows them signed in", boundRow.length === 1 && boundRow[0].userId === madeId && boundRow[0].signedIn === true
    && (await advisors.classes(one))[0].signedIn === before075.signedIn + 1);
  check("…a signed-in student is no longer removed", await refused(() => roster.remove(one, "2374802010981"), "listed_student_signed_in"));
  // Removing a student whose page was opened deletes the account made for them, with what was done for them.
  const opened982 = new URL((await advisors.openListed(one, "2374802010982", "/x")).url, "http://localhost").searchParams.get("sv");
  await notify(pool, opened982, action);
  const removed982 = await roster.remove(one, "2374802010982");
  const left = (await pool.query(`SELECT (SELECT count(*)::int FROM users WHERE id = $1) AS accounts, (SELECT count(*)::int FROM stu_notifications WHERE user_id = $1) AS bell,
    (SELECT count(*)::int FROM ad_class_students WHERE student_code = '2374802010982') AS rows`, [opened982])).rows[0];
  check("removing a student whose page was opened deletes the account made for them, with what was done for them",
    removed982.account === true && left.accounts === 0 && left.bell === 0 && left.rows === 0);
} finally {
  await pool.end();
  if (created) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
}
const failed = checks.filter(([, ok]) => !ok);
console.log(failed.length ? `${failed.length} FAILED` : `ALL ${checks.length} PASS`);
process.exitCode = failed.length ? 1 : 0;

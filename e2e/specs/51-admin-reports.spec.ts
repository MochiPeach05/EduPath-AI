// Thống kê (AD-REPORT-01…12): trang Thống kê, Tiến độ, Nguy cơ, Kỹ năng thiếu, Vị trí mục tiêu, Môn đề xuất, xuất Excel, tìm và
// lọc sinh viên, Nhật ký thao tác. Số liệu là của các sinh viên tổng hợp và phụ thuộc những gì các kịch bản chạy trước đã làm
// (khi chạy chung, tệp này chạy sau các tệp 00–4x), nên kịch bản so trang với API cùng bộ lọc và kiểm tra các sự thật tương
// đối: có dòng, mọi MSSV trong trang và file Excel là tài khoản tổng hợp của lần chạy (state/run.json), không có tổng cố định.
import type { Locator, Page } from "@playwright/test";
import { readRunState } from "../support/environment.js";
import { column, readWorkbook } from "../support/excel.js";
import { account, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import { ensureRoadmap, ensureTarget } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const REPORTS = "/api/admin/reports";
const TARGET = "Lập trình viên toàn diện";
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The text without Vietnamese accents, lower case ("Kiểm thử" → "kiem thu"). */
/** A student's own name: the account's display name is "MSSV - Họ tên - Lớp". */
const personName = (name: string) => name.split(" - ")[1] ?? name;
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

// Kỹ năng thiếu, Vị trí mục tiêu and Môn đề xuất need a student with a target position and a Lộ trình AI: sinh viên K29 has
// both after 06–08; alone (isolated run), they are made here the way the student's pages make them.
test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(240_000);
  const context = await browser.newContext(signedInAs("sv_k29"));
  await ensureTarget(context.request, TARGET);
  await ensureRoadmap(context.request);
  await context.close();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function api(page: Page, path: string): Promise<any> {
  const response = await page.request.get(`${REPORTS}${path}`);
  expect(response.ok(), path).toBeTruthy();
  return response.json();
}

/** Every MSSV is one of the synthetic students of the run (state/run.json, read once the run has started). */
function expectSynthetic(codes: string[]) {
  const known = new Set(Object.values(readRunState().accounts).flatMap((item) => (item.studentCode ? [item.studentCode] : [])));
  expect(codes.length).toBeGreaterThan(0);
  for (const code of codes) expect(known.has(code), `MSSV ${code} không thuộc tài khoản tổng hợp`).toBe(true);
}

/** "Xuất Excel" in `scope`: the file the browser downloads, saved with the test's results and read with SheetJS. */
async function exportExcel(page: Page, scope: Locator, file: RegExp) {
  const downloading = page.waitForEvent("download");
  await scope.getByRole("button", { name: "Xuất Excel" }).click();
  const download = await downloading;
  const name = download.suggestedFilename();
  expect(name).toMatch(file);
  const path = test.info().outputPath(name);
  await download.saveAs(path);
  await expect(scope.getByRole("status").filter({ hasText: `Đã tải ${name}.` })).toBeVisible();
  return readWorkbook(path);
}

/** The data rows of the Tiến độ table (each has its "Xem hồ sơ" link). */
const progressRows = (page: Page) => page.getByRole("region", { name: "Danh sách sinh viên theo tiến độ" }).getByRole("row")
  .filter({ has: page.getByRole("link", { name: /^Xem hồ sơ của / }) });
/** The "Toàn khóa" row of Bảng thống kê: its first cell counts every student of the scope. */
const allStudentsCell = (page: Page) => page.getByRole("region", { name: "Bảng thống kê theo khóa" }).getByRole("row")
  .filter({ has: page.getByRole("rowheader", { name: "Toàn khóa" }) }).getByRole("cell").first();

test("AD-REPORT-01 · Xem trang dashboard quản trị", async ({ page }) => {
  const data = await api(page, "/dashboard");
  expect(data.scope.students).toBeGreaterThan(0);
  await openAdmin(page, "tong-quan");
  await expect(page.getByRole("heading", { name: "Thống kê", level: 1 })).toBeVisible();
  await expect(page.getByRole("list", { name: "Sinh viên đã có dữ liệu" })).toBeVisible();
  for (const name of ["Điểm trung bình theo học kỳ", "Xếp loại học lực", "Tiến độ học tập theo khóa", "Năng lực theo nhóm",
    "Độ phù hợp với vị trí nghề nghiệp", "Bảng thống kê"]) {
    await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
  }
  await expect(allStudentsCell(page)).toHaveText(String(data.scope.students));
  await shot(page, "AD-REPORT-01-thong-ke");
  await shot(page, "AD-REPORT-01-thong-ke-toan-trang", { fullPage: true });
  // Bảng thống kê by specialty.
  await page.getByRole("group", { name: "Nhóm theo" }).getByRole("button", { name: "Theo chuyên ngành" }).click();
  const bySpecialty = page.getByRole("region", { name: "Bảng thống kê theo chuyên ngành" });
  await expect(bySpecialty).toBeVisible();
  await expect(bySpecialty.getByRole("rowheader", { name: "Tất cả" })).toBeVisible();
});

test("AD-REPORT-02 · Thống kê sinh viên theo tiến độ", async ({ page }) => {
  const counts = (await api(page, "/progress")).counts.all as { total: number; late: number };
  await openAdmin(page, "bao-cao-tien-do");
  await expect(page.getByRole("heading", { name: "Tiến độ", level: 1 })).toBeVisible();
  const summary = page.getByRole("region", { name: `Tình trạng tiến độ của ${counts.total} sinh viên`, exact: true });
  await expect(summary).toBeVisible();
  await expect(page.getByRole("region", { name: "Số sinh viên theo khóa" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tín chỉ so với kế hoạch" })).toBeVisible();
  const rows = progressRows(page);
  await expect(rows).toHaveCount(Math.min(counts.total, 10));
  await shot(page, "AD-REPORT-02-tien-do");
  // A status block filters the list.
  const late = summary.getByRole("button", { name: /Trễ kế hoạch$/ });
  await late.click();
  await expect(late).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: `Sinh viên trễ kế hoạch ${counts.late}`, level: 2, exact: true })).toBeVisible();
  await expect(rows).toHaveCount(Math.min(counts.late, 10));
  for (const row of await rows.all()) await expect(row).toContainText("Trễ kế hoạch");
  // "Cách tính" says what each number is based on.
  const help = page.getByRole("button", { name: "Cách tính" });
  await help.click();
  await expect(help).toHaveAttribute("aria-expanded", "true");
  await shot(page, "AD-REPORT-02-tre-ke-hoach");
});

test("AD-REPORT-03 · Xuất file báo cáo Excel thống kê sinh viên theo tiến độ học tập", async ({ page }) => {
  const total = (await api(page, "/progress")).page.total as number;
  await openAdmin(page, "bao-cao-tien-do");
  const card = page.getByRole("region", { name: /^Danh sách sinh viên [\d.]+$/ });
  const book = await exportExcel(page, card, /^Bao-cao-tien-do-.+\.xlsx$/);
  expect([...book.keys()]).toEqual(expect.arrayContaining(["Dữ liệu", "Theo khóa", "Ghi chú"]));
  const rows = book.get("Dữ liệu")!;
  expect(rows[0]).toEqual(["STT", "MSSV", "Họ và tên", "Khóa", "Mã lớp", "Tên CVHT", "Ngành", "Chuyên ngành", "Tình trạng",
    "Tín chỉ đã đạt", "Tín chỉ của CTĐT", "Tín chỉ theo kế hoạch đến nay", "GPA tích lũy (hệ 4)", "Cần chú ý"]);
  const codes = column(rows, "MSSV");
  expect(codes).toHaveLength(total);
  expectSynthetic(codes);
  expect(JSON.stringify(book.get("Ghi chú"))).toContain("AD-REPORT-03");
  await shot(page, "AD-REPORT-03-xuat-excel-tien-do");
});

test("AD-REPORT-04 · Thống kê sinh viên có nguy cơ chậm tiến độ", async ({ page }) => {
  const counts = (await api(page, "/risk")).counts.all as { total: number; risk: number; warn: number };
  expect(counts.total).toBeGreaterThan(0);
  await openAdmin(page, "bao-cao-nguy-co");
  await expect(page.getByRole("heading", { name: "Nguy cơ", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Sinh viên có cảnh báo", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Lý do", exact: true })).toBeVisible();
  const list = page.getByRole("region", { name: /^Sinh viên cần theo dõi/ });
  await expect(list.getByRole("heading", { name: `Sinh viên cần theo dõi ${counts.total}`, exact: true })).toBeVisible();
  const cards = list.getByRole("article");
  await expect(cards).toHaveCount(Math.min(counts.total, 8));
  // Each card names a synthetic student, with the level and the reasons.
  const shown = await cards.allInnerTexts();
  expectSynthetic(shown.map((text) => text.match(/\d{10,}/)?.[0] ?? ""));
  for (const text of shown) expect(text).toMatch(/Nguy cơ|Cần chú ý/);
  await shot(page, "AD-REPORT-04-nguy-co");
  await list.getByRole("group", { name: "Mức" }).getByRole("button", { name: /^Nguy cơ/ }).click();
  await expect(cards).toHaveCount(Math.min(counts.risk, 8));
  for (const text of await cards.allInnerTexts()) expect(text).toContain("Nguy cơ");
  await shot(page, "AD-REPORT-04-muc-nguy-co");
});

test("AD-REPORT-05 · Xuất file báo cáo Excel thống kê sinh viên có nguy cơ chậm tiến độ", async ({ page }) => {
  const total = (await api(page, "/risk")).page.total as number;
  await openAdmin(page, "bao-cao-nguy-co");
  const list = page.getByRole("region", { name: /^Sinh viên cần theo dõi/ });
  const book = await exportExcel(page, list, /^Sinh-vien-co-nguy-co-.+\.xlsx$/);
  expect([...book.keys()]).toEqual(expect.arrayContaining(["Dữ liệu", "Theo khóa", "Ghi chú"]));
  const rows = book.get("Dữ liệu")!;
  expect(rows[0]).toEqual(["STT", "MSSV", "Họ và tên", "Khóa", "Chuyên ngành", "Mức", "Lý do", "GPA tích lũy (hệ 4)"]);
  const codes = column(rows, "MSSV");
  expect(codes).toHaveLength(total);
  expectSynthetic(codes);
  for (const level of column(rows, "Mức")) expect(["Nguy cơ", "Cần chú ý"]).toContain(level);
  expect(column(rows, "Lý do").every(Boolean)).toBeTruthy();
  expect(JSON.stringify(book.get("Ghi chú"))).toContain("AD-REPORT-05");
  await shot(page, "AD-REPORT-05-xuat-excel-nguy-co");
});

test("AD-REPORT-06 · Thống kê kỹ năng còn thiếu", async ({ page }) => {
  const data = await api(page, "/skills");
  const skills = data.skills.all.items as { name: string; total: number }[];
  expect(data.careers).toContain(TARGET);
  expect(skills.length).toBeGreaterThan(0);
  await openAdmin(page, "bao-cao-ky-nang");
  await expect(page.getByRole("heading", { name: "Kỹ năng thiếu", level: 1 })).toBeVisible();
  const ranking = page.getByRole("region", { name: "Xếp hạng kỹ năng còn thiếu" });
  const skillButton = (name: string) => ranking.getByRole("button", { name: new RegExp(`^${escape(name)} `) });
  for (const skill of skills) await expect(skillButton(skill.name)).toBeVisible();
  // The students missing one skill (the last of the ranking; the first is open by default).
  const skill = skills.at(-1)!;
  await skillButton(skill.name).click();
  await expect(skillButton(skill.name)).toHaveAttribute("aria-pressed", "true");
  const students = (await api(page, `/skills/students?skill=${encodeURIComponent(skill.name)}`)).items as { studentCode: string }[];
  expectSynthetic(students.map((item) => item.studentCode));
  const picked = page.getByRole("region", { name: skill.name, exact: true });
  await expect(picked.getByRole("heading", { name: `${students.length} sinh viên còn thiếu`, level: 3, exact: true })).toBeVisible();
  for (const item of students) await expect(picked).toContainText(item.studentCode);
  await shot(page, "AD-REPORT-06-ky-nang-thieu");
  // One target position only.
  await ranking.getByRole("combobox", { name: "Vị trí nghề nghiệp mục tiêu" }).selectOption({ label: TARGET });
  const forTarget = (await api(page, `/skills?career=${encodeURIComponent(TARGET)}`)).skills.all.items as { name: string }[];
  expect(forTarget.length).toBeGreaterThan(0);
  await expect(ranking.getByRole("button", { name: /%$/ })).toHaveCount(forTarget.length);
  await shot(page, "AD-REPORT-06-theo-vi-tri");
});

test("AD-REPORT-07 · Xuất file báo cáo Excel thống kê các kỹ năng còn thiếu", async ({ page }) => {
  const names = ((await api(page, "/skills")).skills.all.items as { name: string }[]).map((item) => item.name);
  const k29 = account("sv_k29");
  await openAdmin(page, "bao-cao-ky-nang");
  const ranking = page.getByRole("region", { name: "Xếp hạng kỹ năng còn thiếu" });
  const book = await exportExcel(page, ranking, /^Ky-nang-con-thieu-.+\.xlsx$/);
  expect([...book.keys()]).toEqual(expect.arrayContaining(["Dữ liệu", "Theo khóa", "Sinh viên", "Ghi chú"]));
  const listed = column(book.get("Dữ liệu")!, "Kỹ năng");
  for (const name of names) expect(listed).toContain(name);
  const people = book.get("Sinh viên")!;
  expect(people[0]).toEqual(["MSSV", "Họ và tên", "Khóa", "Vị trí nghề nghiệp mục tiêu", "Kỹ năng", "Tình trạng", "Điểm phù hợp"]);
  const codes = column(people, "MSSV");
  expectSynthetic(codes);
  for (const name of column(people, "Kỹ năng")) expect(names).toContain(name);
  // Sinh viên K29 aims at TARGET and misses some of its skills.
  const index = codes.indexOf(k29.studentCode!);
  expect(index).toBeGreaterThanOrEqual(0);
  expect(column(people, "Vị trí nghề nghiệp mục tiêu")[index]).toBe(TARGET);
  expect(JSON.stringify(book.get("Ghi chú"))).toContain("AD-REPORT-07");
  await shot(page, "AD-REPORT-07-xuat-excel-ky-nang");
});

test("AD-REPORT-08 · Thống kê nghề nghiệp mục tiêu", async ({ page }) => {
  const data = await api(page, "/careers");
  const careers = data.careers.all.items as { name: string; students: number }[];
  expect(careers.map((item) => item.name)).toContain(TARGET);
  await openAdmin(page, "bao-cao-nghe-nghiep");
  await expect(page.getByRole("heading", { name: "Vị trí mục tiêu", level: 1 })).toBeVisible();
  const key = page.getByRole("region", { name: "Số liệu chính" });
  await expect(key).toContainText("Đã chọn vị trí mục tiêu");
  await expect(key).toContainText(new RegExp(`Chưa chọn vị trí\\s*${data.withoutCareer}`));
  await expect(page.getByRole("region", { name: "Cơ cấu vị trí mục tiêu" })).toContainText(TARGET);
  // One card per target position, with its students, the average fit and the skills most missed.
  for (const career of careers) {
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: career.name, level: 3, exact: true }) });
    await expect(card).toContainText(new RegExp(`${career.students}\\s*sinh viên`));
  }
  await expect(page.getByRole("article").filter({ has: page.getByRole("heading", { name: TARGET, exact: true }) }))
    .toContainText("Kỹ năng thiếu nhiều nhất");
  await shot(page, "AD-REPORT-08-vi-tri-muc-tieu");
});

test("AD-REPORT-09 · Thống kê môn học được đề xuất", async ({ page }) => {
  const data = await api(page, "/courses");
  const courses = data.courses.all.items as { code: string; name: string; total: number }[];
  expect(data.withRoadmap).toBeGreaterThan(0);
  expect(courses.length).toBeGreaterThan(0);
  await openAdmin(page, "bao-cao-mon-hoc");
  await expect(page.getByRole("heading", { name: "Môn đề xuất", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Lượt đề xuất theo môn" }))
    .toContainText(new RegExp(`${data.withRoadmap}\\s*sinh viên đã có Lộ trình AI`));
  const ranking = page.getByRole("region", { name: "Bảng xếp hạng môn được đề xuất" });
  const courseButton = (code: string) => ranking.getByRole("button", { name: new RegExp(escape(code)) });
  await expect(courseButton(courses[0]!.code)).toBeVisible();
  // The students a course is suggested to (the second of the ranking when there is one).
  const course = courses[Math.min(1, courses.length - 1)]!;
  await courseButton(course.code).click();
  await expect(courseButton(course.code)).toHaveAttribute("aria-pressed", "true");
  const students = (await api(page, `/courses/students?code=${encodeURIComponent(course.code)}`)).items as { studentCode: string }[];
  expectSynthetic(students.map((item) => item.studentCode));
  const picked = page.getByRole("region", { name: course.name, exact: true });
  await expect(picked.getByRole("heading", { name: `${students.length} sinh viên được đề xuất`, level: 3, exact: true })).toBeVisible();
  for (const item of students) await expect(picked).toContainText(item.studentCode);
  await shot(page, "AD-REPORT-09-mon-de-xuat");
});

test("AD-REPORT-10 · Tìm kiếm sinh viên trong báo cáo", async ({ page }) => {
  const k30 = account("sv_k30");
  const search = page.getByRole("searchbox", { name: "Tìm sinh viên" });
  // By name typed without accents (the search ignores them), on Tiến độ.
  await openAdmin(page, "bao-cao-tien-do");
  const words = plain(personName(k30.name));
  await search.fill(words);
  await expect(page).toHaveURL(/[?&]q=/);
  const found = (await api(page, `/progress?q=${encodeURIComponent(words)}`)).page.total as number;
  expect(found).toBeGreaterThan(0);
  await expect(progressRows(page)).toHaveCount(Math.min(found, 10));
  await expect(page.getByRole("region", { name: "Danh sách sinh viên theo tiến độ" })).toContainText(k30.studentCode!);
  await shot(page, "AD-REPORT-10-tim-theo-ten");
  // By MSSV, on Nguy cơ: the first student with a warning.
  const first = (await api(page, "/risk")).page.items[0] as { studentCode: string };
  await openAdmin(page, "bao-cao-nguy-co");
  await search.fill(first.studentCode);
  const cards = page.getByRole("region", { name: /^Sinh viên cần theo dõi/ }).getByRole("article");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText(first.studentCode);
  await shot(page, "AD-REPORT-10-tim-theo-mssv");
  await search.fill("khong co sinh vien nay");
  await expect(cards).toHaveCount(0);
  await expect(page.getByText("Không có sinh viên nào có cảnh báo trong phạm vi lọc.")).toBeVisible();
});

test("AD-REPORT-11 · Lọc dữ liệu", async ({ page }) => {
  const k30 = account("sv_k30");
  await openAdmin(page, "bao-cao-tien-do");
  const filters = page.getByRole("search", { name: "Lọc dữ liệu thống kê" });
  const rows = progressRows(page);
  // Khóa: only the students of K30.
  await filters.getByRole("combobox", { name: "Khóa", exact: true }).selectOption("K30");
  await expect(page).toHaveURL(/[?&]cohort=K30/);
  const cohort = await api(page, "/progress?cohort=K30");
  await expect(page.getByRole("heading", { name: `Tình trạng tiến độ của ${cohort.counts.all.total} sinh viên`, exact: true })).toBeVisible();
  await expect(rows).toHaveCount(Math.min(cohort.page.total, 10));
  for (const row of await rows.all()) await expect(row.getByRole("cell").nth(1)).toHaveText("K30");
  // Ngành and Chuyên ngành of sinh viên K30.
  const student = (cohort.page.items as { studentCode: string; majorName: string; specialtyName: string | null }[])
    .find((item) => item.studentCode === k30.studentCode)!;
  await filters.getByRole("combobox", { name: "Ngành", exact: true }).selectOption({ label: student.majorName });
  await expect(page).toHaveURL(/[?&]major=\d{7}/);
  if (student.specialtyName) {
    await filters.getByRole("combobox", { name: "Chuyên ngành", exact: true }).selectOption({ label: student.specialtyName });
    await expect(page).toHaveURL(/[?&]specialty=/);
  }
  const narrowed = await api(page, `/progress${new URL(page.url()).search}`);
  await expect(page.getByRole("heading", { name: `Tình trạng tiến độ của ${narrowed.counts.all.total} sinh viên`, exact: true })).toBeVisible();
  await expect(rows).toHaveCount(Math.min(narrowed.page.total, 10));
  await expect(page.getByRole("region", { name: "Danh sách sinh viên theo tiến độ" })).toContainText(k30.studentCode!);
  await shot(page, "AD-REPORT-11-loc-khoa-nganh-chuyen-nganh");
  // The filters live in the address bar, so Thống kê opened with them covers the same students.
  const query = new URL(page.url()).search;
  await page.goto(`/quantri/tong-quan${query}`);
  await expect(filters.getByRole("combobox", { name: "Khóa", exact: true })).toHaveValue("K30");
  const dashboard = await api(page, `/dashboard${query}`);
  await expect(allStudentsCell(page)).toHaveText(String(dashboard.scope.students));
  await shot(page, "AD-REPORT-11-thong-ke-da-loc");
  // A filter the page does not offer is refused.
  expect((await page.request.get(`${REPORTS}/progress?cohort=khong-hop-le`)).status()).toBe(400);
});

test("AD-REPORT-12 · Theo dõi lịch sử thao tác", async ({ page }) => {
  type AuditPage = { items: { action: string; summary: string; actorName: string }[]; total: number };
  const log = async (query = "") => (await (await page.request.get(`/api/admin/audit-log?pageSize=10${query}`)).json()) as AuditPage;
  // The Excel exports of AD-REPORT-03, 05 and 07 are logged under the admin's name.
  const exports = await log("&kind=report");
  for (const what of ["Sinh viên theo tiến độ", "Sinh viên có nguy cơ chậm tiến độ", "Kỹ năng còn thiếu"]) {
    expect(exports.items.some((item) => item.action === "Xuất Excel" && item.summary.startsWith(what)
      && item.actorName === account("admin").name), what).toBeTruthy();
  }
  // The timeline shows 10 actions a page: alone, the run exports the progress report per cohort until there is a second page.
  for (let round = 0; round < 12 && (await log()).total <= 10; round += 1) {
    expect((await page.request.get(`${REPORTS}/progress.xlsx?cohort=${["K29", "K30", "K31"][round % 3]}`)).ok()).toBeTruthy();
  }
  const all = await log();
  expect(all.total).toBeGreaterThan(10);

  await openAdmin(page, "nhat-ky");
  await expect(page.getByRole("heading", { name: "Nhật ký", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Thao tác 7 ngày qua" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Người thực hiện" })).toContainText(account("admin").name);
  const timeline = page.getByRole("region", { name: /^Dòng thời gian/ });
  const pager = timeline.getByRole("status");
  await expect(timeline.getByRole("heading", { name: `Dòng thời gian ${all.total}`, exact: true })).toBeVisible();
  await expect(pager).toHaveText(`Hiển thị 1–10 trong ${all.total} thao tác`);
  await expect(timeline).toContainText(all.items[0]!.summary);
  await shot(page, "AD-REPORT-12-nhat-ky");
  // Cũ hơn / Mới hơn.
  await expect(timeline.getByRole("button", { name: "Mới hơn" })).toBeDisabled();
  await timeline.getByRole("button", { name: "Cũ hơn" }).click();
  await expect(pager).toHaveText(new RegExp(`^Hiển thị 11–\\d+ trong ${all.total} thao tác$`));
  await timeline.getByRole("button", { name: "Mới hơn" }).click();
  await expect(pager).toHaveText(`Hiển thị 1–10 trong ${all.total} thao tác`);
  // Search, accents ignored.
  await timeline.getByRole("searchbox", { name: "Tìm trong nhật ký" }).fill("nguy co cham tien do");
  const found = await log(`&q=${encodeURIComponent("nguy co cham tien do")}`);
  expect(found.total).toBeGreaterThan(0);
  await expect(timeline.getByRole("heading", { name: `Dòng thời gian ${found.total}`, exact: true })).toBeVisible();
  await expect(timeline).toContainText("Sinh viên có nguy cơ chậm tiến độ");
  await shot(page, "AD-REPORT-12-tim-trong-nhat-ky");
  await timeline.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(timeline.getByRole("heading", { name: `Dòng thời gian ${all.total}`, exact: true })).toBeVisible();
  // By kind: Xuất báo cáo.
  const kinds = page.getByRole("region", { name: "Theo loại thao tác" });
  await kinds.getByRole("button", { name: /^Xuất báo cáo/ }).click();
  await expect(kinds.getByRole("button", { name: /^Xuất báo cáo/ })).toHaveAttribute("aria-pressed", "true");
  await expect(timeline).toContainText("Đang lọc: Xuất báo cáo");
  const reports = await log("&kind=report");
  await expect(timeline.getByRole("heading", { name: `Dòng thời gian ${reports.total}`, exact: true })).toBeVisible();
});

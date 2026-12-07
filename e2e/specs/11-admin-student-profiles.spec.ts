// Hồ sơ sinh viên (AD-PROF-01…04): danh sách, chi tiết (thông tin học tập, vị trí nghề nghiệp mục tiêu, bảng điểm), tìm kiếm
// và lọc. Quản trị viên thấy mọi sinh viên; cố vấn học tập chỉ thấy (chỉ xem) sinh viên các lớp mình phụ trách.
import type { APIRequestContext, Page } from "@playwright/test";
import { bodyRows, personName } from "../support/admin-people.js";
import { account, apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";

test.use(signedInAs("admin"));

type StudentRow = { id: string; name: string; studentCode: string; cohortCode: string; className: string; cohortYear: number; profileStatus: string };

/** GET /api/admin/students với cùng bộ lọc mà trang gửi (tối đa 50 dòng). */
async function listStudents(request: APIRequestContext, query: Record<string, string> = {}) {
  const response = await request.get(`/api/admin/students?${new URLSearchParams({ pageSize: "50", ...query })}`);
  expect(response.status()).toBe(200);
  return response.json() as Promise<{ items: StudentRow[]; total: number }>;
}

const studentTable = (page: Page) => page.getByRole("region", { name: "Bảng hồ sơ sinh viên, cuộn ngang trên màn hình nhỏ" });
const studentRows = (page: Page) => bodyRows(studentTable(page));
/** Every row's cell `column` (0 = STT) shows `text`. */
async function everyRow(page: Page, column: number, text: string) {
  const rows = studentRows(page);
  for (let index = 0; index < await rows.count(); index += 1) await expect(rows.nth(index).getByRole("cell").nth(column)).toHaveText(text);
}

test("AD-PROF-01 · Xem danh sách sinh viên", async ({ page, browser }) => {
  await openAdmin(page, "sinh-vien");
  await expect(page.getByRole("heading", { name: "Sinh viên", level: 1 })).toBeVisible();
  const all = await listStudents(page.request);
  await expect(page.getByRole("heading", { name: `Danh sách sinh viên ${all.total}`, level: 2 })).toBeVisible();
  await expect(studentRows(page)).toHaveCount(Math.min(all.total, 10));
  await expect(studentTable(page).getByRole("row").first())
    .toHaveText(/STT\s*Sinh viên\s*Mã sinh viên\s*Khóa học\s*Lớp học\s*Năm nhập học\s*Hồ sơ\s*Tài khoản\s*Thao tác/);
  for (const key of ["sv_k29", "sv_k30", "sv_k31"] as const) expect(all.items.map((item) => item.studentCode)).toContain(account(key).studentCode);
  await shot(page, "AD-PROF-01-danh-sach-sinh-vien");
  // Cố vấn học tập: cùng trang, chỉ sinh viên lớp 71K29CNTT99 mình phụ trách.
  const context = await browser.newContext(signedInAs("cvht"));
  const advisorPage = await context.newPage();
  await openAdmin(advisorPage, "sinh-vien");
  const own = await listStudents(advisorPage.request);
  expect(own.total).toBeGreaterThanOrEqual(3);
  expect(own.items.every((item) => item.className === "71K29CNTT99")).toBeTruthy();
  await expect(advisorPage.getByRole("heading", { name: `Danh sách sinh viên ${own.total}`, level: 2 })).toBeVisible();
  await expect(studentTable(advisorPage)).not.toContainText(account("sv_k30").studentCode!);
  await shot(advisorPage, "AD-PROF-01-danh-sach-cua-co-van");
  await context.close();
});

test("AD-PROF-02 · Xem chi tiết hồ sơ sinh viên", async ({ page, playwright }) => {
  const k29 = account("sv_k29");
  await openAdmin(page, "sinh-vien");
  await page.getByRole("textbox", { name: "Nhập từ khóa tìm kiếm" }).fill(k29.studentCode!);
  await expect(studentRows(page)).toHaveCount(1);
  await studentRows(page).first().getByRole("button", { name: "Xem chi tiết" }).click();
  const dialog = page.getByRole("dialog", { name: "Chi tiết hồ sơ sinh viên" });
  await expect(dialog.getByRole("heading", { name: personName("sv_k29"), level: 3 })).toBeVisible();
  for (const name of ["Thông tin cá nhân và học tập", "Vị trí nghề nghiệp mục tiêu", "Thông tin cập nhật"]) {
    await expect(dialog.getByRole("heading", { name, level: 3 })).toBeVisible();
  }
  for (const text of [k29.studentCode!, k29.email, "71K29CNTT99", "K29", "Công nghệ phần mềm"]) await expect(dialog).toContainText(text);
  await shot(page, "AD-PROF-02-chi-tiet-ho-so");
  // Bảng điểm của sinh viên theo học kỳ.
  const transcript = dialog.getByRole("region", { name: "Bảng điểm", exact: true });
  await expect(transcript).toContainText(/\d+ học phần/);
  await transcript.getByRole("button", { name: "Mở tất cả" }).click();
  await expect(transcript.getByRole("table").first()).toBeVisible();
  await expect(transcript.getByRole("table").first()).toContainText(/Mã môn học\s*Tên môn học\s*Tín chỉ/);
  await transcript.getByRole("table").first().scrollIntoViewIfNeeded();
  await shot(page, "AD-PROF-02-bang-diem");
  const detail = await page.request.get(`/api/admin/students/${k29.userId}`);
  expect(detail.status()).toBe(200);
  expect(JSON.stringify(await detail.json())).toContain(k29.studentCode!);
  expect((await page.request.get(`/api/admin/students/${k29.userId}/transcript`)).status()).toBe(200);
  // Cố vấn học tập xem được hồ sơ sinh viên lớp mình, không xem được sinh viên lớp khác.
  const advisor = await apiAs(playwright, "cvht");
  expect((await advisor.get(`/api/admin/students/${k29.userId}`)).status()).toBe(200);
  expect([403, 404]).toContain((await advisor.get(`/api/admin/students/${account("sv_k30").userId}`)).status());
  await advisor.dispose();
});

test("AD-PROF-03 · Tìm kiếm hồ sơ sinh viên", async ({ page }) => {
  await openAdmin(page, "sinh-vien");
  const search = page.getByRole("textbox", { name: "Nhập từ khóa tìm kiếm" });
  // Theo MSSV.
  await search.fill(account("sv_k30").studentCode!);
  await expect(studentRows(page)).toHaveCount(1);
  await expect(studentRows(page).first()).toContainText(personName("sv_k30"));
  await shot(page, "AD-PROF-03-tim-theo-mssv");
  // Theo lớp và theo họ tên.
  await search.fill("71K31CNTT99");
  const byClass = await listStudents(page.request, { q: "71K31CNTT99" });
  expect(byClass.total).toBeGreaterThanOrEqual(1);
  await expect(studentRows(page)).toHaveCount(Math.min(byClass.total, 10));
  await everyRow(page, 4, "71K31CNTT99");
  await search.fill(personName("sv_k29"));
  await expect(studentRows(page)).toHaveCount(1);
  await expect(studentRows(page).first()).toContainText(account("sv_k29").studentCode!);
  // Không khớp.
  await search.fill("khong-co-sinh-vien-nay");
  await expect(studentRows(page)).toHaveCount(0);
  expect((await listStudents(page.request, { q: "khong-co-sinh-vien-nay" })).total).toBe(0);
});

test("AD-PROF-04 · Lọc hồ sơ sinh viên", async ({ page }) => {
  await openAdmin(page, "sinh-vien");
  // Theo khóa.
  await page.getByRole("combobox", { name: "Khóa" }).selectOption({ label: "K31" });
  const k31 = await listStudents(page.request, { cohortCode: "K31" });
  expect(k31.total).toBeGreaterThanOrEqual(1);
  await expect(studentRows(page)).toHaveCount(Math.min(k31.total, 10));
  await everyRow(page, 3, "K31");
  await shot(page, "AD-PROF-04-loc-theo-khoa");
  // Năm nhập học + trạng thái hồ sơ.
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await page.getByRole("combobox", { name: "Năm nhập học" }).selectOption({ label: "2023" });
  await page.getByRole("combobox", { name: "Trạng thái hồ sơ" }).selectOption({ label: "Đã hoàn tất" });
  const done2023 = await listStudents(page.request, { cohortYear: "2023", profileStatus: "complete" });
  expect(done2023.items.map((item) => item.studentCode)).toContain(account("sv_k29").studentCode);
  await expect(studentRows(page)).toHaveCount(Math.min(done2023.total, 10));
  await everyRow(page, 5, "2023");
  await everyRow(page, 6, "Đã hoàn tất");
  await shot(page, "AD-PROF-04-loc-nam-va-trang-thai");
  // Trạng thái tài khoản.
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await page.getByRole("combobox", { name: "Trạng thái tài khoản" }).selectOption({ label: "Đang hoạt động" });
  const active = await listStudents(page.request, { active: "true" });
  await expect(studentRows(page)).toHaveCount(Math.min(active.total, 10));
  await everyRow(page, 7, "Đang hoạt động");
});

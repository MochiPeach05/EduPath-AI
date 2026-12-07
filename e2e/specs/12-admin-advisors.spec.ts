// Cố vấn học tập (AD-ADV-01…07): danh sách, chi tiết, thêm, sửa, xóa và import danh sách từ tệp Excel (xem trước rồi xác
// nhận). Chỉ thêm/sửa/xóa cố vấn tổng hợp do kịch bản tạo (kiemthu.covan.*@vlu.edu.vn, các lớp 71K30CNTT99 và 71K31CNTT99
// chưa có cố vấn); cố vấn kiemthu.covan@vlu.edu.vn và lớp 71K29CNTT99 của họ chỉ được xem. Cuối tệp xóa hết cố vấn đã tạo.
import type { APIRequestContext, Page } from "@playwright/test";
import { bodyRows, workbookFromTemplate } from "../support/admin-people.js";
import { account, apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import { WRITE_HEADERS } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

type Advisor = { userId: string; name: string; email: string; staffCode: string | null; unit: string | null; classes: string[]; students: number; account: string };
const MANUAL = { name: "Cố vấn Kiểm thử Thêm tay", email: "kiemthu.covan.thu@vlu.edu.vn", staffCode: "KT0002", unit: "Bộ môn Kiểm thử" };
const IMPORTED = [
  { stt: 1, staffCode: "KT0101", name: "Cố vấn Kiểm thử Nhập 01", email: "kiemthu.covan.nhap01@vlu.edu.vn", classes: "71K30CNTT99" },
  { stt: 2, staffCode: "KT0102", name: "Cố vấn Kiểm thử Nhập 02", email: "kiemthu.covan.nhap02@vlu.edu.vn", classes: "71K31CNTT99" },
];
// Dòng lỗi: email không phải email của trường (tên miền dành riêng cho ví dụ, không ai nhận thư).
const INVALID = { stt: 3, staffCode: "KT0103", name: "Cố vấn Kiểm thử Nhập 03", email: "kiemthu.covan.nhap03@example.com", classes: "71K31CNTT98" };
const IMPORT_FILE = "danh-sach-co-van-kiem-thu.xlsx";

async function listAdvisors(request: APIRequestContext) {
  const response = await request.get("/api/admin/advisors");
  expect(response.status()).toBe(200);
  return ((await response.json()).items as Advisor[]);
}
const findAdvisor = async (request: APIRequestContext, email: string) => (await listAdvisors(request)).find((item) => item.email === email);
async function removeAdvisor(request: APIRequestContext, email: string) {
  const found = await findAdvisor(request, email);
  if (!found) return;
  const response = await request.delete(`/api/admin/advisors/${found.userId}`, { headers: WRITE_HEADERS });
  expect(response.status()).toBe(200);
}
const rowOf = (page: Page, email: string) => page.getByRole("main").getByRole("row").filter({ hasText: email });
async function openRowMenu(page: Page, name: string, item: string) {
  await page.getByRole("button", { name: `Thao tác với cố vấn học tập ${name}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}
/** Builds the import workbook from the page's own sample file (Tải file mẫu), synthetic rows only. */
const importWorkbook = (request: APIRequestContext) => workbookFromTemplate(request, "/api/admin/advisors/import/template", IMPORT_FILE,
  [...IMPORTED, INVALID].map((row) => [row.stt, row.staffCode, row.name, row.email, row.classes, ""]));

test.afterAll(async ({ playwright }) => {
  const admin = await apiAs(playwright, "admin");
  for (const email of [MANUAL.email, ...IMPORTED.map((row) => row.email)]) await removeAdvisor(admin, email);
  await admin.dispose();
});

test("AD-ADV-06 · Xem danh sách cố vấn học tập", async ({ page, playwright }) => {
  await openAdmin(page, "co-van-hoc-tap");
  await expect(page.getByRole("heading", { name: "Danh sách cố vấn học tập", level: 1 })).toBeVisible();
  const advisors = await listAdvisors(page.request);
  await expect(page.getByRole("heading", { name: `Cố vấn học tập ${advisors.length}`, level: 2 })).toBeVisible();
  await expect(bodyRows(page.getByRole("main").getByRole("table"))).toHaveCount(Math.min(advisors.length, 10));
  const row = rowOf(page, account("cvht").email);
  for (const text of ["Cố vấn học tập Kiểm thử", "KT0001", "Khoa Công nghệ Thông tin", "71K29CNTT99", "Đang hoạt động"]) await expect(row).toContainText(text);
  await shot(page, "AD-ADV-06-danh-sach-co-van");
  // Tìm theo mã giảng viên.
  await page.getByRole("searchbox", { name: "Tìm cố vấn học tập" }).fill("KT0001");
  await expect(bodyRows(page.getByRole("main").getByRole("table"))).toHaveCount(1);
  // Cố vấn học tập cũng xem được danh sách nhưng không sửa được.
  const advisor = await apiAs(playwright, "cvht");
  const seen = await advisor.get("/api/admin/advisors");
  expect(seen.status()).toBe(200);
  expect(JSON.stringify(await seen.json())).toContain(account("cvht").email);
  const write = await advisor.post("/api/admin/advisors", { data: {} });
  expect(write.status()).toBe(403);
  expect((await write.json()).error).toBe("read_only_role");
  await advisor.dispose();
});

test("AD-ADV-07 · Xem chi tiết cố vấn học tập", async ({ page, playwright }) => {
  await openAdmin(page, "co-van-hoc-tap");
  await openRowMenu(page, "Cố vấn học tập Kiểm thử", "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: "Chi tiết cố vấn học tập" });
  for (const text of ["Cố vấn học tập Kiểm thử", account("cvht").email, "KT0001", "Khoa Công nghệ Thông tin", "Đang hoạt động"]) {
    await expect(dialog).toContainText(text);
  }
  const own = (await findAdvisor(page.request, account("cvht").email))!;
  await expect(dialog.getByRole("heading", { name: `Lớp phụ trách (${own.classes.length})`, level: 3 })).toBeVisible();
  await expect(dialog.getByRole("row").filter({ hasText: "71K29CNTT99" })).toContainText("K29");
  await shot(page, "AD-ADV-07-chi-tiet-co-van");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Bấm vào tên cũng mở chi tiết; cố vấn xem được chi tiết của mình qua API.
  await page.getByRole("main").getByRole("button", { name: "Cố vấn học tập Kiểm thử", exact: true }).click();
  await expect(dialog).toBeVisible();
  const advisor = await apiAs(playwright, "cvht");
  expect((await advisor.get(`/api/admin/advisors/${own.userId}`)).status()).toBe(200);
  await advisor.dispose();
});

test("AD-ADV-02 · Thêm cố vấn học tập thủ công", async ({ page }) => {
  await openAdmin(page, "co-van-hoc-tap");
  const before = (await listAdvisors(page.request)).length;
  await page.getByRole("button", { name: "Thêm cố vấn" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm cố vấn học tập" });
  await dialog.getByRole("textbox", { name: "Họ và tên" }).fill(MANUAL.name);
  await dialog.getByRole("textbox", { name: /^Email/ }).fill(MANUAL.email);
  await dialog.getByRole("textbox", { name: "Mã giảng viên" }).fill(MANUAL.staffCode);
  await dialog.getByRole("textbox", { name: "Đơn vị" }).fill(MANUAL.unit);
  const classes = dialog.getByRole("textbox", { name: /^Lớp phụ trách/ });
  // Lớp đã có cố vấn khác phụ trách: bị từ chối, không đổi gì.
  await classes.fill("71K29CNTT99");
  await dialog.getByRole("button", { name: "Thêm cố vấn" }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "đang do cố vấn học tập khác phụ trách" })).toBeVisible();
  expect((await listAdvisors(page.request)).length).toBe(before);
  await classes.fill("71K30CNTT99");
  await shot(page, "AD-ADV-02-them-co-van");
  await dialog.getByRole("button", { name: "Thêm cố vấn" }).click();
  await expect(dialog).toBeHidden();
  const row = rowOf(page, MANUAL.email);
  for (const text of [MANUAL.name, MANUAL.staffCode, MANUAL.unit, "71K30CNTT99"]) await expect(row).toContainText(text);
  await shot(page, "AD-ADV-02-da-them");
  expect((await listAdvisors(page.request)).length).toBe(before + 1);
  expect(await findAdvisor(page.request, MANUAL.email)).toMatchObject({ name: MANUAL.name, staffCode: MANUAL.staffCode, classes: ["71K30CNTT99"] });
  // Cố vấn 71K29CNTT99 vẫn giữ lớp của mình.
  expect((await findAdvisor(page.request, account("cvht").email))!.classes).toContain("71K29CNTT99");
});

test("AD-ADV-04 · Chỉnh sửa thông tin của cố vấn học tập", async ({ page }) => {
  await openAdmin(page, "co-van-hoc-tap");
  await openRowMenu(page, MANUAL.name, "Chỉnh sửa cố vấn");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa cố vấn học tập" });
  // Email là khóa của cố vấn: không sửa được.
  await expect(dialog.getByRole("textbox", { name: /^Email/ })).toHaveValue(MANUAL.email);
  await expect(dialog.getByRole("textbox", { name: /^Email/ })).not.toBeEditable();
  await dialog.getByRole("textbox", { name: "Đơn vị" }).fill("Bộ môn Kiểm thử phần mềm");
  await dialog.getByRole("textbox", { name: /^Lớp phụ trách/ }).fill("71K30CNTT99, 71K31CNTT99");
  await shot(page, "AD-ADV-04-sua-co-van");
  await dialog.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(dialog).toBeHidden();
  const row = rowOf(page, MANUAL.email);
  await expect(row).toContainText("Bộ môn Kiểm thử phần mềm");
  await expect(row).toContainText("71K31CNTT99");
  expect(await findAdvisor(page.request, MANUAL.email)).toMatchObject({ unit: "Bộ môn Kiểm thử phần mềm", classes: ["71K30CNTT99", "71K31CNTT99"] });
});

test("AD-ADV-05 · Xóa cố vấn học tập", async ({ page }) => {
  await openAdmin(page, "co-van-hoc-tap");
  const before = (await listAdvisors(page.request)).length;
  await openRowMenu(page, MANUAL.name, "Xóa cố vấn");
  const dialog = page.getByRole("dialog", { name: "Xóa cố vấn học tập" });
  await expect(dialog).toContainText(MANUAL.name);
  await shot(page, "AD-ADV-05-xac-nhan-xoa");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(rowOf(page, MANUAL.email)).toHaveCount(0);
  expect((await listAdvisors(page.request)).length).toBe(before - 1);
  expect(await findAdvisor(page.request, MANUAL.email)).toBeUndefined();
});

test("AD-ADV-03 · Xem và xác nhận danh sách cố vấn học tập trước khi import", async ({ page }) => {
  const file = await importWorkbook(page.request);
  await openAdmin(page, "co-van-hoc-tap");
  const before = (await listAdvisors(page.request)).length;
  await page.getByRole("button", { name: "Import danh sách" }).click();
  const dialog = page.getByRole("dialog", { name: "Import danh sách cố vấn học tập" });
  await expect(dialog.getByRole("link", { name: "Tải file mẫu" })).toHaveAttribute("href", "/api/admin/advisors/import/template");
  await dialog.locator('input[type="file"]').setInputFiles(file);
  // Xem trước từng dòng: 2 cố vấn thêm mới, 1 dòng lỗi được bỏ qua.
  const preview = dialog.getByRole("region", { name: "Xem trước danh sách cố vấn học tập" });
  await expect(preview).toContainText(/Đọc 3 dòng · 2 thêm mới · 1 lỗi/);
  for (const row of IMPORTED) {
    const line = preview.getByRole("row").filter({ hasText: row.email });
    await expect(line).toContainText("Thêm mới");
    await expect(line).toContainText(row.classes);
  }
  await expect(preview.getByRole("row").filter({ hasText: INVALID.email })).toContainText("Email không phải email của trường");
  await expect(dialog.getByRole("button", { name: "Xác nhận import 2 cố vấn" })).toBeEnabled();
  await shot(page, "AD-ADV-03-xem-truoc");
  // Hủy ở bước xem trước: không lưu gì.
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toBeHidden();
  expect((await listAdvisors(page.request)).length).toBe(before);
  for (const row of IMPORTED) expect(await findAdvisor(page.request, row.email)).toBeUndefined();
});

test("AD-ADV-01 · Import danh sách cố vấn học tập", async ({ page }) => {
  const file = await importWorkbook(page.request);
  await openAdmin(page, "co-van-hoc-tap");
  const before = (await listAdvisors(page.request)).length;
  await page.getByRole("button", { name: "Import danh sách" }).click();
  const dialog = page.getByRole("dialog", { name: "Import danh sách cố vấn học tập" });
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.getByRole("region", { name: "Xem trước danh sách cố vấn học tập" })).toContainText(/2 thêm mới/);
  await dialog.getByRole("button", { name: "Xác nhận import 2 cố vấn" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Đã import danh sách cố vấn học tập" }))
    .toHaveText("Đã import danh sách cố vấn học tập: 2 thêm mới; bỏ qua 1 cố vấn có lỗi.");
  expect((await listAdvisors(page.request)).length).toBe(before + 2);
  for (const row of IMPORTED) {
    await expect(rowOf(page, row.email)).toContainText(row.classes);
    expect(await findAdvisor(page.request, row.email)).toMatchObject({ name: row.name, staffCode: row.staffCode, classes: [row.classes] });
  }
  expect(await findAdvisor(page.request, INVALID.email)).toBeUndefined();
  await shot(page, "AD-ADV-01-da-import");
  // Import lại cùng tệp: các dòng đã có giữ nguyên ("Không đổi"), không còn gì để import.
  await page.getByRole("button", { name: "Import danh sách" }).click();
  await dialog.locator('input[type="file"]').setInputFiles(file);
  const again = dialog.getByRole("region", { name: "Xem trước danh sách cố vấn học tập" });
  await expect(again).toContainText(/Đọc 3 dòng · 2 không đổi · 1 lỗi/);
  for (const row of IMPORTED) await expect(again.getByRole("row").filter({ hasText: row.email })).toContainText("Không đổi");
  await expect(dialog.getByRole("button", { name: "Xác nhận import 0 cố vấn" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toBeHidden();
  // Dọn dữ liệu: xóa các cố vấn vừa import, lớp 71K30CNTT99/71K31CNTT99 trở lại chưa có cố vấn.
  for (const row of IMPORTED) await removeAdvisor(page.request, row.email);
  expect((await listAdvisors(page.request)).length).toBe(before);
});

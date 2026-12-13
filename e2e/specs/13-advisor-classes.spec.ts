// Quản lý sinh viên của cố vấn học tập (AD-AST-01…10): lớp phụ trách, danh sách sinh viên (tìm, lọc), import danh sách lớp,
// mở trang của sinh viên ở thẻ mới và làm thay sinh viên (import bảng điểm, Đánh giá năng lực, Lộ trình AI) trong phạm vi
// được cấp quyền. Cố vấn cvht phụ trách lớp 71K29CNTT99 (sv_moi, sv_k29, sv_khoa); quản trị viên thấy mọi lớp. Làm thay chỉ
// trên sv_moi (chưa có bảng điểm); danh sách lớp import thử (MSSV 23748020109xx) được xóa ở cuối.
import type { APIRequestContext, Page } from "@playwright/test";
import { bodyRows, personName, workbookFromTemplate } from "../support/admin-people.js";
import { account, apiAs, expect, fixtureFile, openAdmin, shot, signedInAs, test, type AccountKey } from "../support/fixtures.js";
import { aiSettled, latestAssessment, waitOutCooldown, WRITE_HEADERS } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("cvht"));

const CLASS = "71K29CNTT99";
const ADVISOR_HEADER = "X-Advisor-Student";
const ROSTER = [
  { code: "2374802010981", name: "Sinh viên Kiểm thử Nhập 81", className: CLASS },
  { code: "2374802010982", name: "Sinh viên Kiểm thử Nhập 82", className: CLASS },
];
// Dòng lỗi: lớp không do cvht phụ trách (và MSSV khóa K29 không thuộc lớp K30).
const ROSTER_ERROR = { code: "2374802010983", name: "Sinh viên Kiểm thử Nhập 83", className: "71K30CNTT99" };

type Advised = { userId: string | null; studentCode: string; name: string; className: string; signedIn: boolean; hasTranscript: boolean };
async function advisedStudents(request: APIRequestContext, query: Record<string, string> = {}) {
  const response = await request.get(`/api/admin/advisor-portal/students?${new URLSearchParams({ pageSize: "100", ...query })}`);
  expect(response.status()).toBe(200);
  return response.json() as Promise<{ items: Advised[]; total: number }>;
}
const studentsRegion = (page: Page) => page.getByRole("region", { name: /^Sinh viên lớp phụ trách \d+$/ });
const studentRows = (page: Page) => bodyRows(studentsRegion(page).getByRole("table"));
const notificationTitles = async (request: APIRequestContext) =>
  ((await (await request.get("/api/student/notifications?filter=all&limit=50")).json()).items as { title: string }[]).map((item) => item.title);

/** Opens the student's page from Quản lý sinh viên ("Xem chi tiết": a new tab, as the student sees it, with the advisor banner). */
async function openStudentTab(page: Page, key: AccountKey) {
  await openAdmin(page, "quan-ly-sinh-vien");
  const code = account(key).studentCode!;
  await studentsRegion(page).getByRole("searchbox", { name: "Tìm sinh viên" }).fill(code);
  const row = studentRows(page).filter({ hasText: code });
  await expect(row).toHaveCount(1);
  const popup = page.waitForEvent("popup");
  await row.getByRole("button", { name: "Xem chi tiết" }).click();
  const tab = await popup;
  await tab.waitForURL(/\/dashboard/);
  await expect(tab.getByRole("region", { name: "Chế độ làm việc với trang sinh viên" })).toBeVisible();
  await tab.waitForLoadState("networkidle").catch(() => {});
  return tab;
}
/** Moves the student tab to another page of the student portal without reloading it. */
async function go(tab: Page, hash: string) {
  await tab.evaluate((value) => { window.location.hash = value; }, hash);
  await tab.waitForLoadState("networkidle").catch(() => {});
}

test.afterAll(async ({ playwright }) => {
  // Dọn danh sách lớp import thử nếu một bước giữa chừng thất bại.
  const advisor = await apiAs(playwright, "cvht");
  const listed = (await advisedStudents(advisor, { class: CLASS })).items.map((item) => item.studentCode);
  for (const row of ROSTER) {
    if (listed.includes(row.code)) expect((await advisor.delete(`/api/admin/advisor-portal/roster/students/${row.code}`)).status()).toBe(200);
  }
  await advisor.dispose();
});

test("AD-AST-02 · Xem danh sách các lớp được phân công phụ trách", async ({ page, playwright }) => {
  await openAdmin(page, "quan-ly-sinh-vien");
  await expect(page.getByRole("heading", { name: "Quản lý sinh viên", level: 1 })).toBeVisible();
  const own = (await (await page.request.get("/api/admin/advisor-portal/classes")).json()).items as { className: string; students: number; cohort: string }[];
  // Cố vấn chỉ thấy lớp Khoa phân công cho mình.
  expect(own.map((item) => item.className)).toEqual([CLASS]);
  const classes = page.getByRole("region", { name: `Lớp phụ trách ${own.length}`, exact: true });
  const row = classes.getByRole("row").filter({ hasText: CLASS });
  await expect(row.getByRole("cell").nth(0)).toHaveText("K29");
  await expect(row.getByRole("cell").nth(2)).toHaveText(String(own[0]!.students));
  await expect(classes).not.toContainText("71K30CNTT99");
  await shot(page, "AD-AST-02-lop-phu-trach");
  // Quản trị viên thấy mọi lớp có sinh viên.
  const admin = await apiAs(playwright, "admin");
  const all = (await (await admin.get("/api/admin/advisor-portal/classes")).json()).items as { className: string }[];
  expect(all.map((item) => item.className)).toEqual(expect.arrayContaining([CLASS, "71K30CNTT99", "71K31CNTT99"]));
  await admin.dispose();
});

test("AD-AST-03 · Xem danh sách sinh viên của từng lớp phụ trách", async ({ page }) => {
  await openAdmin(page, "quan-ly-sinh-vien");
  await page.getByRole("button", { name: `Thao tác với lớp ${CLASS}` }).click();
  await page.getByRole("menuitem", { name: "Xem danh sách sinh viên" }).click();
  const students = studentsRegion(page);
  await expect(students.getByRole("combobox", { name: "Lớp" }).locator("option:checked")).toHaveText(CLASS);
  const listed = await advisedStudents(page.request, { class: CLASS });
  await expect(studentRows(page)).toHaveCount(Math.min(listed.total, 10));
  for (const key of ["sv_moi", "sv_k29", "sv_khoa"] as const) {
    await expect(studentRows(page).filter({ hasText: account(key).studentCode! })).toContainText(personName(key));
  }
  await expect(students).not.toContainText(account("sv_k30").studentCode!);
  await expect(studentsRegion(page).getByRole("table").getByRole("row").first())
    .toHaveText(/STT\s*Sinh viên\s*Lớp\s*Chuyên ngành\s*Vị trí mục tiêu\s*Bảng điểm\s*Đánh giá năng lực\s*Khảo sát\s*Lộ trình AI\s*Thao tác/);
  await shot(page, "AD-AST-03-sinh-vien-cua-lop");
});

test("AD-AST-04 · Tìm kiếm sinh viên thuộc lớp phụ trách", async ({ page }) => {
  await openAdmin(page, "quan-ly-sinh-vien");
  const search = studentsRegion(page).getByRole("searchbox", { name: "Tìm sinh viên" });
  // Theo MSSV.
  await search.fill(account("sv_k29").studentCode!);
  await expect(studentRows(page)).toHaveCount(1);
  await expect(studentRows(page).first()).toContainText(personName("sv_k29"));
  await shot(page, "AD-AST-04-tim-sinh-vien");
  // Theo họ tên.
  await search.fill(personName("sv_khoa"));
  await expect(studentRows(page)).toHaveCount(1);
  await expect(studentRows(page).first()).toContainText(account("sv_khoa").studentCode!);
  // Sinh viên lớp khác không bao giờ hiện với cố vấn.
  await search.fill(account("sv_k30").studentCode!);
  await expect(studentRows(page)).toHaveCount(0);
  expect((await advisedStudents(page.request, { q: account("sv_k30").studentCode! })).total).toBe(0);
});

test("AD-AST-05 · Lọc danh sách sinh viên thuộc lớp phụ trách", async ({ page }) => {
  await openAdmin(page, "quan-ly-sinh-vien");
  const status = studentsRegion(page).getByRole("combobox", { name: "Tình trạng" });
  // Chưa có bảng điểm: sv_moi (chưa import), không có sv_k29.
  await status.selectOption({ label: "Chưa có bảng điểm" });
  const noTranscript = await advisedStudents(page.request, { status: "no_transcript" });
  expect(noTranscript.items.map((item) => item.studentCode)).toContain(account("sv_moi").studentCode);
  await expect(studentRows(page)).toHaveCount(Math.min(noTranscript.total, 10));
  await expect(studentsRegion(page)).toContainText(account("sv_moi").studentCode!);
  await expect(studentsRegion(page)).not.toContainText(account("sv_k29").studentCode!);
  await shot(page, "AD-AST-05-loc-chua-co-bang-diem");
  // Chưa đánh giá năng lực: sv_khoa (có bảng điểm, chưa đánh giá).
  await status.selectOption({ label: "Chưa đánh giá năng lực" });
  const notAssessed = await advisedStudents(page.request, { status: "no_assessment" });
  expect(notAssessed.items.map((item) => item.studentCode)).toContain(account("sv_khoa").studentCode);
  await expect(studentRows(page)).toHaveCount(Math.min(notAssessed.total, 10));
  // Xóa bộ lọc: cả lớp.
  await studentsRegion(page).getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(studentRows(page)).toHaveCount(Math.min((await advisedStudents(page.request)).total, 10));
});

test("AD-AST-01 · Import danh sách sinh viên của lớp được phân công phụ trách", async ({ page }) => {
  // Tệp theo đúng mẫu tải từ trang, các cột của danh sách lớp của trường (STT | Mã sinh viên | Họ lót | Tên | Ngày sinh |
  // Lớp học phần, người dùng 13/12/2026), chỉ có dòng tổng hợp.
  const split = (name: string) => [name.split(" ").slice(0, -1).join(" "), name.split(" ").at(-1)!];
  const rows = [...ROSTER, ROSTER_ERROR];
  const file = await workbookFromTemplate(page.request, `/api/admin/advisor-portal/roster/template?class=${CLASS}`, `danh-sach-lop-${CLASS}.xlsx`,
    rows.map((row, index) => [index + 1, row.code, ...split(row.name), "", row.className]));
  // Danh sách lớp đã được Excel lưu lại dạng trang web: tệp .xls chỉ là khung, danh sách ở sheet001.htm trong thư mục _files.
  const folder = `DanhSachLop${CLASS}_files`;
  const frameset = { name: `DanhSachLop${CLASS}.xls`, mimeType: "application/vnd.ms-excel", buffer: Buffer.from(`<html><head>
<meta name="Excel Workbook Frameset"><meta name=Generator content="Microsoft Excel 15"><link id="shLink" href="${folder}/sheet001.htm"></head>
<frameset rows="*,39"><frame src="${folder}/sheet001.htm" name="frSheet"><frame src="${folder}/tabstrip.htm" name="frTabs"></frameset></html>`, "utf8") };
  const sheet001 = { name: "sheet001.htm", mimeType: "text/html", buffer: Buffer.from(`<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head>
<meta http-equiv=Content-Type content="text/html; charset=utf-8"><meta name=ProgId content=Excel.Sheet></head><body><table>
<tr><td>STT</td><td>Mã sinh viên</td><td>Họ lót</td><td>Tên</td><td>Ngày sinh</td><td>Lớp học phần</td></tr>
${rows.map((row, index) => `<tr><td>${index + 1}</td><td>${row.code}</td><td>${split(row.name).join("</td><td>")}</td><td></td><td>${row.className}</td></tr>`).join("\n")}
</table></body></html>`, "utf8") };
  await openAdmin(page, "quan-ly-sinh-vien");
  const before = (await advisedStudents(page.request, { class: CLASS })).total;
  // Nút Import danh sách sinh viên của trang: chọn lớp trước rồi mới chọn tệp (người dùng 12/12/2026).
  await expect(page.getByRole("button", { name: "Import danh sách sinh viên" })).toBeVisible();
  await shot(page, "AD-AST-01-nut-import");
  await page.getByRole("button", { name: "Import danh sách sinh viên" }).click();
  const dialog = page.getByRole("dialog", { name: "Import danh sách sinh viên" });
  // CVHT kiểm thử phụ trách một lớp nên lớp đó được chọn sẵn; nhiều lớp thì phải chọn lớp trước khi chọn tệp (kiểm thử đơn vị).
  const pick = dialog.getByLabel("Lớp cần import danh sách");
  await expect(pick).toHaveValue(CLASS);
  await pick.selectOption(CLASS);
  const input = dialog.locator('input[type="file"]');
  const preview = dialog.getByRole("region", { name: "Xem trước danh sách sinh viên" });
  // Tệp .xls chỉ là khung: trang chỉ đúng thư mục và tệp cần chọn; chọn sheet001.htm trong thư mục đó thì đọc được danh sách.
  await input.setInputFiles(frameset);
  await expect(dialog.getByRole("alert")).toContainText(`danh sách nằm trong tệp sheet001.htm ở thư mục “${folder}” nằm cạnh tệp này`);
  await input.setInputFiles(sheet001);
  await expect(preview).toContainText(/Đọc 3 dòng · 2 thêm mới · 1 lỗi/);
  await expect(preview.getByRole("heading", { name: "sheet001.htm" })).toBeVisible();
  await input.setInputFiles(file);
  await expect(preview.getByRole("heading", { name: `danh-sach-lop-${CLASS}.xlsx` })).toBeVisible();
  await expect(preview).toContainText(/Đọc 3 dòng · 2 thêm mới · 1 lỗi/);
  for (const row of ROSTER) await expect(preview.getByRole("row").filter({ hasText: row.code })).toContainText("Thêm mới");
  // Dòng ghi lớp khác với lớp đã chọn không được import.
  await expect(preview.getByRole("row").filter({ hasText: ROSTER_ERROR.code })).toContainText(`không phải lớp ${CLASS} đang import`);
  await shot(page, "AD-AST-01-xem-truoc");
  await dialog.getByRole("button", { name: "Xác nhận import 2 sinh viên" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Đã import danh sách sinh viên" }))
    .toContainText(`Đã import danh sách sinh viên lớp ${CLASS}: 2 thêm mới`);
  expect((await advisedStudents(page.request, { class: CLASS })).total).toBe(before + 2);
  // Sinh viên chưa đăng nhập EduPath AI hiện "Chưa đăng nhập"; dòng lỗi không được lưu.
  const listed = await advisedStudents(page.request, { class: CLASS });
  for (const row of ROSTER) {
    expect(listed.items.find((item) => item.studentCode === row.code)).toMatchObject({ name: row.name, signedIn: false });
    await expect(studentRows(page).filter({ hasText: row.code })).toContainText("Chưa đăng nhập");
  }
  expect((await advisedStudents(page.request, { q: ROSTER_ERROR.code })).total).toBe(0);
  await studentsRegion(page).scrollIntoViewIfNeeded();
  await shot(page, "AD-AST-01-da-import");
  // Xóa khỏi danh sách lớp (chỉ với sinh viên chưa đăng nhập): dọn hai dòng vừa import.
  for (const row of ROSTER) {
    await page.getByRole("button", { name: `Thao tác với sinh viên ${row.name}` }).click();
    await page.getByRole("menuitem", { name: "Xóa khỏi danh sách lớp" }).click();
    const remove = page.getByRole("dialog", { name: "Xóa khỏi danh sách lớp" });
    await expect(remove).toContainText(row.code);
    await remove.getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect(remove).toBeHidden();
    await expect(studentRows(page).filter({ hasText: row.code })).toHaveCount(0);
  }
  expect((await advisedStudents(page.request, { class: CLASS })).total).toBe(before);
});

test("AD-AST-06 · Truy cập trang sinh viên thuộc lớp phụ trách", async ({ page, playwright }) => {
  const k29 = account("sv_k29");
  const tab = await openStudentTab(page, "sv_k29");
  const banner = tab.getByRole("region", { name: "Chế độ làm việc với trang sinh viên" });
  await expect(banner).toContainText(`Bạn đang xem trang của ${personName("sv_k29")} · ${k29.studentCode} · lớp ${CLASS} với tư cách cố vấn học tập`);
  await expect(tab.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();
  // Địa chỉ không còn mã sinh viên (?sv=…): trang nhớ sinh viên trong thẻ này.
  expect(new URL(tab.url()).searchParams.get("sv")).toBeNull();
  await shot(tab, "AD-AST-06-trang-sinh-vien");
  // Sinh viên lớp khác: máy chủ từ chối dù gửi đúng tiêu đề làm thay.
  const other = await page.request.get("/api/student/profile", { headers: { [ADVISOR_HEADER]: account("sv_k30").userId } });
  expect(other.status()).toBe(403);
  expect((await other.json()).error).toBe("advisor_student_forbidden");
  // Quản trị viên mở được trang của mọi sinh viên.
  const admin = await apiAs(playwright, "admin");
  const anyStudent = await admin.get("/api/student/profile", { headers: { [ADVISOR_HEADER]: account("sv_k30").userId } });
  expect(anyStudent.status()).toBe(200);
  expect(JSON.stringify(await anyStudent.json())).toContain(account("sv_k30").studentCode!);
  await admin.dispose();
  // Đóng trang sinh viên: thẻ do Quản lý sinh viên mở thì đóng lại (nếu trình duyệt không cho, trở về Quản lý sinh viên).
  await banner.getByRole("button", { name: "Đóng trang sinh viên" }).click();
  await expect.poll(() => tab.isClosed() || tab.url().includes("/quantri/")).toBeTruthy();
  if (!tab.isClosed()) await tab.close();
});

test("AD-AST-07 · Xem toàn bộ thông tin sinh viên thuộc lớp phụ trách", async ({ page }) => {
  test.setTimeout(120_000);
  const k29 = account("sv_k29");
  const tab = await openStudentTab(page, "sv_k29");
  const banner = tab.getByRole("region", { name: "Chế độ làm việc với trang sinh viên" });
  // Mọi trang của sinh viên, như sinh viên thấy; dải thông báo làm thay luôn hiện.
  const nav = tab.getByRole("navigation", { name: "Điều hướng sinh viên" });
  for (const name of ["Xét tốt nghiệp", "Đánh giá năng lực", "Khoảng trống kỹ năng", "Định hướng nghề nghiệp", "Lộ trình học tập", "Trợ lý AI", "Tổng quan"]) {
    await nav.getByRole("link", { name }).click();
    await expect(tab.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(banner).toBeVisible();
  }
  await go(tab, "competency");
  await expect(tab.getByRole("heading", { name: "Kết quả đánh giá năng lực", level: 2 })).toBeVisible();
  await shot(tab, "AD-AST-07-danh-gia-nang-luc");
  await go(tab, "profile");
  await expect(tab.getByRole("heading", { name: "Hồ sơ và bảng điểm", level: 1 })).toBeVisible();
  await expect(tab.getByRole("main")).toContainText(k29.studentCode!);
  await expect(tab.getByRole("region", { name: "Bảng điểm của tôi" })).toContainText(/\d+ học phần/);
  await shot(tab, "AD-AST-07-ho-so-bang-diem");
  // Cùng dữ liệu qua API làm thay: bảng điểm và kết quả đánh giá của chính sinh viên đó.
  const headers = { [ADVISOR_HEADER]: k29.userId };
  expect((await (await page.request.get("/api/student/transcript", { headers })).json()).transcript).not.toBeNull();
  expect((await (await page.request.get("/api/student/competency-assessments/latest", { headers })).json()).assessment).not.toBeNull();
  await tab.close();
});

test("AD-AST-10 · Xem danh sách các thao tác được cấp quyền cho cố vấn học tập", async ({ page }) => {
  await openAdmin(page, "quan-ly-sinh-vien");
  await expect(studentsRegion(page)).toContainText("Ở trang sinh viên, bạn xem được các mục sinh viên đã cung cấp, có thể import bảng điểm");
  const tab = await openStudentTab(page, "sv_khoa");
  const banner = tab.getByRole("region", { name: "Chế độ làm việc với trang sinh viên" });
  await expect(banner).toContainText("Bạn làm thay được: import bảng điểm và chọn chuyên ngành, vị trí nghề nghiệp mục tiêu, Khảo sát nhanh, "
    + "Kế hoạch học kỳ, Đánh giá năng lực, Lộ trình AI, lời khuyên xét tốt nghiệp và Trợ lý AI.");
  await expect(banner).toContainText("Mỗi việc làm thay được ghi lại và báo cho sinh viên.");
  await shot(tab, "AD-AST-10-quyen-lam-thay");
  // Danh sách quyền (xem được, làm thay được, không bao giờ làm thay) do máy chủ trả về.
  const permissions = await (await page.request.get("/api/admin/advisor-portal/permissions")).json() as Record<"view" | "act" | "never", { label: string }[]>;
  expect(permissions.act.map((item) => item.label)).toContain("Import bảng điểm");
  expect(permissions.view.length).toBeGreaterThan(0);
  expect(permissions.never.length).toBeGreaterThan(0);
  // Việc không được cấp quyền: không có nút trên trang và máy chủ từ chối.
  await go(tab, "profile");
  await expect(tab.getByRole("region", { name: "Bảng điểm của tôi" })).toBeVisible();
  await expect(tab.getByRole("button", { name: "Xóa bảng điểm" })).toHaveCount(0);
  const headers = { [ADVISOR_HEADER]: account("sv_khoa").userId, ...WRITE_HEADERS };
  const remove = await page.request.delete("/api/student/transcript", { headers });
  expect(remove.status()).toBe(403);
  expect((await remove.json()).error).toBe("advisor_action_not_allowed");
  const bell = await page.request.get("/api/student/notifications?filter=all&limit=5", { headers });
  expect(bell.status()).toBe(403);
  await tab.close();
});

test("AD-AST-08 · Import bảng điểm thay cho sinh viên thuộc lớp phụ trách", async ({ page, playwright }) => {
  test.setTimeout(120_000);
  const moi = account("sv_moi");
  const headers = { [ADVISOR_HEADER]: moi.userId };
  expect((await (await page.request.get("/api/student/transcript", { headers })).json()).transcript).toBeNull();
  const tab = await openStudentTab(page, "sv_moi");
  await go(tab, "profile");
  const card = tab.getByRole("region", { name: "Bảng điểm của tôi" });
  const specialty = card.getByRole("radio", { name: "Công nghệ dữ liệu" });
  if (await specialty.count()) await specialty.check();
  await tab.locator('input[type="file"]').first().setInputFiles(fixtureFile("bang-diem-sv_moi.pdf"));
  await card.getByRole("checkbox", { name: /^Tôi xác nhận đây là bảng điểm của sinh viên này/ }).check();
  await shot(tab, "AD-AST-08-chon-tep");
  await card.getByRole("button", { name: "Import bảng điểm" }).click();
  // Sinh viên chưa có chuyên ngành này: trang hỏi lại trước khi đổi thay sinh viên.
  const confirm = tab.getByRole("dialog", { name: "Đổi chuyên ngành thay sinh viên" });
  const saved = card.getByRole("status").filter({ hasText: "Đã lưu bảng điểm" });
  await expect(confirm.or(saved)).toBeVisible({ timeout: 30_000 });
  if (await confirm.isVisible()) {
    await expect(confirm).toContainText("Sinh viên sẽ nhận thông báo trong chuông.");
    await shot(tab, "AD-AST-08-xac-nhan");
    await confirm.getByRole("button", { name: "Đổi chuyên ngành và import" }).click();
  }
  await expect(saved).toBeVisible({ timeout: 60_000 });
  await expect(card.getByRole("button", { name: "Cập nhật bảng điểm" })).toBeVisible();
  await shot(tab, "AD-AST-08-da-import");
  // Bảng điểm lưu cho sinh viên; sinh viên được báo trong chuông.
  expect((await (await page.request.get("/api/student/transcript", { headers })).json()).transcript).not.toBeNull();
  const student = await apiAs(playwright, "sv_moi");
  expect((await (await student.get("/api/student/transcript")).json()).transcript).not.toBeNull();
  await expect.poll(() => notificationTitles(student)).toContain("Cố vấn học tập đã import bảng điểm thay bạn");
  await student.dispose();
  await tab.close();
});

test("AD-AST-09 · Thực hiện các thao tác đánh giá và nhận tư vấn từ AI thay sinh viên thuộc lớp phụ trách", async ({ page, playwright }) => {
  test.setTimeout(300_000);
  const student = await apiAs(playwright, "sv_moi");
  await waitOutCooldown(student);
  const before = (await latestAssessment(student)).assessment?.id ?? null;
  const tab = await openStudentTab(page, "sv_moi");
  // Đánh giá năng lực thay sinh viên (xác nhận trước), rồi nhận xét AI.
  await go(tab, "competency");
  await tab.getByRole("main").getByRole("button", { name: /^(Đánh giá năng lực|Đánh giá lại)$/ }).first().click();
  const dialog = tab.getByRole("dialog", { name: /^Đánh giá (năng lực|lại) thay sinh viên$/ });
  await expect(dialog).toContainText("Sinh viên sẽ nhận thông báo trong chuông.");
  await shot(tab, "AD-AST-09-xac-nhan-danh-gia");
  await dialog.getByRole("button", { name: /^(Đánh giá năng lực|Đánh giá lại)$/ }).click();
  await expect.poll(async () => (await latestAssessment(student)).assessment?.id ?? null, { timeout: 60_000 }).not.toBe(before);
  await aiSettled(student);
  await expect(tab.getByRole("region", { name: "Kết quả đánh giá năng lực" })).toContainText("Đã có nhận xét từ EduPath AI.", { timeout: 60_000 });
  await expect(tab.getByRole("region", { name: "Tổng quan", exact: true }).getByText("Điểm năng lực tổng")).toBeVisible();
  await shot(tab, "AD-AST-09-ket-qua-danh-gia");
  // Lộ trình AI thay sinh viên.
  await go(tab, "roadmap");
  await tab.getByRole("tab", { name: "Lộ trình AI đề xuất" }).click();
  const panel = tab.getByRole("tabpanel", { name: "Lộ trình AI đề xuất" });
  await panel.getByRole("button", { name: /^(Tạo lộ trình|Tạo lại)$/ }).click();
  const roadmap = tab.getByRole("dialog", { name: "Tạo Lộ trình AI thay sinh viên" });
  await expect(roadmap).toContainText("Sinh viên sẽ nhận thông báo trong chuông.");
  await roadmap.getByRole("button", { name: "Tạo lộ trình" }).click();
  await expect.poll(async () => (await (await student.get("/api/student/roadmap/status")).json()).status, { timeout: 120_000 }).toBe("completed");
  // Trang tự cập nhật khi lộ trình xong: hết khung "Đang chờ…", hiện nút "Tạo lại".
  await expect(panel.getByRole("button", { name: "Tạo lại" })).toBeVisible({ timeout: 60_000 });
  await expect(panel).not.toContainText("Đang chờ đến lượt");
  await shot(tab, "AD-AST-09-lo-trinh-ai");
  // Sinh viên được báo về từng việc làm thay.
  await expect.poll(() => notificationTitles(student)).toEqual(expect.arrayContaining([
    "Cố vấn học tập đã chạy Đánh giá năng lực thay bạn", "Cố vấn học tập đã tạo Lộ trình AI thay bạn",
  ]));
  await student.dispose();
  await tab.close();
});

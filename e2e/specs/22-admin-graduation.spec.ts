// Tiêu chuẩn xét tốt nghiệp (AD-GRAD-01…13) ở trang quản trị Xét tốt nghiệp. Biểu mẫu tiêu chuẩn KHÓA 33 được dựng từ đầu
// (support/workbooks.ts: thông tin tiêu chuẩn, ngưỡng, nhóm điều kiện và học phần lấy từ khung CTĐT K31; không có cột kết
// quả cá nhân của biểu mẫu thật), import qua giao diện rồi chỉnh sửa, cập nhật từ Excel và khóa/mở khóa trên chính tiêu
// chuẩn đó; các tiêu chuẩn sinh viên dùng giữ nguyên. Số đếm luôn so với API lúc chạy.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  ADMIN_WRITE, COHORT, FILE_NAMES, STANDARD, adminList, detail, ensureStandard, findByCohort, graduationWorkbook,
  type GraduationData,
} from "../support/workbooks.js";

test.use(signedInAs("admin"));

const PAGE = "tieu-chuan-tot-nghiep";
const resultCount = (page: Page) => page.getByRole("status").filter({ hasText: /^\d+ kết quả$/ });
const listRows = (page: Page) => page.getByRole("table").getByRole("row")
  .filter({ has: page.getByRole("button", { name: "Xem chi tiết", exact: true }) });
const courseRows = (page: Page) => page.getByRole("main").getByRole("row")
  .filter({ has: page.getByRole("button", { name: "Chỉnh sửa học phần" }) });
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const standard = async (request: APIRequestContext, id: string) => detail<GraduationData>(request, "graduation", id);

/** Mở trang chi tiết tiêu chuẩn KHÓA 33 từ danh sách (lọc theo khóa rồi Xem chi tiết). */
async function openStandard(page: Page) {
  await openAdmin(page, PAGE);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(COHORT);
  await expect(resultCount(page)).toHaveText("1 kết quả");
  await listRows(page).first().getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: STANDARD.name })).toBeVisible();
}

/** Chọn tệp trong hộp thoại import/cập nhật, đọc và chờ danh sách trang tính để chọn. */
async function readWorkbook(page: Page, dialogName: string, path: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.locator('input[type="file"]').setInputFiles(path);
  await dialog.getByRole("button", { name: "Đọc và xem trước" }).click();
  const choice = dialog.getByRole("checkbox", { name: new RegExp(escape(STANDARD.code)) });
  await expect(choice).toBeVisible({ timeout: 60_000 });
  return { dialog, choice };
}

test("AD-GRAD-03 · Xem danh sách tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  await openAdmin(page, PAGE);
  await expect(page.getByRole("heading", { name: "Xét tốt nghiệp", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tiêu chuẩn xét tốt nghiệp", level: 2 })).toBeVisible();
  const { total } = await adminList(page.request, "graduation");
  expect(total).toBeGreaterThanOrEqual(1);
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  // Mỗi trang 10 tiêu chuẩn.
  expect(await listRows(page).count()).toBe(Math.min(total, 10));
  if (total > 10) await expect(page.getByText(`Trang 1 / ${Math.ceil(total / 10)}`)).toBeVisible();
  await shot(page, "AD-GRAD-03-danh-sach");
});

test("AD-GRAD-04 · Tìm kiếm tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  const { items } = await adminList(page.request, "graduation");
  const sample = items.find((item) => item.cohortCode !== COHORT && item.specialty);
  expect(sample, "Lược đồ kiểm thử phải có tiêu chuẩn có chuyên ngành").toBeTruthy();
  // "Công nghệ dữ liệu (7480201-02)" → "Công nghệ dữ liệu".
  const query = sample!.specialty!.replace(/\s*\([^)]*\)\s*$/, "");
  await openAdmin(page, PAGE);
  await page.getByRole("textbox", { name: "Tìm tiêu chuẩn" }).fill(query);
  const { total } = await adminList(page.request, "graduation", { q: query });
  expect(total).toBeGreaterThanOrEqual(1);
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  // Tìm không phân biệt hoa thường ("Công nghệ Dữ liệu" cũng khớp).
  for (const text of await listRows(page).allInnerTexts()) expect(text.toLowerCase()).toContain(query.toLowerCase());
  await shot(page, "AD-GRAD-04-tim-kiem");
});

test("AD-GRAD-05 · Lọc tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  const { items, total } = await adminList(page.request, "graduation");
  const cohort = items.find((item) => item.cohortCode !== COHORT)!.cohortCode;
  await openAdmin(page, PAGE);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(cohort);
  const ofCohort = await adminList(page.request, "graduation", { cohort });
  await expect(resultCount(page)).toHaveText(`${ofCohort.total} kết quả`);
  for (const text of await listRows(page).allInnerTexts()) expect(text).toContain(cohort);
  await page.getByRole("combobox", { name: "Trạng thái" }).selectOption({ label: "Đang mở" });
  const open = await adminList(page.request, "graduation", { cohort, active: "true" });
  await expect(resultCount(page)).toHaveText(`${open.total} kết quả`);
  await shot(page, "AD-GRAD-05-loc");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
});

test("AD-GRAD-02 · Xem trước tiêu chuẩn xét tốt nghiệp khi import", async ({ page }) => {
  test.setTimeout(120_000);
  const before = await findByCohort(page.request, "graduation", COHORT);
  const { path, buffer, courseCount, courses } = await graduationWorkbook(page.request);
  const mandatory = courses.mandatory.reduce((total, course) => total + course.credits, 0);
  // Máy chủ đọc biểu mẫu: một tiêu chuẩn KHÓA 33, hai nhóm điều kiện, không cảnh báo (tổng tín chỉ khớp ngưỡng).
  const response = await page.request.post("/api/admin/graduation/preview", {
    headers: { ...ADMIN_WRITE, "content-type": "application/octet-stream", "x-filename": encodeURIComponent(FILE_NAMES.graduation) },
    data: buffer,
  });
  expect(response.status()).toBe(200);
  const { items } = await response.json() as { items: { data: GraduationData; warnings: string[]; existingId: string | null }[] };
  expect(items).toHaveLength(1);
  expect(items[0]!.data.cohortCode).toBe(COHORT);
  expect(items[0]!.data.standardCode).toBe(STANDARD.code);
  expect(items[0]!.data.groups.map((group) => group.kind)).toEqual(["mandatory", "elective"]);
  expect(items[0]!.data.courses).toHaveLength(courseCount);
  expect(items[0]!.data.minimumCredits).toBe(mandatory + STANDARD.electiveCredits);
  expect(items[0]!.warnings).toEqual([]);

  await openAdmin(page, PAGE);
  await page.getByRole("button", { name: "Import tiêu chuẩn" }).click();
  const { dialog } = await readWorkbook(page, "Import tiêu chuẩn xét tốt nghiệp", path);
  await expect(dialog.getByRole("heading", { level: 3, name: STANDARD.name })).toBeVisible();
  await expect(dialog.getByRole("heading", { level: 3, name: "Nhóm bắt buộc" })).toBeVisible();
  await expect(dialog.getByRole("heading", { level: 3, name: STANDARD.electiveGroup })).toBeVisible();
  await expect(dialog).toContainText(`Yêu cầu ${mandatory} tín chỉ`);
  await expect(dialog.getByRole("button", { name: "Lưu 0 tiêu chuẩn" })).toBeDisabled();
  await shot(page, "AD-GRAD-02-xem-truoc");
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await findByCohort(page.request, "graduation", COHORT))?.version).toBe(before?.version);
});

test("AD-GRAD-01 · Import tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const { path, courseCount } = await graduationWorkbook(page.request);
  await openAdmin(page, PAGE);
  await page.getByRole("button", { name: "Import tiêu chuẩn" }).click();
  const { dialog, choice } = await readWorkbook(page, "Import tiêu chuẩn xét tốt nghiệp", path);
  await choice.check();
  await dialog.getByRole("button", { name: "Lưu 1 tiêu chuẩn" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  const created = await findByCohort(page.request, "graduation", COHORT);
  expect(created, "Tiêu chuẩn KHÓA 33 phải có trong danh sách sau khi import").toBeTruthy();
  const saved = await standard(page.request, created!.id);
  expect(saved.version).toBe(1);
  expect(saved.isActive).toBe(true);
  expect(saved.data.courses).toHaveLength(courseCount);
  expect(saved.sourceFilename).toBe(FILE_NAMES.graduation);
  expect(saved.history[0]!.note).toBe("Import tiêu chuẩn xét tốt nghiệp");
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(COHORT);
  await expect(listRows(page)).toHaveCount(1);
  await expect(listRows(page).first()).toContainText(STANDARD.code);
  await shot(page, "AD-GRAD-01-import");
});

test("AD-GRAD-06 · Xem chi tiết tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  const current = await standard(page.request, item.id);
  await openStandard(page);
  await expect(page.getByText(new RegExp(`^(Đang mở|Đã khóa) Phiên bản ${current.version}$`))).toBeVisible();
  await expect(page.getByRole("button", { name: "Điều kiện xét tốt nghiệp" })).toHaveAttribute("aria-pressed", "true");
  for (const group of current.data.groups) await expect(page.getByRole("heading", { level: 3, name: group.name })).toBeVisible();
  await expect(courseRows(page)).toHaveCount(current.data.courses.length);
  await expect(page.getByRole("link", { name: "Tải xuống Excel tiêu chuẩn" })).toBeVisible();
  await shot(page, "AD-GRAD-06-chi-tiet");
});

test("AD-GRAD-07 · Tìm kiếm học phần trong tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  const courses = (await standard(page.request, item.id)).data.courses;
  const course = courses[courses.length - 1]!;
  await openStandard(page);
  const search = page.getByRole("textbox", { name: "Tìm học phần trong tiêu chuẩn" });
  await search.fill(course.code);
  await expect(courseRows(page)).toHaveCount(1);
  await expect(courseRows(page).first()).toContainText(course.name);
  await courseRows(page).first().evaluate((row) => row.scrollIntoView({ block: "center" }));
  await shot(page, "AD-GRAD-07-tim-hoc-phan");
  await search.fill("");
  await expect(courseRows(page)).toHaveCount(courses.length);
});

test("AD-GRAD-08 · Chỉnh sửa thông tin tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  const before = await standard(page.request, item.id);
  await openStandard(page);
  await page.getByRole("button", { name: "Chỉnh sửa thông tin tiêu chuẩn" }).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa thông tin tiêu chuẩn" });
  await expect(dialog.getByRole("textbox", { name: "Tên tiêu chuẩn" })).toHaveValue(before.data.name);
  await expect(dialog.getByRole("spinbutton", { name: "Tín chỉ tích lũy tối thiểu" })).toHaveValue(String(before.data.minimumCredits));
  await dialog.getByRole("spinbutton", { name: "Điểm trung bình tích lũy tối thiểu" }).fill("2.5");
  const notes = "Tiêu chuẩn KHÓA 33 do kịch bản kiểm thử tự động tạo (dữ liệu tổng hợp).";
  await dialog.getByRole("textbox", { name: "Ghi chú điều kiện" }).fill(notes);
  await shot(page, "AD-GRAD-08-chinh-sua-thong-tin");
  await dialog.getByRole("button", { name: "Lưu thông tin tiêu chuẩn" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await standard(page.request, item.id)).version).toBe(before.version + 1);
  const after = await standard(page.request, item.id);
  expect(after.data.minimumGpa).toBe(2.5);
  expect(after.data.notes).toBe(notes);
  expect(after.history[0]!.note).toBe("Cập nhật điều kiện xét tốt nghiệp");
  // Ngưỡng mới hiện ngay trên trang, viết số thập phân bằng dấu phẩy như mọi trang của EduPath AI ("2,5 / 4"). Lần chạy
  // 07/12/2026 thấy "2.5 / 4" (dấu chấm): lỗi ghi trong báo cáo kiểm thử, kiểm tra mềm sau khi đã xác nhận ngưỡng được lưu.
  await expect(page.getByRole("main")).toContainText(/2[,.]5 \/ 4/);
  await expect.soft(page.getByRole("main"), "số thập phân viết bằng dấu phẩy").toContainText("2,5 / 4", { timeout: 2_000 });
});

test("AD-GRAD-09 · Chỉnh sửa nhóm điều kiện", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  const before = await standard(page.request, item.id);
  const index = before.data.groups.findIndex((group) => group.kind === "elective");
  const group = before.data.groups[index]!;
  const credits = (group.minimumCredits ?? 0) + 2;
  await openStandard(page);
  await page.getByRole("button", { name: "Chỉnh sửa nhóm điều kiện" }).nth(index).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa nhóm điều kiện" });
  await expect(dialog.getByRole("textbox", { name: "Tên nhóm" })).toHaveValue(group.name);
  await dialog.getByRole("spinbutton", { name: "Tín chỉ yêu cầu" }).fill(String(credits));
  await shot(page, "AD-GRAD-09-chinh-sua-nhom");
  await dialog.getByRole("button", { name: "Lưu nhóm điều kiện" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await standard(page.request, item.id)).data.groups[index]!.minimumCredits).toBe(credits);
  const after = await standard(page.request, item.id);
  expect(after.version).toBe(before.version + 1);
  expect(after.data.groups[index]!.name).toBe(group.name);
  await expect(page.getByRole("main")).toContainText(`Yêu cầu ${credits} tín chỉ`);
});

test("AD-GRAD-10 · Chỉnh sửa học phần trong tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  const before = await standard(page.request, item.id);
  const course = before.data.courses[0]!;
  const credits = (course.credits ?? 0) + 1;
  await openStandard(page);
  await courseRows(page).filter({ hasText: course.code }).getByRole("button", { name: "Chỉnh sửa học phần" }).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa học phần" });
  await expect(dialog.getByRole("textbox", { name: "Mã học phần" })).toHaveValue(course.code);
  await dialog.getByRole("spinbutton", { name: "Tín chỉ" }).fill(String(credits));
  await dialog.getByRole("checkbox", { name: /Môn điều kiện/ }).setChecked(!course.conditionOnly);
  await shot(page, "AD-GRAD-10-chinh-sua-hoc-phan");
  await dialog.getByRole("button", { name: "Lưu học phần" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await standard(page.request, item.id)).data.courses.find((candidate) => candidate.id === course.id)?.credits)
    .toBe(credits);
  const after = await standard(page.request, item.id);
  const edited = after.data.courses.find((candidate) => candidate.id === course.id)!;
  expect(edited.conditionOnly).toBe(!course.conditionOnly);
  expect(edited.code).toBe(course.code);
  expect(after.version).toBe(before.version + 1);
  await expect(courseRows(page).filter({ hasText: course.code })).toContainText(course.conditionOnly ? "Không" : "Có");
});

test("AD-GRAD-11 · Cập nhật tiêu chuẩn xét tốt nghiệp từ Excel", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  const before = await standard(page.request, item.id);
  // Bản cập nhật: cùng mã tiêu chuẩn và khối lớp, thêm một môn bắt buộc.
  const { path, courseCount } = await graduationWorkbook(page.request, true);
  await openStandard(page);
  await page.getByRole("button", { name: "Cập nhật tiêu chuẩn từ Excel" }).click();
  const { dialog, choice } = await readWorkbook(page, "Cập nhật tiêu chuẩn từ Excel", path);
  await choice.check();
  await shot(page, "AD-GRAD-11-cap-nhat-tu-excel");
  await dialog.getByRole("button", { name: "Lưu 1 tiêu chuẩn" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect.poll(async () => (await standard(page.request, item.id)).version).toBe(before.version + 1);
  const after = await standard(page.request, item.id);
  expect(after.history[0]!.note).toBe("Cập nhật từ Excel");
  expect(after.sourceFilename).toBe(FILE_NAMES.graduationUpdate);
  expect(after.data.courses).toHaveLength(courseCount);
  expect(after.data.minimumGpa).toBe(STANDARD.minimumGpa);
  await expect(courseRows(page)).toHaveCount(courseCount);
});

test("AD-GRAD-12 · Xem lịch sử phiên bản tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  let current = await standard(page.request, item.id);
  if (current.history.length < 2) {
    // Tiêu chuẩn mới import chỉ có một phiên bản: lưu lại điều kiện để có phiên bản thứ hai.
    const response = await page.request.patch(`/api/admin/graduation/${item.id}`, { headers: { ...ADMIN_WRITE, "x-version": current.token }, data: current.data });
    expect(response.status()).toBe(200);
    current = await standard(page.request, item.id);
  }
  await openStandard(page);
  await page.getByRole("button", { name: "Lịch sử phiên bản" }).click();
  await expect(page.getByText("Chọn phiên bản để tra cứu. Bản lịch sử chỉ xem.")).toBeVisible();
  const views = page.getByRole("button", { name: "Xem phiên bản" });
  await expect(views).toHaveCount(current.history.length);
  await expect(page.getByRole("main")).toContainText(current.history[0]!.note);
  await views.first().scrollIntoViewIfNeeded();
  await shot(page, "AD-GRAD-12-lich-su");
  // Mở phiên bản đầu tiên (cuối danh sách): chỉ xem, không còn nút chỉnh sửa.
  await views.last().click();
  await expect(page.getByText(/^(Đang mở|Đã khóa) Phiên bản 1$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Chỉnh sửa thông tin tiêu chuẩn" })).toHaveCount(0);
});

test("AD-GRAD-13 · Khóa / mở khóa tiêu chuẩn xét tốt nghiệp", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureStandard(page.request);
  await openStandard(page);
  await page.getByRole("button", { name: "Khóa tiêu chuẩn", exact: true }).click();
  const lock = page.getByRole("dialog", { name: "Khóa tiêu chuẩn" });
  await lock.getByRole("button", { name: "Xác nhận khóa" }).click();
  await expect(lock).toBeHidden();
  await expect.poll(async () => (await standard(page.request, item.id)).isActive).toBe(false);
  await expect(page.getByText(/^Đã khóa Phiên bản \d+$/)).toBeVisible();
  await shot(page, "AD-GRAD-13-da-khoa");
  await page.getByRole("button", { name: "Mở khóa tiêu chuẩn", exact: true }).click();
  const unlock = page.getByRole("dialog", { name: "Mở khóa tiêu chuẩn" });
  await unlock.getByRole("button", { name: "Xác nhận mở khóa" }).click();
  await expect(unlock).toBeHidden();
  await expect.poll(async () => (await standard(page.request, item.id)).isActive).toBe(true);
  await expect(page.getByText(/^Đang mở Phiên bản \d+$/)).toBeVisible();
});

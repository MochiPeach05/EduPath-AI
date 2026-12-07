// Khung chương trình đào tạo (AD-CURR-01…08) và học phần trong khung (AD-SUB-01…05) ở trang quản trị Chương trình đào tạo.
// Kịch bản import một khung KHÓA 33 tổng hợp (tệp gốc của khung K31 tải qua API quản trị, đổi tiêu đề sang KHÓA 33) rồi
// chỉnh sửa, khóa/mở khóa và thêm, sửa, xóa học phần trên chính khung đó; các khung sinh viên dùng giữ nguyên. Mọi số đếm
// được so với API lúc chạy, vì các kịch bản khác chạy trước trên cùng cơ sở dữ liệu.
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  ADMIN_WRITE, COHORT, FILE_NAMES, SOURCE_COHORT, adminList, cohortWorkbook, detail, ensureCurriculum, findByCohort,
  type CurriculumData,
} from "../support/workbooks.js";

test.use(signedInAs("admin"));

const PAGE = "chuong-trinh";
/** Học phần do kịch bản thêm vào khung KHÓA 33 (mã không trùng học phần thật nào). */
const TEST_COURSE = { code: "E2E33KT001", name: "Học phần kiểm thử tự động", renamed: "Học phần kiểm thử tự động (đã sửa)", credits: 2 };

const resultCount = (page: Page) => page.getByRole("status").filter({ hasText: /^\d+ kết quả$/ });
const courseCount = (page: Page) => page.getByRole("status").filter({ hasText: /^\d+ \/ \d+ học phần$/ });
const listRows = (page: Page) => page.getByRole("table").getByRole("row")
  .filter({ has: page.getByRole("button", { name: "Xem chi tiết", exact: true }) });
const courseRow = (page: Page, code: string) => page.getByRole("row")
  .filter({ hasText: code }).filter({ has: page.getByRole("button", { name: "Xem chi tiết", exact: true }) });

const curriculum = async (request: APIRequestContext, id: string) => detail<CurriculumData>(request, "curricula", id);

/** Mở trang chi tiết khung của một khóa từ danh sách (lọc theo khóa rồi Xem chi tiết). */
async function openCohort(page: Page, cohort = COHORT) {
  await openAdmin(page, PAGE);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(cohort);
  await expect(resultCount(page)).toHaveText("1 kết quả");
  await listRows(page).first().getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(`KHÓA ${cohort.slice(1)}`) })).toBeVisible();
}

/** Mở hộp thoại import, chọn tệp KHÓA 33 và chờ bản xem trước (máy chủ đọc tệp mất vài giây). */
async function previewImport(page: Page, path: string) {
  await openAdmin(page, PAGE);
  await page.getByRole("button", { name: "Import khung CTĐT" }).click();
  const dialog = page.getByRole("dialog", { name: "Import khung chương trình đào tạo" });
  await dialog.locator('input[type="file"]').setInputFiles(path);
  await dialog.getByRole("button", { name: "Xem trước", exact: true }).click();
  await expect(dialog.getByRole("heading", { level: 3, name: /KHÓA 33/ })).toBeVisible({ timeout: 60_000 });
  return dialog;
}

/** Học phần thử trong khung KHÓA 33 (thêm qua API nếu AD-SUB-03 chưa thêm). */
async function ensureTestCourse(request: APIRequestContext, id: string) {
  const current = await curriculum(request, id);
  const existing = current.data.courses.find((course) => course.code === TEST_COURSE.code);
  if (existing) return existing;
  const response = await request.post(`/api/admin/curricula/${id}/courses`, {
    headers: { ...ADMIN_WRITE, "x-version": current.token },
    data: { code: TEST_COURSE.code, name: TEST_COURSE.name, credits: TEST_COURSE.credits, groupId: current.data.groups.find((group) => !group.isHeading)!.id, semester: 1 },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await curriculum(request, id)).data.courses.find((course) => course.code === TEST_COURSE.code)!;
}

test("AD-CURR-03 · Xem danh sách khung chương trình đào tạo", async ({ page }) => {
  await openAdmin(page, PAGE);
  await expect(page.getByRole("heading", { name: "Chương trình đào tạo", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Khung chương trình đào tạo", level: 2 })).toBeVisible();
  const { total } = await adminList(page.request, "curricula");
  expect(total).toBeGreaterThanOrEqual(1);
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  // Danh sách phân trang 10 dòng một trang.
  const shown = await listRows(page).count();
  expect(shown).toBe(Math.min(total, 10));
  await expect(page.getByRole("table")).toContainText(`KHÓA ${SOURCE_COHORT.slice(1)}`);
  await shot(page, "AD-CURR-03-danh-sach");
});

test("AD-CURR-04 · Tìm kiếm khung chương trình đào tạo", async ({ page }) => {
  await openAdmin(page, PAGE);
  const query = `KHÓA ${SOURCE_COHORT.slice(1)}`;
  await page.getByRole("searchbox", { name: "Tìm khung CTĐT" }).fill(query);
  const { total } = await adminList(page.request, "curricula", { q: query });
  expect(total).toBeGreaterThanOrEqual(1);
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  // Tìm không phân biệt hoa thường.
  for (const text of await listRows(page).allInnerTexts()) expect(text.toLowerCase()).toContain(query.toLowerCase());
  await shot(page, "AD-CURR-04-tim-kiem");
});

test("AD-CURR-05 · Lọc khung chương trình đào tạo", async ({ page }) => {
  await openAdmin(page, PAGE);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(SOURCE_COHORT);
  await expect(resultCount(page)).toHaveText("1 kết quả");
  await expect(listRows(page)).toHaveCount(1);
  await expect(listRows(page).first()).toContainText(`KHÓA ${SOURCE_COHORT.slice(1)}`);
  await page.getByRole("combobox", { name: "Trạng thái" }).selectOption({ label: "Đang mở" });
  const open = await adminList(page.request, "curricula", { cohort: SOURCE_COHORT, active: "true" });
  await expect(resultCount(page)).toHaveText(`${open.total} kết quả`);
  await shot(page, "AD-CURR-05-loc");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  const all = await adminList(page.request, "curricula");
  await expect(resultCount(page)).toHaveText(`${all.total} kết quả`);
});

test("AD-CURR-02 · Xem trước khung chương trình đào tạo khi import", async ({ page }) => {
  test.setTimeout(120_000);
  const before = await findByCohort(page.request, "curricula", COHORT);
  const source = await curriculum(page.request, (await findByCohort(page.request, "curricula", SOURCE_COHORT))!.id);
  const { path, buffer } = await cohortWorkbook(page.request, "curricula");
  // Máy chủ đọc tệp: khóa lấy từ tiêu đề (KHÓA 33), học phần giữ nguyên như tệp gốc K31.
  const preview = await page.request.post("/api/admin/curricula/preview", {
    headers: { ...ADMIN_WRITE, "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    data: buffer,
  });
  expect(preview.status()).toBe(200);
  const previewed = (await preview.json()).data as CurriculumData & { admissionYear: number };
  expect(previewed.cohortCode).toBe(COHORT);
  expect(previewed.admissionYear).toBe(2027);
  expect(previewed.courses.length).toBe(source.data.courses.length);

  const dialog = await previewImport(page, path);
  await expect(dialog).toContainText(new RegExp(`Khóa tuyển sinh\\s*${COHORT}`));
  await expect(dialog.getByText(/\d+ cảnh báo cần rà soát/)).toBeVisible();
  // Danh sách học phần đọc được nằm trong phần mở rộng "Xem trước danh sách học phần".
  await expect(dialog.getByText("Xem trước danh sách học phần")).toBeVisible();
  // Chỉ lưu được sau khi xác nhận đã xem các cảnh báo.
  await expect(dialog.getByRole("button", { name: "Lưu khung CTĐT" })).toBeDisabled();
  await shot(page, "AD-CURR-02-xem-truoc");
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Xem trước không lưu gì.
  expect((await findByCohort(page.request, "curricula", COHORT))?.version).toBe(before?.version);
});

test("AD-CURR-01 · Import khung chương trình đào tạo", async ({ page }) => {
  test.setTimeout(120_000);
  const source = await curriculum(page.request, (await findByCohort(page.request, "curricula", SOURCE_COHORT))!.id);
  const { path } = await cohortWorkbook(page.request, "curricula");
  const dialog = await previewImport(page, path);
  await dialog.getByRole("checkbox", { name: /Tôi đã xem các cảnh báo/ }).check();
  await dialog.getByRole("button", { name: "Lưu khung CTĐT" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText(`Đã nhập khung ${COHORT}, gồm ${source.data.courses.length} học phần.`)).toBeVisible();

  const created = await findByCohort(page.request, "curricula", COHORT);
  expect(created, "Khung KHÓA 33 phải có trong danh sách sau khi import").toBeTruthy();
  const saved = await curriculum(page.request, created!.id);
  expect(saved.version).toBe(1);
  expect(saved.isActive).toBe(true);
  expect(saved.data.courses.length).toBe(source.data.courses.length);
  expect(saved.sourceFilename).toBe(FILE_NAMES.curricula);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(COHORT);
  await expect(listRows(page)).toHaveCount(1);
  await shot(page, "AD-CURR-01-import");
});

test("AD-CURR-06 · Xem chi tiết khung chương trình đào tạo", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  const current = await curriculum(page.request, item.id);
  const total = current.data.courses.length;
  await openCohort(page);
  await expect(page.getByText(`Phiên bản ${current.version}`).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Cấu trúc học phần" })).toHaveAttribute("aria-pressed", "true");
  await expect(courseCount(page)).toHaveText(`${total} / ${total} học phần`);
  await expect(page.getByRole("link", { name: "Tải xuống Excel CTĐT" })).toBeVisible();
  await shot(page, "AD-CURR-06-chi-tiet");
  await page.getByRole("button", { name: "Nhóm & điều kiện" }).click();
  await expect(page.getByRole("button", { name: "Nhóm & điều kiện" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Cảnh báo \(\d+\)$/ }).click();
  await expect(page.getByRole("button", { name: /^Cảnh báo \(\d+\)$/ })).toHaveAttribute("aria-pressed", "true");
});

test("AD-CURR-07 · Chỉnh sửa thông tin khung chương trình đào tạo", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  const before = await curriculum(page.request, item.id);
  await openCohort(page);
  await page.getByRole("button", { name: "Chỉnh sửa thông tin khung" }).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa thông tin khung CTĐT" });
  await expect(dialog.getByRole("textbox", { name: "Tên chương trình" })).toHaveValue(before.data.name);
  await expect(dialog.getByRole("spinbutton", { name: "Tổng tín chỉ quy định" })).toHaveValue(String(before.data.totalCredits));
  const notes = "Khung KHÓA 33 do kịch bản kiểm thử tự động tạo (dữ liệu tổng hợp).";
  await dialog.getByRole("textbox", { name: "Ghi chú" }).fill(notes);
  await shot(page, "AD-CURR-07-chinh-sua-thong-tin");
  await dialog.getByRole("button", { name: "Lưu thông tin khung" }).click();
  await expect(dialog).toBeHidden();
  // Mỗi lần lưu tạo một phiên bản mới; bản trước vẫn ở lịch sử.
  await expect.poll(async () => (await curriculum(page.request, item.id)).version).toBe(before.version + 1);
  const after = await curriculum(page.request, item.id);
  expect(after.data.notes).toBe(notes);
  expect(after.data.name).toBe(before.data.name);
  expect(after.history[0]!.note).toBe("Cập nhật thông tin khung");
  await expect(page.getByText(`Phiên bản ${after.version}`).first()).toBeVisible();
});

test("AD-CURR-08 · Khóa / mở khóa khung chương trình đào tạo", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  await openCohort(page);
  await page.getByRole("button", { name: "Khóa khung", exact: true }).click();
  const lock = page.getByRole("dialog", { name: "Khóa khung chương trình đào tạo" });
  await lock.getByRole("button", { name: "Xác nhận khóa" }).click();
  await expect(lock).toBeHidden();
  await expect.poll(async () => (await curriculum(page.request, item.id)).isActive).toBe(false);
  await expect(page.getByText("Đã khóa", { exact: true }).first()).toBeVisible();
  await shot(page, "AD-CURR-08-da-khoa");
  // Khung đã khóa vẫn tra cứu được và mở lại được.
  await page.getByRole("button", { name: "Mở khóa khung", exact: true }).click();
  const unlock = page.getByRole("dialog", { name: "Mở khóa khung chương trình đào tạo" });
  await unlock.getByRole("button", { name: "Xác nhận mở khóa" }).click();
  await expect(unlock).toBeHidden();
  await expect.poll(async () => (await curriculum(page.request, item.id)).isActive).toBe(true);
  await expect(page.getByText("Đang mở", { exact: true }).first()).toBeVisible();
});

test("AD-SUB-01 · Xem danh sách học phần", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  const current = await curriculum(page.request, item.id);
  const total = current.data.courses.length;
  await openCohort(page);
  await expect(courseCount(page)).toHaveText(`${total} / ${total} học phần`);
  // Lọc theo học kỳ: số học phần khớp dữ liệu khung.
  await page.getByRole("combobox", { name: "Học kỳ" }).selectOption({ label: "Học kỳ 1" });
  const first = current.data.courses.filter((course) => course.semester === 1).length;
  await expect(courseCount(page)).toHaveText(`${first} / ${total} học phần`);
  await courseCount(page).scrollIntoViewIfNeeded();
  await shot(page, "AD-SUB-01-danh-sach-hoc-phan");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(courseCount(page)).toHaveText(`${total} / ${total} học phần`);
});

test("AD-SUB-02 · Xem chi tiết học phần", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  const course = (await curriculum(page.request, item.id)).data.courses[0]!;
  await openCohort(page);
  await page.getByRole("searchbox", { name: "Tìm học phần" }).fill(course.code);
  await courseRow(page, course.code).first().getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: course.name });
  await expect(dialog).toContainText(course.code);
  await expect(dialog).toContainText("Mã học phần");
  await expect(dialog.getByRole("heading", { name: "Tiên quyết" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Chỉnh sửa học phần" })).toBeVisible();
  await shot(page, "AD-SUB-02-chi-tiet-hoc-phan");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("AD-SUB-03 · Thêm môn học", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  let before = await curriculum(page.request, item.id);
  if (before.data.courses.some((course) => course.code === TEST_COURSE.code)) {
    // Chạy lại trên cùng lược đồ: bỏ học phần thử còn lại từ lần trước.
    const removed = await page.request.delete(`/api/admin/curricula/${item.id}/courses/${TEST_COURSE.code}`, { headers: { ...ADMIN_WRITE, "x-version": before.token } });
    expect(removed.status()).toBe(200);
    before = await curriculum(page.request, item.id);
  }
  const group = before.data.groups.find((candidate) => !candidate.isHeading)!;
  await openCohort(page);
  await page.getByRole("button", { name: `Thao tác ${group.label}` }).click();
  await page.getByRole("menuitem", { name: "Thêm học phần" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm học phần" });
  await dialog.getByRole("combobox", { name: "Khối kiến thức" }).selectOption({ label: group.label });
  await dialog.getByRole("textbox", { name: /^Mã học phần/ }).fill(TEST_COURSE.code);
  await dialog.getByRole("textbox", { name: "Tên học phần", exact: true }).fill(TEST_COURSE.name);
  await dialog.getByRole("spinbutton", { name: "Số tín chỉ" }).fill(String(TEST_COURSE.credits));
  await dialog.getByRole("combobox", { name: "Học kỳ" }).selectOption({ label: "Học kỳ 1" });
  await shot(page, "AD-SUB-03-them-hoc-phan");
  await dialog.getByRole("button", { name: "Lưu học phần" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await curriculum(page.request, item.id)).data.courses.find((course) => course.code === TEST_COURSE.code)?.name)
    .toBe(TEST_COURSE.name);
  const after = await curriculum(page.request, item.id);
  const added = after.data.courses.find((course) => course.code === TEST_COURSE.code)!;
  expect(added.credits).toBe(TEST_COURSE.credits);
  expect(added.groupId).toBe(group.id);
  expect(after.data.courses.length).toBe(before.data.courses.length + 1);
  expect(after.version).toBe(before.version + 1);
  expect(after.history[0]!.note).toBe(`Thêm học phần ${TEST_COURSE.code}`);
  const total = after.data.courses.length;
  await expect(courseCount(page)).toHaveText(`${total} / ${total} học phần`);
});

test("AD-SUB-04 · Chỉnh sửa môn học", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  const course = await ensureTestCourse(page.request, item.id);
  const before = await curriculum(page.request, item.id);
  await openCohort(page);
  await page.getByRole("searchbox", { name: "Tìm học phần" }).fill(TEST_COURSE.code);
  await courseRow(page, TEST_COURSE.code).getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  await page.getByRole("dialog", { name: course.name }).getByRole("button", { name: "Chỉnh sửa học phần" }).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa học phần" });
  await dialog.getByRole("textbox", { name: "Tên học phần", exact: true }).fill(TEST_COURSE.renamed);
  await dialog.getByRole("spinbutton", { name: "Số tín chỉ" }).fill("3");
  await dialog.getByRole("textbox", { name: "Ghi chú" }).fill("Sửa bởi kịch bản kiểm thử tự động.");
  await dialog.getByRole("textbox", { name: "Tên học phần", exact: true }).scrollIntoViewIfNeeded();
  await shot(page, "AD-SUB-04-chinh-sua-hoc-phan");
  await dialog.getByRole("button", { name: "Lưu học phần" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await curriculum(page.request, item.id)).data.courses.find((candidate) => candidate.code === TEST_COURSE.code)?.name)
    .toBe(TEST_COURSE.renamed);
  const after = await curriculum(page.request, item.id);
  const edited = after.data.courses.find((candidate) => candidate.code === TEST_COURSE.code)!;
  expect(edited.credits).toBe(3);
  expect(edited.notes).toBe("Sửa bởi kịch bản kiểm thử tự động.");
  expect(after.data.courses.length).toBe(before.data.courses.length);
  expect(after.version).toBe(before.version + 1);
  expect(after.history[0]!.note).toBe(`Cập nhật học phần ${TEST_COURSE.code}`);
  await expect(courseRow(page, TEST_COURSE.code)).toContainText(TEST_COURSE.renamed);
});

test("AD-SUB-05 · Xóa môn học", async ({ page }) => {
  test.setTimeout(120_000);
  const item = await ensureCurriculum(page.request);
  const course = await ensureTestCourse(page.request, item.id);
  const before = await curriculum(page.request, item.id);
  await openCohort(page);
  await page.getByRole("searchbox", { name: "Tìm học phần" }).fill(TEST_COURSE.code);
  await courseRow(page, TEST_COURSE.code).getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  await page.getByRole("dialog", { name: course.name }).getByRole("button", { name: "Xóa học phần" }).click();
  const confirm = page.getByRole("dialog", { name: "Xóa học phần khỏi khung" });
  await expect(confirm).toContainText(TEST_COURSE.code);
  await shot(page, "AD-SUB-05-xac-nhan-xoa");
  await confirm.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(confirm).toBeHidden();
  await expect.poll(async () => (await curriculum(page.request, item.id)).data.courses.some((candidate) => candidate.code === TEST_COURSE.code))
    .toBe(false);
  const after = await curriculum(page.request, item.id);
  expect(after.data.courses.length).toBe(before.data.courses.length - 1);
  expect(after.version).toBe(before.version + 1);
  expect(after.history[0]!.note).toBe(`Xóa học phần ${TEST_COURSE.code}`);
  await expect(courseRow(page, TEST_COURSE.code)).toHaveCount(0);
});

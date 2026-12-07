// Kế hoạch đào tạo (AD-PLAN-01…15) ở trang quản trị Kế hoạch đào tạo. Kịch bản import một kế hoạch KHÓA 33 tổng hợp (tệp
// gốc của kế hoạch K31 tải qua API quản trị, đổi tiêu đề sang KHÓA 33 và dời mã học kỳ sang các năm học của khóa 33), kế
// hoạch tự liên kết khung CTĐT KHÓA 33 (do 20-admin-curricula tạo, hoặc import qua API nếu chưa có); mọi chỉnh sửa,
// cập nhật từ Excel và khóa/mở khóa chỉ làm trên kế hoạch này. Số đếm luôn so với API lúc chạy.
import type { APIRequestContext, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  ADMIN_WRITE, COHORT, FILE_NAMES, SOURCE_COHORT, adminList, cohortWorkbook, detail, ensureCurriculum, ensurePlan, findByCohort,
  workbookRows, type PlanData,
} from "../support/workbooks.js";

test.use(signedInAs("admin"));

const PAGE = "ke-hoach";
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const resultCount = (page: Page) => page.getByRole("status").filter({ hasText: /^\d+ kết quả$/ });
const itemCount = (page: Page) => page.getByRole("status").filter({ hasText: /^\d+ \/ \d+ lượt môn$/ });
const listRows = (page: Page) => page.getByRole("table").getByRole("row")
  .filter({ has: page.getByRole("button", { name: "Xem chi tiết", exact: true }) });

const plan = async (request: APIRequestContext, id: string) => detail<PlanData>(request, "plans", id);

/** Mở trang chi tiết kế hoạch của một khóa từ danh sách (lọc theo khóa rồi Xem chi tiết). */
async function openCohort(page: Page, cohort = COHORT) {
  await openAdmin(page, PAGE);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(cohort);
  await expect(resultCount(page)).toHaveText("1 kết quả");
  await listRows(page).first().getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(`KHÓA ${cohort.slice(1)}`) })).toBeVisible();
}

/** Chọn tệp trong hộp thoại import/cập nhật và chờ bản xem trước. */
async function preview(page: Page, dialogName: string, path: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.locator('input[type="file"]').setInputFiles(path);
  await dialog.getByRole("button", { name: "Xem trước", exact: true }).click();
  await expect(dialog.getByRole("heading", { level: 3, name: /KHÓA 33/ })).toBeVisible({ timeout: 60_000 });
  return dialog;
}

/** Dòng học phần của bảng phân bổ (có nút Xem chi tiết). */
const itemRows = (page: Page) => page.getByRole("main").getByRole("row")
  .filter({ has: page.getByRole("button", { name: "Xem chi tiết", exact: true }) });

test("AD-PLAN-03 · Xem danh sách kế hoạch đào tạo", async ({ page }) => {
  await openAdmin(page, PAGE);
  await expect(page.getByRole("heading", { name: "Kế hoạch đào tạo", level: 1 })).toBeVisible();
  const { total } = await adminList(page.request, "plans");
  expect(total).toBeGreaterThanOrEqual(1);
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  expect(await listRows(page).count()).toBe(Math.min(total, 10));
  await expect(page.getByRole("table")).toContainText(`KHÓA ${SOURCE_COHORT.slice(1)}`);
  await shot(page, "AD-PLAN-03-danh-sach");
});

test("AD-PLAN-04 · Tìm kiếm kế hoạch đào tạo", async ({ page }) => {
  await openAdmin(page, PAGE);
  const query = `KHÓA ${SOURCE_COHORT.slice(1)}`;
  await page.getByRole("searchbox", { name: "Tìm kế hoạch" }).fill(query);
  const { total } = await adminList(page.request, "plans", { q: query });
  expect(total).toBeGreaterThanOrEqual(1);
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  // Tìm không phân biệt hoa thường.
  for (const text of await listRows(page).allInnerTexts()) expect(text.toLowerCase()).toContain(query.toLowerCase());
  await shot(page, "AD-PLAN-04-tim-kiem");
});

test("AD-PLAN-05 · Lọc kế hoạch đào tạo", async ({ page }) => {
  await openAdmin(page, PAGE);
  await page.getByRole("combobox", { name: "Khóa học" }).selectOption(SOURCE_COHORT);
  await expect(resultCount(page)).toHaveText("1 kết quả");
  await expect(listRows(page)).toHaveCount(1);
  await page.getByRole("combobox", { name: "Trạng thái" }).selectOption({ label: "Đang mở" });
  const open = await adminList(page.request, "plans", { cohort: SOURCE_COHORT, active: "true" });
  await expect(resultCount(page)).toHaveText(`${open.total} kết quả`);
  await shot(page, "AD-PLAN-05-loc");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  const all = await adminList(page.request, "plans");
  await expect(resultCount(page)).toHaveText(`${all.total} kết quả`);
});

test("AD-PLAN-02 · Xem trước kế hoạch đào tạo khi import", async ({ page }) => {
  test.setTimeout(150_000);
  // Kế hoạch được đối chiếu với khung CTĐT cùng khóa: khung KHÓA 33 phải có trước.
  const linked = await ensureCurriculum(page.request);
  const before = await findByCohort(page.request, "plans", COHORT);
  const source = await plan(page.request, (await findByCohort(page.request, "plans", SOURCE_COHORT))!.id);
  const { path, buffer } = await cohortWorkbook(page.request, "plans");
  const response = await page.request.post("/api/admin/plans/preview", { headers: { ...ADMIN_WRITE, "content-type": XLSX_TYPE }, data: buffer });
  expect(response.status()).toBe(200);
  const previewed = (await response.json()).data as PlanData;
  expect(previewed.cohortCode).toBe(COHORT);
  expect(previewed.items.length).toBe(source.data.items.length);
  expect(previewed.items[0]!.termCode).toBe("HK271");
  expect(previewed.curriculum?.id).toBe(linked.id);

  await openAdmin(page, PAGE);
  await page.getByRole("button", { name: "Import kế hoạch" }).click();
  const dialog = await preview(page, "Import kế hoạch đào tạo", path);
  await expect(dialog).toContainText(new RegExp(`Khóa tuyển sinh\\s*${COHORT}`));
  await expect(dialog).toContainText(new RegExp(`Lượt phân bổ môn\\s*${source.data.items.length}`));
  await expect(dialog).toContainText("Liên kết CTĐT:");
  await expect(dialog.getByRole("status").filter({ hasText: /lượt môn$/ })).toHaveText(`${previewed.items.length} / ${previewed.items.length} lượt môn`);
  await expect(dialog.getByRole("button", { name: "Lưu kế hoạch" })).toBeDisabled();
  await shot(page, "AD-PLAN-02-xem-truoc");
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await findByCohort(page.request, "plans", COHORT))?.version).toBe(before?.version);
});

test("AD-PLAN-01 · Import kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const linked = await ensureCurriculum(page.request);
  const source = await plan(page.request, (await findByCohort(page.request, "plans", SOURCE_COHORT))!.id);
  const { path } = await cohortWorkbook(page.request, "plans");
  await openAdmin(page, PAGE);
  await page.getByRole("button", { name: "Import kế hoạch" }).click();
  const dialog = await preview(page, "Import kế hoạch đào tạo", path);
  await dialog.getByRole("checkbox", { name: /Tôi đã rà soát dữ liệu và các cảnh báo/ }).check();
  await dialog.getByRole("button", { name: "Lưu kế hoạch" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  // Sau khi lưu, trang mở luôn kế hoạch mới.
  await expect(page.getByText("Đã nhập kế hoạch đào tạo.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /KHÓA 33/ })).toBeVisible();

  const created = await findByCohort(page.request, "plans", COHORT);
  expect(created, "Kế hoạch KHÓA 33 phải có trong danh sách sau khi import").toBeTruthy();
  const saved = await plan(page.request, created!.id);
  expect(saved.version).toBe(1);
  expect(saved.isActive).toBe(true);
  expect(saved.data.items.length).toBe(source.data.items.length);
  expect(saved.data.curriculum?.id).toBe(linked.id);
  expect(saved.sourceFilename).toBe(FILE_NAMES.plans);
  await shot(page, "AD-PLAN-01-import");
});

test("AD-PLAN-06 · Xem chi tiết kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const current = await plan(page.request, item.id);
  const total = current.data.items.length;
  await openCohort(page);
  await expect(page.getByText(`Phiên bản ${current.version}`).first()).toBeVisible();
  await expect(page.getByText("Đang mở", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: current.data.curriculum!.name })).toBeVisible();
  await expect(page.getByRole("button", { name: "Phân bổ học phần" })).toHaveAttribute("aria-pressed", "true");
  await expect(itemCount(page)).toHaveText(`${total} / ${total} lượt môn`);
  const first = current.data.items[0]!;
  await expect(page.getByRole("main")).toContainText(`Năm ${first.studyYear} · Học kỳ ${first.semester}`);
  await shot(page, "AD-PLAN-06-chi-tiet");
});

test("AD-PLAN-07 · Xem chi tiết học phần trong kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const first = (await plan(page.request, item.id)).data.items[0]!;
  await openCohort(page);
  await itemRows(page).filter({ hasText: first.code }).first().getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${first.code} · ${first.name}` });
  await expect(dialog).toContainText("Phân bổ");
  await expect(dialog).toContainText(first.termCode);
  await expect(dialog.getByRole("heading", { name: "Điều kiện tiên quyết" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Chỉnh sửa phân bổ" })).toBeVisible();
  await shot(page, "AD-PLAN-07-chi-tiet-hoc-phan");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("AD-PLAN-08 · Tìm kiếm học phần trong kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const items = (await plan(page.request, item.id)).data.items;
  const query = "Anh văn";
  const named = items.filter((candidate) => candidate.name.toLowerCase().includes(query.toLowerCase())).length;
  expect(named).toBeGreaterThan(0);
  await openCohort(page);
  await page.getByRole("main").getByRole("searchbox", { name: "Tìm học phần" }).fill(query);
  await expect(itemCount(page)).not.toHaveText(`${items.length} / ${items.length} lượt môn`);
  const shown = Number((await itemCount(page).textContent())!.split(" / ")[0]);
  expect(shown).toBeGreaterThanOrEqual(named);
  expect(shown).toBeLessThan(items.length);
  for (const text of await itemRows(page).allInnerTexts()) expect(text).toMatch(/Anh văn/i);
  await itemCount(page).scrollIntoViewIfNeeded();
  await shot(page, "AD-PLAN-08-tim-hoc-phan");
});

test("AD-PLAN-09 · Lọc học phần trong kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const items = (await plan(page.request, item.id)).data.items;
  const first = items[0]!;
  const inTerm = items.filter((candidate) => candidate.termCode === first.termCode).length;
  await openCohort(page);
  await page.getByRole("combobox", { name: "Năm / Học kỳ" }).selectOption({ label: `Năm ${first.studyYear} · HK ${first.semester} · ${first.termCode}` });
  await expect(itemCount(page)).toHaveText(`${inTerm} / ${items.length} lượt môn`);
  await itemCount(page).scrollIntoViewIfNeeded();
  await shot(page, "AD-PLAN-09-loc-hoc-phan");
  // Lọc theo nhóm môn / chuyên ngành (lựa chọn đầu tiên sau "Tất cả nhóm").
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  const group = page.getByRole("combobox", { name: "Nhóm / Chuyên ngành" });
  await group.selectOption({ index: 1 });
  await expect(itemCount(page)).not.toHaveText(`${items.length} / ${items.length} lượt môn`);
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(itemCount(page)).toHaveText(`${items.length} / ${items.length} lượt môn`);
});

test("AD-PLAN-10 · Chỉnh sửa thông tin kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const before = await plan(page.request, item.id);
  await openCohort(page);
  await page.getByRole("button", { name: "Chỉnh sửa thông tin kế hoạch" }).click();
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa thông tin kế hoạch" });
  await expect(dialog.getByRole("textbox", { name: "Tên kế hoạch" })).toHaveValue(before.data.name);
  await expect(dialog.getByRole("spinbutton", { name: "Tổng tín chỉ kế hoạch" })).toHaveValue(String(before.data.totalCredits));
  const notes = "Kế hoạch KHÓA 33 do kịch bản kiểm thử tự động tạo (dữ liệu tổng hợp).";
  await dialog.getByRole("textbox", { name: "Ghi chú" }).fill(notes);
  await shot(page, "AD-PLAN-10-chinh-sua-thong-tin");
  await dialog.getByRole("button", { name: "Lưu thông tin kế hoạch" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await plan(page.request, item.id)).version).toBe(before.version + 1);
  const after = await plan(page.request, item.id);
  expect(after.data.notes).toBe(notes);
  expect(after.history[0]!.note).toBe("Cập nhật thông tin kế hoạch");
  await expect(page.getByText("Đã lưu thay đổi. Dữ liệu và phiên bản trước được giữ nguyên.")).toBeVisible();
  await expect(page.getByText(notes)).toBeVisible();
});

test("AD-PLAN-11 · Chỉnh sửa phân bổ học phần trong kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const before = await plan(page.request, item.id);
  // Dời môn đầu tiên của học kỳ 1 năm 1 sang học kỳ 2 cùng năm.
  const target = before.data.items.find((candidate) => candidate.studyYear === 1 && candidate.semester === 1)!;
  const next = before.data.items.find((candidate) => candidate.studyYear === 1 && candidate.semester === 2)!;
  await openCohort(page);
  await itemRows(page).filter({ hasText: target.code }).first().getByRole("button", { name: "Xem chi tiết", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${target.code} · ${target.name}` });
  await dialog.getByRole("button", { name: "Chỉnh sửa phân bổ" }).click();
  await dialog.getByRole("combobox", { name: "Năm / Học kỳ" }).selectOption({ label: `Năm 1 · Học kỳ 2 · ${next.termCode}` });
  await dialog.getByRole("textbox", { name: "Ghi chú" }).fill("Dời sang học kỳ 2 bởi kịch bản kiểm thử tự động.");
  await dialog.getByRole("combobox", { name: "Năm / Học kỳ" }).scrollIntoViewIfNeeded();
  await shot(page, "AD-PLAN-11-chinh-sua-phan-bo");
  await dialog.getByRole("button", { name: "Lưu phân bổ" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await plan(page.request, item.id)).data.items.find((candidate) => candidate.id === target.id)?.termCode)
    .toBe(next.termCode);
  const after = await plan(page.request, item.id);
  const moved = after.data.items.find((candidate) => candidate.id === target.id)!;
  expect(moved.semester).toBe(2);
  expect(moved.notes).toBe("Dời sang học kỳ 2 bởi kịch bản kiểm thử tự động.");
  expect(after.data.items.length).toBe(before.data.items.length);
  expect(after.version).toBe(before.version + 1);
  expect(after.history[0]!.note).toMatch(/^Cập nhật phân bổ /);
  // Lịch sử phiên bản phải ghi mã học phần như trang Chương trình đào tạo. Lần chạy 07/12/2026 thấy mã dòng nội bộ
  // ("Cập nhật phân bổ row-9"): lỗi ghi trong báo cáo kiểm thử, kiểm tra mềm để các bước còn lại vẫn chạy.
  expect.soft(after.history[0]!.note, "lịch sử phiên bản ghi mã học phần").toBe(`Cập nhật phân bổ ${target.code}`);
});

test("AD-PLAN-12 · Cập nhật kế hoạch đào tạo từ Excel", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  const before = await plan(page.request, item.id);
  const { path } = await cohortWorkbook(page.request, "plans");
  await openCohort(page);
  await page.getByRole("button", { name: "Cập nhật KHĐT từ Excel" }).click();
  const dialog = await preview(page, "Cập nhật KHĐT từ Excel", path);
  await expect(dialog).toContainText(`Thay toàn bộ phân bổ của ${COHORT}`);
  await dialog.getByRole("checkbox", { name: /Tôi đã rà soát dữ liệu và các cảnh báo/ }).check();
  await shot(page, "AD-PLAN-12-cap-nhat-tu-excel");
  await dialog.getByRole("button", { name: "Lưu kế hoạch" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect.poll(async () => (await plan(page.request, item.id)).version).toBe(before.version + 1);
  const after = await plan(page.request, item.id);
  expect(after.history[0]!.note).toBe("Cập nhật từ Excel");
  expect(after.sourceFilename).toBe(FILE_NAMES.plans);
  // Tệp thay toàn bộ phân bổ: môn AD-PLAN-11 đã dời trở về học kỳ ghi trong tệp (HK271, học kỳ 1 năm 1 của khóa 33).
  expect(after.data.items.length).toBe(before.data.items.length);
  expect(after.data.items[0]!.termCode).toBe("HK271");
});

test("AD-PLAN-13 · Xem lịch sử phiên bản kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  let current = await plan(page.request, item.id);
  if (current.history.length < 2) {
    // Kế hoạch mới import chỉ có một phiên bản: lưu lại thông tin để có phiên bản thứ hai.
    const response = await page.request.patch(`/api/admin/plans/${item.id}`, {
      headers: { ...ADMIN_WRITE, "x-version": current.token },
      data: { name: current.data.name, totalCredits: current.data.totalCredits, notes: current.data.notes },
    });
    expect(response.status()).toBe(200);
    current = await plan(page.request, item.id);
  }
  await openCohort(page);
  await page.getByRole("button", { name: "Lịch sử phiên bản" }).click();
  await expect(page.getByRole("heading", { name: "Lịch sử cập nhật", level: 3 })).toBeVisible();
  await expect(page.getByText(`Phiên bản ${current.version} · Hiện hành`)).toBeVisible();
  const views = page.getByRole("button", { name: "Xem phiên bản" });
  await expect(views).toHaveCount(current.history.length);
  await views.first().scrollIntoViewIfNeeded();
  await shot(page, "AD-PLAN-13-lich-su");
  // Mở bản đầu tiên (cuối danh sách): trang hiện bản lưu lịch sử, không còn nút chỉnh sửa.
  await views.last().click();
  await expect(page.getByText("Phiên bản 1 · Bản lưu lịch sử")).toBeVisible();
  await expect(page.getByRole("button", { name: "Chỉnh sửa thông tin kế hoạch" })).toHaveCount(0);
});

test("AD-PLAN-14 · Tải xuống tệp Excel nguồn của kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  await ensurePlan(page.request);
  await openCohort(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Tải xuống Excel KHĐT" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
  const rows = workbookRows(readFileSync((await file.path())!));
  expect(rows.flat().join(" ")).toMatch(/KẾ HOẠCH ĐÀO TẠO.*KHÓA 33/);
  await shot(page, "AD-PLAN-14-tai-xuong");
});

test("AD-PLAN-15 · Khóa/ mở khóa kế hoạch đào tạo", async ({ page }) => {
  test.setTimeout(150_000);
  const item = await ensurePlan(page.request);
  await openCohort(page);
  await page.getByRole("button", { name: "Khóa kế hoạch", exact: true }).click();
  const lock = page.getByRole("dialog", { name: "Khóa kế hoạch đào tạo" });
  await lock.getByRole("button", { name: "Xác nhận khóa" }).click();
  await expect(lock).toBeHidden();
  await expect.poll(async () => (await plan(page.request, item.id)).isActive).toBe(false);
  await expect(page.getByText("Đã khóa", { exact: true }).first()).toBeVisible();
  await shot(page, "AD-PLAN-15-da-khoa");
  await page.getByRole("button", { name: "Mở khóa kế hoạch", exact: true }).click();
  const unlock = page.getByRole("dialog", { name: "Mở khóa kế hoạch đào tạo" });
  await unlock.getByRole("button", { name: "Xác nhận mở khóa" }).click();
  await expect(unlock).toBeHidden();
  await expect.poll(async () => (await plan(page.request, item.id)).isActive).toBe(true);
  await expect(page.getByText("Đang mở", { exact: true }).first()).toBeVisible();
});

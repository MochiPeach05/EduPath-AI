// Kỹ năng dùng chung (AD-SKILL-01…06) trên trang Quản trị › Kỹ năng: thêm, xem danh sách, tìm kiếm, xem chi tiết,
// chỉnh sửa và xóa. Tên kỹ năng giữ tiếng Anh như danh mục. Kịch bản chỉ sửa, xóa kỹ năng do chính nó tạo; số đếm so với API
// ngay lúc chạy.
import type { Page } from "@playwright/test";
import { expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  SKILLS_API, bodyRows, confirmedDelete, expectAdvisorReadOnly, items, pageCount, resultCount, rowAction, rowWithMenu, writeHeaders,
  type CatalogSkill,
} from "../support/admin-careers.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const NAME = "Mutation testing";
const DESCRIPTION = "Kỹ năng tạm do kịch bản kiểm thử tự động tạo: đánh giá bộ kiểm thử bằng cách cố ý gây lỗi trong mã nguồn.";
const RENAMED = "Mutation analysis";
const NEW_DESCRIPTION = "Kỹ năng tạm đã được kịch bản kiểm thử tự động chỉnh sửa.";
/** Kỹ năng đang liên kết với vị trí nghề nghiệp trong danh mục sao chép: không xóa được. */
const USED = "SQL";

const menuOf = (name: string) => `Thao tác với kỹ năng ${name}`;
const skillNamed = async (page: Page, name: string) => (await items<CatalogSkill>(page.request, SKILLS_API)).find((skill) => skill.name === name);
const countHeading = (page: Page, count: number) => page.getByRole("heading", { name: `Kỹ năng dùng chung ${count}`, level: 2, exact: true });
const search = (page: Page) => page.getByRole("searchbox", { name: "Tìm kỹ năng" });

async function openSkills(page: Page) {
  await openAdmin(page, "ky-nang");
  await expect(page.getByRole("heading", { name: "Kỹ năng", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
}

test("AD-SKILL-04 · Thêm kỹ năng", async ({ page }) => {
  const before = await items<CatalogSkill>(page.request, SKILLS_API);
  expect(before.some((skill) => skill.name === NAME)).toBeFalsy();
  await openSkills(page);
  await page.getByRole("button", { name: "Thêm kỹ năng" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm kỹ năng" });
  const name = dialog.getByRole("textbox", { name: "Tên kỹ năng" });
  // Tên trùng kỹ năng đã có (không phân biệt hoa thường, bỏ khoảng trắng thừa) bị máy chủ từ chối, hộp thoại báo lỗi.
  await name.fill("  sql ");
  await dialog.getByRole("button", { name: "Lưu kỹ năng" }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Tên kỹ năng đã tồn tại. Hãy dùng tên khác." })).toBeVisible();
  expect((await items<CatalogSkill>(page.request, SKILLS_API)).length).toBe(before.length);
  // Kỹ năng mới, tên tiếng Anh.
  await name.fill(NAME);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(DESCRIPTION);
  await shot(page, "AD-SKILL-04-them-ky-nang");
  await dialog.getByRole("button", { name: "Lưu kỹ năng" }).click();
  await expect(dialog).toBeHidden();
  const created = await skillNamed(page, NAME);
  expect(created).toBeTruthy();
  expect(created!.description).toBe(DESCRIPTION);
  expect(created!.careerCount).toBe(0);
  expect(created!.assessmentCount).toBe(0);
  await expect(countHeading(page, before.length + 1)).toBeVisible();
});

test("AD-SKILL-01 · Xem danh sách kỹ năng", async ({ page, browser }) => {
  const all = await items<CatalogSkill>(page.request, SKILLS_API);
  await openSkills(page);
  await expect(countHeading(page, all.length)).toBeVisible();
  const table = page.getByRole("table");
  for (const column of ["STT", "Tên kỹ năng", "Mô tả", "Thao tác"]) {
    await expect(table.getByRole("columnheader", { name: column, exact: true })).toBeVisible();
  }
  await expect(bodyRows(page)).toHaveCount(Math.min(all.length, 10));
  await expect(bodyRows(page).first()).toContainText(all[0]!.name);
  await expect(resultCount(page)).toHaveText(`${all.length} kết quả`);
  await expect(page.getByText(`Trang 1 / ${pageCount(all.length)}`)).toBeVisible();
  await shot(page, "AD-SKILL-01-danh-sach-ky-nang");
  // Chuyển trang: trang 2 bắt đầu từ kỹ năng thứ 11.
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(page.getByText(`Trang 2 / ${pageCount(all.length)}`)).toBeVisible();
  await expect(bodyRows(page).first()).toContainText(all[10]!.name);
  // Sắp xếp theo tên kỹ năng giảm dần (bấm hai lần): về trang 1, dòng đầu là kỹ năng cuối bảng chữ cái.
  const sortName = table.getByRole("button", { name: "Tên kỹ năng", exact: true });
  await sortName.click();
  await expect(table.getByRole("columnheader", { name: "Tên kỹ năng" })).toHaveAttribute("aria-sort", "ascending");
  await sortName.click();
  await expect(table.getByRole("columnheader", { name: "Tên kỹ năng" })).toHaveAttribute("aria-sort", "descending");
  await expect(page.getByText(`Trang 1 / ${pageCount(all.length)}`)).toBeVisible();
  // Cố vấn học tập: chỉ xem.
  await expectAdvisorReadOnly(browser, "ky-nang", "Thêm kỹ năng", menuOf(all[0]!.name));
});

test("AD-SKILL-03 · Tìm kiếm kỹ năng", async ({ page }) => {
  await openSkills(page);
  // Tìm theo tên (không phân biệt hoa thường) và theo mô tả; kết quả do máy chủ lọc, khớp với API.
  await search(page).fill("mutation");
  await expect(countHeading(page, 1)).toBeVisible();
  await expect(rowWithMenu(page, menuOf(NAME))).toBeVisible();
  await shot(page, "AD-SKILL-03-tim-ky-nang");
  await search(page).fill("cố ý gây lỗi");
  await expect(rowWithMenu(page, menuOf(NAME))).toBeVisible();
  const sql = await items<CatalogSkill>(page.request, SKILLS_API, { q: "sql" });
  await search(page).fill("sql");
  await expect(countHeading(page, sql.length)).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(Math.min(sql.length, 10));
  await search(page).fill("không có kỹ năng nào như thế này");
  await expect(countHeading(page, 0)).toBeVisible();
  await expect(page.getByText("Không có kỹ năng phù hợp.")).toBeVisible();
});

test("AD-SKILL-02 · Xem chi tiết kỹ năng", async ({ page }) => {
  await openSkills(page);
  await search(page).fill(NAME);
  await rowAction(page, menuOf(NAME), "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: "Chi tiết kỹ năng" });
  await expect(dialog.getByRole("term")).toHaveText(["Tên kỹ năng", "Mô tả"]);
  await expect(dialog.getByRole("definition")).toHaveText([NAME, DESCRIPTION]);
  await expect(dialog.getByRole("button", { name: "Chỉnh sửa kỹ năng" })).toBeVisible();
  await shot(page, "AD-SKILL-02-chi-tiet-ky-nang");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("AD-SKILL-05 · Chỉnh sửa kỹ năng", async ({ page }) => {
  const created = (await skillNamed(page, NAME))!;
  await openSkills(page);
  await search(page).fill(NAME);
  await rowAction(page, menuOf(NAME), "Chỉnh sửa kỹ năng");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa kỹ năng" });
  const name = dialog.getByRole("textbox", { name: "Tên kỹ năng" });
  await expect(name).toHaveValue(NAME);
  // Chưa đổi gì thì chưa lưu được.
  const save = dialog.getByRole("button", { name: "Lưu kỹ năng" });
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute("title", "Chưa có thay đổi để lưu");
  await expect(dialog).toContainText("Đổi tên kỹ năng sẽ cập nhật tên trong mục Vị trí nghề nghiệp và mục Quản lý năng lực");
  await name.fill(RENAMED);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(NEW_DESCRIPTION);
  await expect(save).toBeEnabled();
  await shot(page, "AD-SKILL-05-sua-ky-nang");
  await save.click();
  await expect(dialog).toBeHidden();
  await search(page).fill(RENAMED);
  await expect(rowWithMenu(page, menuOf(RENAMED))).toContainText(NEW_DESCRIPTION);
  const updated = (await skillNamed(page, RENAMED))!;
  expect(updated.id).toBe(created.id);
  expect(updated.version).not.toBe(created.version);
  expect(await skillNamed(page, NAME)).toBeUndefined();
  // Lưu đè bằng phiên bản cũ bị từ chối.
  const stale = await page.request.patch(`${SKILLS_API}/${created.id}`, { headers: writeHeaders(created.version), data: { name: NAME, description: "" } });
  expect(stale.status()).toBe(409);
});

test("AD-SKILL-06 · Xóa kỹ năng", async ({ page }) => {
  const used = (await skillNamed(page, USED))!;
  expect(used.careerCount).toBeGreaterThan(0);
  await openSkills(page);
  // Kỹ năng còn liên kết với vị trí nghề nghiệp: hộp thoại hướng dẫn gỡ liên kết trước, không cho xác nhận; máy chủ cũng từ chối.
  await search(page).fill(USED);
  await rowAction(page, menuOf(USED), "Xóa kỹ năng");
  let dialog = page.getByRole("dialog", { name: "Xóa kỹ năng" });
  await expect(dialog).toContainText(`Kỹ năng đang liên kết với ${used.careerCount} vị trí nghề nghiệp.`);
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa" })).toBeDisabled();
  await shot(page, "AD-SKILL-06-ky-nang-dang-dung");
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
  const refused = await confirmedDelete(page.request, `${SKILLS_API}/${used.id}`, used.version);
  expect(refused.status()).toBe(409);
  expect((await refused.json()).error).toBe("skill_in_use");
  expect(await skillNamed(page, USED)).toBeTruthy();

  // Kỹ năng do kịch bản tạo, chưa được dùng: xóa được.
  const before = await items<CatalogSkill>(page.request, SKILLS_API);
  await search(page).fill(RENAMED);
  await rowAction(page, menuOf(RENAMED), "Xóa kỹ năng");
  dialog = page.getByRole("dialog", { name: "Xóa kỹ năng" });
  await expect(dialog).toContainText("Kỹ năng sẽ được xóa khỏi danh sách lựa chọn.");
  await shot(page, "AD-SKILL-06-xoa-ky-nang");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Không có kỹ năng phù hợp.")).toBeVisible();
  const after = await items<CatalogSkill>(page.request, SKILLS_API);
  expect(after.length).toBe(before.length - 1);
  expect(after.some((skill) => skill.name === RENAMED)).toBeFalsy();
});

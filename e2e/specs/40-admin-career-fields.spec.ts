// Lĩnh vực nghề nghiệp (AD-FIELD-01…06) trên trang Quản trị › Lĩnh vực: thêm, xem danh sách, tìm kiếm, xem chi tiết,
// chỉnh sửa và xóa. Kịch bản tạo một lĩnh vực riêng và chỉ sửa, xóa lĩnh vực đó; mọi số đếm được so với API ngay lúc chạy
// vì các kịch bản chạy trước có thể đã thêm dữ liệu vào cùng môi trường.
import type { Page } from "@playwright/test";
import { expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  FIELDS_API, bodyRows, confirmedDelete, expectAdvisorReadOnly, items, pageCount, resultCount, rowAction, rowWithMenu, writeHeaders,
  type CareerField,
} from "../support/admin-careers.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const NAME = "Kiểm thử lĩnh vực E2E-40";
const DESCRIPTION = "Lĩnh vực tạm do kịch bản kiểm thử tự động tạo để kiểm tra chức năng quản lý lĩnh vực.";
const RENAMED = "Đảm bảo chất lượng E2E-40";
const NEW_DESCRIPTION = "Lĩnh vực tạm đã được kịch bản kiểm thử tự động chỉnh sửa.";
/** Lĩnh vực đang có vị trí nghề nghiệp trong danh mục sao chép: không xóa được. */
const USED = "Phát triển phần mềm";

const menuOf = (name: string) => `Thao tác với lĩnh vực ${name}`;
const fieldNamed = async (page: Page, name: string) => (await items<CareerField>(page.request, FIELDS_API)).find((field) => field.name === name);
const countHeading = (page: Page, count: number) => page.getByRole("heading", { name: `Lĩnh vực nghề nghiệp ${count}`, level: 2, exact: true });
const search = (page: Page) => page.getByRole("searchbox", { name: "Tìm lĩnh vực" });

async function openFields(page: Page) {
  await openAdmin(page, "linh-vuc-nghe-nghiep");
  await expect(page.getByRole("heading", { name: "Lĩnh vực", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
}

test("AD-FIELD-04 · Thêm lĩnh vực nghề nghiệp", async ({ page }) => {
  const before = await items<CareerField>(page.request, FIELDS_API);
  expect(before.some((field) => field.name === NAME)).toBeFalsy();
  await openFields(page);
  await page.getByRole("button", { name: "Thêm lĩnh vực" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm lĩnh vực nghề nghiệp" });
  await expect(dialog).toContainText("Số thứ tự được cấp tự động khi lưu.");
  // Tên lĩnh vực là trường bắt buộc: lưu khi còn trống bị chặn ngay trên biểu mẫu, không gửi gì lên máy chủ.
  const name = dialog.getByRole("textbox", { name: "Tên lĩnh vực" });
  await dialog.getByRole("button", { name: "Lưu lĩnh vực" }).click();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(dialog).toBeVisible();
  await name.fill(NAME);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(DESCRIPTION);
  await shot(page, "AD-FIELD-04-them-linh-vuc");
  await dialog.getByRole("button", { name: "Lưu lĩnh vực" }).click();
  await expect(dialog).toBeHidden();
  // Số thứ tự do cơ sở dữ liệu cấp, nối tiếp các lĩnh vực đã có; lĩnh vực mới chưa có vị trí nào.
  const created = await fieldNamed(page, NAME);
  expect(created).toBeTruthy();
  expect(created!.description).toBe(DESCRIPTION);
  expect(created!.positionCount).toBe(0);
  expect(Number(created!.code)).toBeGreaterThan(Math.max(...before.map((field) => Number(field.code))));
  await expect(countHeading(page, before.length + 1)).toBeVisible();
});

test("AD-FIELD-01 · Xem danh sách lĩnh vực nghề nghiệp", async ({ page, browser }) => {
  const all = await items<CareerField>(page.request, FIELDS_API);
  await openFields(page);
  await expect(countHeading(page, all.length)).toBeVisible();
  const table = page.getByRole("table");
  for (const column of ["STT", "Tên lĩnh vực", "Mô tả", "Thao tác"]) {
    await expect(table.getByRole("columnheader", { name: column, exact: true })).toBeVisible();
  }
  // 10 dòng một trang, theo số thứ tự; mỗi dòng có số thứ tự, tên, mô tả (hoặc "Chưa bổ sung") và menu Thao tác.
  await expect(bodyRows(page)).toHaveCount(Math.min(all.length, 10));
  await expect(resultCount(page)).toHaveText(`${all.length} kết quả`);
  await expect(page.getByText(`Trang 1 / ${pageCount(all.length)}`)).toBeVisible();
  const first = all[0]!;
  await expect(bodyRows(page).first()).toContainText(first.code);
  await expect(bodyRows(page).first()).toContainText(first.name);
  // Sắp xếp theo tên lĩnh vực.
  await table.getByRole("button", { name: "Tên lĩnh vực", exact: true }).click();
  await expect(table.getByRole("columnheader", { name: "Tên lĩnh vực" })).toHaveAttribute("aria-sort", "ascending");
  await shot(page, "AD-FIELD-01-danh-sach-linh-vuc");
  // Cố vấn học tập: chỉ xem.
  await expectAdvisorReadOnly(browser, "linh-vuc-nghe-nghiep", "Thêm lĩnh vực", menuOf(first.name));
});

test("AD-FIELD-03 · Tìm kiếm lĩnh vực nghề nghiệp", async ({ page }) => {
  const created = (await fieldNamed(page, NAME))!;
  await openFields(page);
  // Tìm theo tên, không phân biệt hoa thường.
  await search(page).fill("kiểm thử lĩnh vực e2e-40");
  await expect(countHeading(page, 1)).toBeVisible();
  await expect(rowWithMenu(page, menuOf(NAME))).toBeVisible();
  await shot(page, "AD-FIELD-03-tim-linh-vuc");
  // Tìm theo số thứ tự.
  await search(page).fill(created.code);
  await expect(rowWithMenu(page, menuOf(NAME))).toBeVisible();
  // Không có lĩnh vực phù hợp.
  await search(page).fill("không có lĩnh vực nào như thế này");
  await expect(countHeading(page, 0)).toBeVisible();
  await expect(page.getByText("Không có lĩnh vực phù hợp.")).toBeVisible();
});

test("AD-FIELD-02 · Xem chi tiết lĩnh vực nghề nghiệp", async ({ page }) => {
  const created = (await fieldNamed(page, NAME))!;
  await openFields(page);
  await search(page).fill(NAME);
  await rowAction(page, menuOf(NAME), "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: "Chi tiết lĩnh vực nghề nghiệp" });
  await expect(dialog.getByRole("term")).toHaveText(["Số thứ tự", "Tên lĩnh vực", "Mô tả"]);
  await expect(dialog.getByRole("definition")).toHaveText([created.code, NAME, DESCRIPTION]);
  await expect(dialog.getByRole("button", { name: "Chỉnh sửa lĩnh vực" })).toBeVisible();
  await shot(page, "AD-FIELD-02-chi-tiet-linh-vuc");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
});

test("AD-FIELD-05 · Chỉnh sửa lĩnh vực nghề nghiệp", async ({ page }) => {
  const created = (await fieldNamed(page, NAME))!;
  await openFields(page);
  await search(page).fill("E2E-40");
  await rowAction(page, menuOf(NAME), "Chỉnh sửa lĩnh vực");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa lĩnh vực nghề nghiệp" });
  await expect(dialog).toContainText(`Số thứ tự: ${created.code}`);
  const name = dialog.getByRole("textbox", { name: "Tên lĩnh vực" });
  await expect(name).toHaveValue(NAME);
  await name.fill(RENAMED);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(NEW_DESCRIPTION);
  await shot(page, "AD-FIELD-05-sua-linh-vuc");
  await dialog.getByRole("button", { name: "Lưu lĩnh vực" }).click();
  await expect(dialog).toBeHidden();
  await expect(rowWithMenu(page, menuOf(RENAMED))).toContainText(NEW_DESCRIPTION);
  // Cùng lĩnh vực, giữ số thứ tự, phiên bản mới.
  const updated = (await fieldNamed(page, RENAMED))!;
  expect(updated.id).toBe(created.id);
  expect(updated.code).toBe(created.code);
  expect(updated.description).toBe(NEW_DESCRIPTION);
  expect(updated.version).not.toBe(created.version);
  // Lưu đè bằng phiên bản cũ (người khác đã sửa trước) bị từ chối.
  const stale = await page.request.patch(`${FIELDS_API}/${created.id}`, { headers: writeHeaders(created.version), data: { name: NAME, description: "" } });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).error).toBe("field_changed");
});

test("AD-FIELD-06 · Xóa lĩnh vực nghề nghiệp", async ({ page }) => {
  const used = (await fieldNamed(page, USED))!;
  expect(used.positionCount).toBeGreaterThan(0);
  await openFields(page);
  // Lĩnh vực còn vị trí nghề nghiệp: hộp thoại giải thích và không cho xác nhận; máy chủ cũng từ chối.
  await search(page).fill(USED);
  await rowAction(page, menuOf(USED), "Xóa lĩnh vực");
  let dialog = page.getByRole("dialog", { name: "Xóa lĩnh vực nghề nghiệp" });
  await expect(dialog).toContainText(`Lĩnh vực đang có ${used.positionCount} vị trí nghề nghiệp.`);
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa" })).toBeDisabled();
  await shot(page, "AD-FIELD-06-linh-vuc-dang-dung");
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
  const refused = await confirmedDelete(page.request, `${FIELDS_API}/${used.id}`, used.version);
  expect(refused.status()).toBe(409);
  expect((await refused.json()).error).toBe("field_in_use");
  expect(await fieldNamed(page, USED)).toBeTruthy();

  // Lĩnh vực do kịch bản tạo (chưa có vị trí): xóa được.
  const before = await items<CareerField>(page.request, FIELDS_API);
  await search(page).fill(RENAMED);
  await rowAction(page, menuOf(RENAMED), "Xóa lĩnh vực");
  dialog = page.getByRole("dialog", { name: "Xóa lĩnh vực nghề nghiệp" });
  await expect(dialog).toContainText(RENAMED);
  await expect(dialog).toContainText("Lĩnh vực sẽ được xóa khỏi danh mục lựa chọn.");
  await shot(page, "AD-FIELD-06-xoa-linh-vuc");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Không có lĩnh vực phù hợp.")).toBeVisible();
  const after = await items<CareerField>(page.request, FIELDS_API);
  expect(after.length).toBe(before.length - 1);
  expect(after.some((field) => field.name === RENAMED)).toBeFalsy();
});

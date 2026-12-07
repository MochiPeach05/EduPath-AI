// Nhóm năng lực (AD-COMP-01…07) ở trang quản trị /quantri/nhom-nang-luc: xem danh sách, xem chi tiết, tìm kiếm, lọc, thêm,
// chỉnh sửa và xóa. Kịch bản tạo một nhóm "Kiểm thử E2E …" của riêng mình và xóa nó ở cuối tệp; các nhóm có sẵn (Chuyên
// môn, Kiến thức nền tảng, Kỹ năng mềm) chỉ được đọc. Mỗi bước kiểm tra cả giao diện lẫn API /api/admin/competencies/groups.
import type { APIRequestContext, Page } from "@playwright/test";
import { apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const API = "/api/admin/competencies/groups";
const NAME = "Kiểm thử E2E nhóm năng lực";
const EDITED = "Kiểm thử E2E nhóm năng lực (đã sửa)";
type Group = { id: string; name: string; description: string; isActive: boolean; skillCount: number; version: string };
type GroupDetail = Group & { skills: { id: string; name: string }[]; history: unknown[] };

const groups = async (request: APIRequestContext): Promise<Group[]> => (await (await request.get(API)).json()).items;
const groupNamed = async (request: APIRequestContext, name: string) => (await groups(request)).find((group) => group.name === name);
const table = (page: Page) => page.getByRole("region", { name: "Bảng nhóm năng lực" });
const bodyRows = (page: Page) => table(page).getByRole("rowgroup").last().getByRole("row");
const rowOf = (page: Page, name: string) => bodyRows(page).filter({ has: page.getByRole("button", { name, exact: true }) });

/** Tìm đúng nhóm (danh sách có thể sang trang 2 khi các kịch bản khác thêm nhóm) rồi chọn một mục trong menu Thao tác. */
async function rowAction(page: Page, name: string, item: string) {
  await page.getByRole("textbox", { name: "Tìm nhóm năng lực" }).fill(name);
  await page.getByRole("button", { name: `Thao tác với nhóm ${name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

// Nhóm kiểm thử không được ở lại cơ sở dữ liệu dùng chung, kể cả khi một bước giữa chừng thất bại.
test.afterAll(async ({ playwright }) => {
  const api = await apiAs(playwright, "admin");
  for (const group of await groups(api)) {
    if (group.name.startsWith(NAME) && group.skillCount === 0) {
      await api.delete(`${API}/${group.id}`, { headers: { "x-version": group.version }, data: { confirmed: true } });
    }
  }
  await api.dispose();
});

test("AD-COMP-01 · Xem danh sách nhóm năng lực", async ({ page, browser }) => {
  await openAdmin(page, "nhom-nang-luc");
  await expect(page.getByRole("heading", { name: "Nhóm năng lực", level: 1 })).toBeVisible();
  const header = table(page).getByRole("row").first();
  for (const column of ["STT", "Nhóm năng lực", "Mô tả", "Số kỹ năng", "Trạng thái", "Thao tác"]) {
    await expect(header.getByRole("columnheader", { name: column })).toBeVisible();
  }
  const items = await groups(page.request);
  expect(items.length).toBeGreaterThanOrEqual(3);
  await expect(bodyRows(page)).toHaveCount(Math.min(items.length, 10));
  // Mỗi dòng ghi số kỹ năng và trạng thái của nhóm đúng như API trả về.
  for (const group of items.filter((item) => ["Chuyên môn", "Kiến thức nền tảng", "Kỹ năng mềm"].includes(item.name))) {
    const row = rowOf(page, group.name);
    await expect(row.getByRole("cell").nth(3)).toHaveText(String(group.skillCount));
    await expect(row).toContainText(group.isActive ? "Đang sử dụng" : "Ngừng sử dụng");
  }
  await shot(page, "AD-COMP-01-danh-sach-nhom");

  // Cố vấn học tập xem được danh sách nhưng chỉ có "Xem chi tiết", không có thêm, sửa hay xóa.
  const context = await browser.newContext(signedInAs("cvht"));
  const advisor = await context.newPage();
  await openAdmin(advisor, "nhom-nang-luc");
  await expect(table(advisor)).toBeVisible();
  await expect(advisor.getByRole("button", { name: "Thêm nhóm năng lực" })).toHaveCount(0);
  await advisor.getByRole("button", { name: "Thao tác với nhóm Chuyên môn", exact: true }).click();
  await expect(advisor.getByRole("menuitem")).toHaveText(["Xem chi tiết"]);
  await context.close();
});

test("AD-COMP-05 · Thêm nhóm năng lực", async ({ page }) => {
  const before = await groups(page.request);
  await openAdmin(page, "nhom-nang-luc");
  await page.getByRole("button", { name: "Thêm nhóm năng lực" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm nhóm năng lực" });
  const name = dialog.getByRole("textbox", { name: "Tên nhóm năng lực" });
  // Tên trùng một nhóm có sẵn bị từ chối, hộp thoại vẫn mở để sửa.
  await name.fill("Chuyên môn");
  await dialog.getByRole("button", { name: "Lưu nhóm năng lực" }).click();
  await expect(dialog).toContainText("Tên nhóm đã tồn tại. Hãy dùng tên khác.");
  expect(await groups(page.request)).toHaveLength(before.length);

  await name.fill(NAME);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill("Nhóm tạm thời do kịch bản kiểm thử tự động tạo rồi xóa.");
  await expect(dialog.getByRole("checkbox", { name: "Đang sử dụng" })).toBeChecked();
  await shot(page, "AD-COMP-05-them-nhom");
  await dialog.getByRole("button", { name: "Lưu nhóm năng lực" }).click();
  await expect(dialog).toBeHidden();

  const created = await groupNamed(page.request, NAME);
  expect(created).toMatchObject({ isActive: true, skillCount: 0, description: "Nhóm tạm thời do kịch bản kiểm thử tự động tạo rồi xóa." });
  expect(await groups(page.request)).toHaveLength(before.length + 1);
  await page.getByRole("textbox", { name: "Tìm nhóm năng lực" }).fill(NAME);
  await expect(rowOf(page, NAME)).toContainText("Đang sử dụng");
  await expect(rowOf(page, NAME).getByRole("cell").nth(3)).toHaveText("0");
});

test("AD-COMP-06 · Chỉnh sửa nhóm năng lực", async ({ page }) => {
  const before = (await groupNamed(page.request, NAME))!;
  await openAdmin(page, "nhom-nang-luc");
  await rowAction(page, NAME, "Chỉnh sửa nhóm năng lực");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa nhóm năng lực" });
  const name = dialog.getByRole("textbox", { name: "Tên nhóm năng lực" });
  await expect(name).toHaveValue(NAME);
  await name.fill(EDITED);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill("Nhóm tạm thời của kiểm thử tự động, đã chuyển sang ngừng sử dụng.");
  await dialog.getByRole("checkbox", { name: "Đang sử dụng" }).uncheck();
  await shot(page, "AD-COMP-06-chinh-sua-nhom");
  await dialog.getByRole("button", { name: "Lưu nhóm năng lực" }).click();
  await expect(dialog).toBeHidden();

  const after = (await groupNamed(page.request, EDITED))!;
  expect(after).toMatchObject({ id: before.id, isActive: false, description: "Nhóm tạm thời của kiểm thử tự động, đã chuyển sang ngừng sử dụng." });
  expect(after.version).not.toBe(before.version);
  expect(await groupNamed(page.request, NAME)).toBeUndefined();
  await page.getByRole("textbox", { name: "Tìm nhóm năng lực" }).fill(EDITED);
  await expect(rowOf(page, EDITED)).toContainText("Ngừng sử dụng");
});

test("AD-COMP-04 · Lọc nhóm năng lực", async ({ page }) => {
  await openAdmin(page, "nhom-nang-luc");
  const status = page.getByRole("combobox", { name: "Trạng thái" });
  const items = await groups(page.request);
  // Ngừng sử dụng: chỉ các nhóm ngừng sử dụng, trong đó có nhóm kiểm thử vừa chuyển trạng thái.
  await status.selectOption({ label: "Ngừng sử dụng" });
  await expect(rowOf(page, EDITED)).toBeVisible();
  const inactive = items.filter((group) => !group.isActive);
  await expect(bodyRows(page)).toHaveCount(Math.min(inactive.length, 10));
  for (const row of await bodyRows(page).all()) await expect(row).toContainText("Ngừng sử dụng");
  await shot(page, "AD-COMP-04-loc-nhom");
  // Đang sử dụng: các nhóm có sẵn, không còn nhóm kiểm thử.
  await status.selectOption({ label: "Đang sử dụng" });
  await expect(rowOf(page, "Chuyên môn")).toBeVisible();
  await expect(table(page).getByRole("button", { name: EDITED, exact: true })).toHaveCount(0);
  await expect(bodyRows(page)).toHaveCount(Math.min(items.length - inactive.length, 10));
  // Xóa bộ lọc trả lại toàn bộ danh sách.
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(status).toHaveValue("");
  await expect(bodyRows(page)).toHaveCount(Math.min(items.length, 10));
});

test("AD-COMP-03 · Tìm kiếm nhóm năng lực", async ({ page }) => {
  await openAdmin(page, "nhom-nang-luc");
  const search = page.getByRole("textbox", { name: "Tìm nhóm năng lực" });
  // Không phân biệt hoa thường và dấu tiếng Việt.
  await search.fill("e2e NHOM nang luc");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(rowOf(page, EDITED)).toBeVisible();
  await shot(page, "AD-COMP-03-tim-nhom");
  // Tìm theo mô tả của nhóm.
  await search.fill("đã chuyển sang ngừng sử dụng");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(rowOf(page, EDITED)).toBeVisible();
  // Không có nhóm nào khớp.
  await search.fill("không có nhóm nào tên như thế này");
  await expect(page.getByText("Không có nhóm năng lực phù hợp.")).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(0);
});

test("AD-COMP-02 · Xem chi tiết nhóm năng lực", async ({ page }) => {
  const specialist = (await groupNamed(page.request, "Chuyên môn"))!;
  const detail = await (await page.request.get(`${API}/${specialist.id}`)).json() as GroupDetail;
  await openAdmin(page, "nhom-nang-luc");
  await page.getByRole("textbox", { name: "Tìm nhóm năng lực" }).fill("Chuyên môn");
  await table(page).getByRole("button", { name: "Chuyên môn", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Chi tiết nhóm năng lực — Chuyên môn" });
  await expect(dialog.getByRole("definition").first()).toHaveText("Chuyên môn");
  await expect(dialog.getByRole("definition").nth(2)).toHaveText(String(detail.skills.length));
  await expect(dialog.getByRole("heading", { name: "Kỹ năng thuộc nhóm" })).toBeVisible();
  const skills = dialog.getByRole("region", { name: "Các kỹ năng thuộc nhóm" });
  await expect(skills.getByRole("rowgroup").last().getByRole("row")).toHaveCount(Math.min(detail.skills.length, 10));
  await expect(skills).toContainText(detail.skills[0]!.name);
  await expect(dialog.getByRole("heading", { name: "Lịch sử thay đổi" })).toBeVisible();
  await shot(page, "AD-COMP-02-chi-tiet-nhom");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Nhóm kiểm thử (mở từ menu Thao tác): chưa có kỹ năng; lịch sử ghi lần thêm và lần sửa, kèm thông tin lúc thay đổi.
  await rowAction(page, EDITED, "Xem chi tiết");
  const own = page.getByRole("dialog", { name: `Chi tiết nhóm năng lực — ${EDITED}` });
  await expect(own).toContainText("Chưa có kỹ năng thuộc nhóm này.");
  await expect(own.getByRole("listitem")).toHaveCount(2);
  await expect(own.getByRole("listitem").first()).toContainText("Thông tin tại thời điểm thay đổi");
});

test("AD-COMP-07 · Xóa nhóm năng lực", async ({ page }) => {
  await openAdmin(page, "nhom-nang-luc");
  // Nhóm còn kỹ năng không xóa được: hộp thoại chỉ cảnh báo, không có nút xác nhận.
  await rowAction(page, "Kỹ năng mềm", "Xóa nhóm năng lực");
  const blocked = page.getByRole("dialog", { name: "Xóa nhóm năng lực" });
  await expect(blocked.getByRole("alert")).toContainText("Hãy chuyển các kỹ năng sang nhóm khác");
  await expect(blocked.getByRole("button", { name: /Xác nhận xóa/ })).toHaveCount(0);
  await blocked.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(blocked).toBeHidden();

  // Nhóm kiểm thử (không còn kỹ năng): phải đánh dấu xác nhận rồi mới xóa được.
  const target = (await groupNamed(page.request, EDITED))!;
  await rowAction(page, EDITED, "Xóa nhóm năng lực");
  const dialog = page.getByRole("dialog", { name: "Xóa nhóm năng lực" });
  await expect(dialog).toContainText(`Xóa nhóm ${EDITED} khỏi danh mục?`);
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "Tôi xác nhận xóa nhóm năng lực này." }).check();
  await shot(page, "AD-COMP-07-xoa-nhom");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Không có nhóm năng lực phù hợp.")).toBeVisible();
  expect(await groupNamed(page.request, EDITED)).toBeUndefined();
  expect((await page.request.get(`${API}/${target.id}`)).status()).toBe(404);
  // Ba nhóm có sẵn vẫn còn nguyên.
  for (const name of ["Chuyên môn", "Kiến thức nền tảng", "Kỹ năng mềm"]) expect(await groupNamed(page.request, name)).toBeDefined();
});

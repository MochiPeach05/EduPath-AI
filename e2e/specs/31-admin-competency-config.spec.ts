// Cấu hình năng lực (AD-CMP-01…07) ở trang quản trị /quantri/cau-hinh-nang-luc: mỗi cấu hình gồm một kỹ năng, một hoặc
// nhiều nhóm năng lực, phạm vi đánh giá và trạng thái. Kịch bản thêm một kỹ năng của riêng mình, "E2E testing (kiểm thử
// đầu cuối)" (tên tiếng Anh, chữ viết tắt kèm nghĩa tiếng Việt trong ngoặc), sửa, lọc, tìm rồi xóa nó; cuối tệp xóa luôn kỹ
// năng chung tương ứng trong danh mục Kỹ năng (Quản lý nghề nghiệp). Các kỹ năng có sẵn chỉ được đọc; thử xóa một kỹ năng
// đang được môn học áp dụng thì máy chủ phải từ chối.
import type { APIRequestContext, Page } from "@playwright/test";
import { apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const API = "/api/admin/competencies/skills";
const NAME = "E2E testing (kiểm thử đầu cuối)";
const DESCRIPTION = "Kỹ năng tạm thời do kịch bản kiểm thử tự động tạo rồi xóa.";
const SCOPE = "Viết và chạy kịch bản E2E trên trình duyệt cho các chức năng chính của hệ thống.";
const EDITED_SCOPE = "Viết, chạy và đọc kết quả kịch bản E2E trên trình duyệt; đã chuyển sang ngừng sử dụng.";
/** Kỹ năng có sẵn dùng để đọc chi tiết và để thử xóa khi đang được áp dụng (không bao giờ bị xóa thật). */
const IN_USE = "Git";

type Skill = {
  id: string; name: string; description: string; scope: string; isActive: boolean; version: string;
  groups: { id: string; name: string; isActive: boolean }[]; courseCount: number; careerCount: number;
};
type SkillDetail = Skill & { contributions: { courseId: string; courseCode: string; weight: number; status: string }[] };

const skills = async (request: APIRequestContext, query = ""): Promise<Skill[]> => (await (await request.get(`${API}${query}`)).json()).items;
const skillNamed = async (request: APIRequestContext, name: string) => (await skills(request, `?q=${encodeURIComponent(name)}`)).find((skill) => skill.name === name);
const groupId = async (request: APIRequestContext, name: string) =>
  ((await (await request.get("/api/admin/competencies/groups")).json()).items as { id: string; name: string }[]).find((group) => group.name === name)!.id;
const table = (page: Page) => page.getByRole("region", { name: "Bảng cấu hình năng lực" });
const bodyRows = (page: Page) => table(page).getByRole("rowgroup").last().getByRole("row");
const rowOf = (page: Page, name: string) => bodyRows(page).filter({ has: page.getByRole("button", { name, exact: true }) });

/** Tìm đúng kỹ năng rồi chọn một mục trong menu Thao tác của dòng. */
async function rowAction(page: Page, name: string, item: string) {
  await page.getByRole("textbox", { name: "Tìm kỹ năng" }).fill(name);
  await page.getByRole("button", { name: `Thao tác với kỹ năng ${name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

// Không để lại cấu hình năng lực hay kỹ năng chung của kịch bản trong cơ sở dữ liệu dùng chung, kể cả khi một bước thất bại.
test.afterAll(async ({ playwright }) => {
  const api = await apiAs(playwright, "admin");
  const profile = await skillNamed(api, NAME);
  if (profile) await api.delete(`${API}/${profile.id}`, { headers: { "x-version": profile.version }, data: { confirmed: true } });
  const catalog = (await (await api.get(`/api/admin/careers/skills?q=${encodeURIComponent(NAME)}`)).json()).items as { id: string; name: string; version: string }[];
  for (const skill of catalog.filter((item) => item.name === NAME)) {
    const removed = await api.delete(`/api/admin/careers/skills/${skill.id}`, { headers: { "x-version": skill.version }, data: { confirmed: true } });
    expect(removed.status(), "kỹ năng chung của kịch bản được xóa khỏi danh mục Kỹ năng").toBe(200);
  }
  await api.dispose();
});

test("AD-CMP-01 · Xem danh sách cấu hình năng lực", async ({ page, browser }) => {
  await openAdmin(page, "cau-hinh-nang-luc");
  await expect(page.getByRole("heading", { name: "Cấu hình năng lực", level: 1 })).toBeVisible();
  const header = table(page).getByRole("row").first();
  for (const column of ["STT", "Kỹ năng", "Nhóm năng lực", "Phạm vi", "Trạng thái", "Liên kết", "Thao tác"]) {
    await expect(header.getByRole("columnheader", { name: column })).toBeVisible();
  }
  const items = await skills(page.request);
  expect(items.length).toBeGreaterThan(10);
  // Mười dòng một trang; mỗi dòng ghi số môn học và vị trí nghề nghiệp liên kết như API trả về.
  await expect(bodyRows(page)).toHaveCount(10);
  const firstName = (await bodyRows(page).first().getByRole("button").first().textContent())!.trim();
  const shown = items.find((skill) => skill.name === firstName)!;
  expect(shown, "dòng đầu tiên là một kỹ năng của API").toBeDefined();
  await expect(rowOf(page, shown.name)).toContainText(`${shown.courseCount} môn học`);
  await expect(rowOf(page, shown.name)).toContainText(`${shown.careerCount} vị trí nghề nghiệp`);
  await page.getByRole("button", { name: "Sau" }).click();
  await expect(bodyRows(page)).toHaveCount(Math.min(items.length - 10, 10));
  await shot(page, "AD-CMP-01-danh-sach-cau-hinh");

  // Cố vấn học tập chỉ xem: không có nút thêm, menu Thao tác chỉ có "Xem chi tiết".
  const context = await browser.newContext(signedInAs("cvht"));
  const advisor = await context.newPage();
  await openAdmin(advisor, "cau-hinh-nang-luc");
  await expect(table(advisor)).toBeVisible();
  await expect(advisor.getByRole("button", { name: "Thêm cấu hình năng lực" })).toHaveCount(0);
  await advisor.getByRole("textbox", { name: "Tìm kỹ năng" }).fill(IN_USE);
  await advisor.getByRole("button", { name: `Thao tác với kỹ năng ${IN_USE}`, exact: true }).click();
  await expect(advisor.getByRole("menuitem")).toHaveText(["Xem chi tiết"]);
  await context.close();
});

test("AD-CMP-05 · Thêm cấu hình năng lực", async ({ page }) => {
  const before = (await skills(page.request)).length;
  await openAdmin(page, "cau-hinh-nang-luc");
  await page.getByRole("button", { name: "Thêm cấu hình năng lực" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm cấu hình năng lực" });
  const name = dialog.getByRole("textbox", { name: "Tên kỹ năng" });
  // Một kỹ năng đã có cấu hình năng lực không thêm lần nữa: hộp thoại báo ngay và khóa nút lưu.
  await name.fill(IN_USE.toLowerCase());
  await expect(dialog.getByRole("alert").filter({ hasText: "đã có cấu hình năng lực" })).toContainText(`Kỹ năng “${IN_USE}” đã có cấu hình năng lực.`);
  await expect(dialog.getByRole("button", { name: "Lưu cấu hình năng lực" })).toBeDisabled();

  await name.fill(NAME);
  await dialog.getByRole("textbox", { name: /^Mô tả kỹ năng chung/ }).fill(DESCRIPTION);
  // Nhóm đầu tiên đang sử dụng được chọn sẵn; chọn thêm Kỹ năng mềm (một kỹ năng có thể thuộc nhiều nhóm).
  const groups = dialog.getByRole("group", { name: "Nhóm năng lực" });
  await expect(groups.getByRole("checkbox", { name: "Chuyên môn" })).toBeChecked();
  await groups.getByRole("checkbox", { name: "Kỹ năng mềm" }).check();
  await dialog.getByRole("textbox", { name: /^Phạm vi đánh giá/ }).fill(SCOPE);
  await expect(dialog.getByRole("checkbox", { name: "Đang sử dụng trong đánh giá năng lực" })).toBeChecked();
  await shot(page, "AD-CMP-05-them-cau-hinh");
  await dialog.getByRole("button", { name: "Lưu cấu hình năng lực" }).click();
  await expect(dialog).toBeHidden();

  const created = (await skillNamed(page.request, NAME))!;
  expect(created).toMatchObject({ description: DESCRIPTION, scope: SCOPE, isActive: true, courseCount: 0, careerCount: 0 });
  expect(created.groups.map((group) => group.name)).toEqual(["Chuyên môn", "Kỹ năng mềm"]);
  expect(await skills(page.request)).toHaveLength(before + 1);
  await page.getByRole("textbox", { name: "Tìm kỹ năng" }).fill(NAME);
  await expect(rowOf(page, NAME)).toContainText("Chuyên môn, Kỹ năng mềm");
  await expect(rowOf(page, NAME)).toContainText("0 môn học");
});

test("AD-CMP-03 · Tìm kiếm cấu hình năng lực", async ({ page }) => {
  await openAdmin(page, "cau-hinh-nang-luc");
  const search = page.getByRole("textbox", { name: "Tìm kỹ năng" });
  // Theo tên, không phân biệt hoa thường.
  await search.fill("e2e TESTING");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(rowOf(page, NAME)).toBeVisible();
  await shot(page, "AD-CMP-03-tim-cau-hinh");
  // Theo phạm vi đánh giá.
  await search.fill("kịch bản E2E trên trình duyệt");
  await expect(rowOf(page, NAME)).toBeVisible();
  expect((await skills(page.request, `?q=${encodeURIComponent("kịch bản E2E trên trình duyệt")}`)).map((skill) => skill.name)).toEqual([NAME]);
  // Theo tên một kỹ năng có sẵn.
  await search.fill(IN_USE);
  await expect(rowOf(page, IN_USE)).toBeVisible();
  // Không có kỹ năng nào khớp.
  await search.fill("không có kỹ năng nào tên như thế này");
  await expect(page.getByText("Không có kỹ năng phù hợp.")).toBeVisible();
});

test("AD-CMP-06 · Chỉnh sửa cấu hình năng lực", async ({ page }) => {
  const before = (await skillNamed(page.request, NAME))!;
  await openAdmin(page, "cau-hinh-nang-luc");
  await rowAction(page, NAME, "Chỉnh sửa cấu hình năng lực");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa cấu hình năng lực" });
  await expect(dialog.getByRole("textbox", { name: "Tên kỹ năng" })).toHaveValue(NAME);
  // Bỏ nhóm Chuyên môn (giữ Kỹ năng mềm), đổi phạm vi đánh giá và chuyển sang ngừng sử dụng.
  await dialog.getByRole("group", { name: "Nhóm năng lực" }).getByRole("checkbox", { name: "Chuyên môn" }).uncheck();
  await dialog.getByRole("textbox", { name: /^Phạm vi đánh giá/ }).fill(EDITED_SCOPE);
  await dialog.getByRole("checkbox", { name: "Đang sử dụng trong đánh giá năng lực" }).uncheck();
  await shot(page, "AD-CMP-06-chinh-sua-cau-hinh");
  await dialog.getByRole("button", { name: "Lưu cấu hình năng lực" }).click();
  await expect(dialog).toBeHidden();

  const after = (await skillNamed(page.request, NAME))!;
  expect(after).toMatchObject({ id: before.id, scope: EDITED_SCOPE, isActive: false });
  expect(after.groups.map((group) => group.name)).toEqual(["Kỹ năng mềm"]);
  expect(after.version).not.toBe(before.version);
  await expect(rowOf(page, NAME)).toContainText("Ngừng sử dụng");
  await expect(rowOf(page, NAME).getByRole("cell").nth(2)).toHaveText("Kỹ năng mềm");
});

test("AD-CMP-04 · Lọc cấu hình năng lực", async ({ page }) => {
  const soft = await groupId(page.request, "Kỹ năng mềm");
  await openAdmin(page, "cau-hinh-nang-luc");
  const group = page.getByRole("combobox", { name: "Nhóm năng lực" });
  const status = page.getByRole("combobox", { name: "Trạng thái" });
  // Theo nhóm: chỉ kỹ năng của Kỹ năng mềm, có cả kỹ năng kiểm thử.
  await group.selectOption({ label: "Kỹ năng mềm" });
  const softSkills = await skills(page.request, `?groupId=${soft}`);
  expect(softSkills.map((skill) => skill.name)).toContain(NAME);
  await expect(bodyRows(page)).toHaveCount(Math.min(softSkills.length, 10));
  for (const row of await bodyRows(page).all()) await expect(row.getByRole("cell").nth(2)).toContainText("Kỹ năng mềm");
  // Thêm điều kiện trạng thái: chỉ còn các kỹ năng ngừng sử dụng của nhóm.
  await status.selectOption({ label: "Ngừng sử dụng" });
  const inactive = await skills(page.request, `?groupId=${soft}&active=false`);
  expect(inactive.map((skill) => skill.name)).toContain(NAME);
  await expect(bodyRows(page)).toHaveCount(Math.min(inactive.length, 10));
  await expect(rowOf(page, NAME)).toContainText("Ngừng sử dụng");
  await shot(page, "AD-CMP-04-loc-cau-hinh");
  // Xóa bộ lọc.
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(group).toHaveValue("");
  await expect(status).toHaveValue("");
  await expect(bodyRows(page)).toHaveCount(10);
});

test("AD-CMP-02 · Xem chi tiết cấu hình năng lực", async ({ page }) => {
  const inUse = (await skillNamed(page.request, IN_USE))!;
  const detail = await (await page.request.get(`${API}/${inUse.id}`)).json() as SkillDetail;
  await openAdmin(page, "cau-hinh-nang-luc");
  await page.getByRole("textbox", { name: "Tìm kỹ năng" }).fill(IN_USE);
  await table(page).getByRole("button", { name: IN_USE, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Chi tiết cấu hình năng lực — ${IN_USE}` });
  await expect(dialog.getByRole("definition").first()).toHaveText(IN_USE);
  await expect(dialog).toContainText(`${detail.careerCount} vị trí nghề nghiệp`);
  await expect(dialog.getByRole("heading", { name: "Môn học liên kết và đóng góp" })).toBeVisible();
  expect(detail.contributions.length).toBeGreaterThan(0);
  const contributions = dialog.getByRole("region", { name: "Môn học đóng góp vào năng lực" });
  await expect(contributions.getByRole("rowgroup").last().getByRole("row")).toHaveCount(Math.min(detail.contributions.length, 10));
  await expect(contributions).toContainText(detail.contributions[0]!.courseCode);
  await expect(dialog.getByRole("heading", { name: "Lịch sử thay đổi" })).toBeVisible();
  await shot(page, "AD-CMP-02-chi-tiet-cau-hinh");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();

  // Kỹ năng kiểm thử: chưa có môn học liên kết; lịch sử ghi lần thêm và lần sửa.
  await rowAction(page, NAME, "Xem chi tiết");
  const own = page.getByRole("dialog", { name: `Chi tiết cấu hình năng lực — ${NAME}` });
  await expect(own).toContainText("Chưa có môn học liên kết với cấu hình năng lực này.");
  await expect(own).toContainText(EDITED_SCOPE);
  await expect(own.getByRole("listitem")).toHaveCount(2);
});

test("AD-CMP-07 · Xóa cấu hình năng lực", async ({ page }) => {
  await openAdmin(page, "cau-hinh-nang-luc");
  // Kỹ năng đang được một môn áp dụng: máy chủ từ chối xóa, kỹ năng còn nguyên.
  const inUse = (await skillNamed(page.request, IN_USE))!;
  const detail = await (await page.request.get(`${API}/${inUse.id}`)).json() as SkillDetail;
  // Điều kiện an toàn: chỉ thử khi chắc chắn có môn đang áp dụng kỹ năng này (máy chủ sẽ từ chối).
  expect(detail.contributions.some((item) => item.status === "active")).toBeTruthy();
  await rowAction(page, IN_USE, "Xóa cấu hình năng lực");
  const refused = page.getByRole("dialog", { name: "Xóa cấu hình năng lực" });
  await refused.getByRole("checkbox", { name: "Tôi xác nhận xóa cấu hình năng lực này." }).check();
  await refused.getByRole("button", { name: "Xác nhận xóa" }).click();
  // (Biểu mẫu còn một vùng thông báo trống cho trình đọc màn hình, nên lọc theo nội dung lỗi.)
  await expect(refused.getByRole("alert").filter({ hasText: "Kỹ năng đang được dùng" }))
    .toHaveText("Kỹ năng đang được dùng trong cấu hình kỹ năng môn học đang áp dụng. Hãy xóa liên kết của kỹ năng này trước.");
  await refused.getByRole("button", { name: "Hủy" }).click();
  await expect(refused).toBeHidden();
  expect(await skillNamed(page.request, IN_USE)).toBeDefined();

  // Kỹ năng kiểm thử: xóa sau khi đánh dấu xác nhận.
  const own = (await skillNamed(page.request, NAME))!;
  await rowAction(page, NAME, "Xóa cấu hình năng lực");
  const dialog = page.getByRole("dialog", { name: "Xóa cấu hình năng lực" });
  await expect(dialog).toContainText(NAME);
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "Tôi xác nhận xóa cấu hình năng lực này." }).check();
  await shot(page, "AD-CMP-07-xoa-cau-hinh");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Không có kỹ năng phù hợp.")).toBeVisible();
  expect(await skillNamed(page.request, NAME)).toBeUndefined();
  expect((await page.request.get(`${API}/${own.id}`)).status()).toBe(404);
});

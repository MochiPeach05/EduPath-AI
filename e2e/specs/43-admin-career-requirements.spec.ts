// Yêu cầu và liên kết kỹ năng của vị trí nghề nghiệp (AD-REQ-01…10) ở màn hình "Tạo liên kết kỹ năng" của trang Quản trị ›
// Vị trí nghề nghiệp: liên kết kỹ năng thủ công và bằng AI (máy AI của lần chạy với mô hình giả lập), xem chi tiết, xem trọng
// số học phần theo chương trình đào tạo, tìm kiếm, lọc, chỉnh sửa và xóa. Kịch bản tạo qua API một vị trí "Kiểm thử …" riêng
// cùng một "yêu cầu khác" (không gắn kỹ năng, loại yêu cầu giao diện chỉ sửa và xóa), rồi dọn sạch khi xong; các vị trí sao
// chép mà kịch bản sinh viên dùng không bị đụng tới.
import type { Page } from "@playwright/test";
import { apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  CAREERS_API, FIELDS_API, REQUIREMENTS_API, bodyRows, confirmedDelete, items, rowAction, rowWithMenu,
  type Career, type CareerField, type Requirement,
} from "../support/admin-careers.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const FIELD = "Kiểm thử & Chất lượng";
const CAREER = {
  nameVi: "Kiểm thử viên liên kết kỹ năng E2E-43",
  nameEn: "E2E Skill Link Tester",
  description: "Vị trí tạm do kịch bản kiểm thử tự động tạo để kiểm tra yêu cầu và liên kết kỹ năng.",
};
/** Kỹ năng trong danh mục có học phần giảng dạy (có trọng số học phần trong chương trình đào tạo). */
const SKILL = "Cấu trúc dữ liệu";
const SKILL_DESCRIPTION = "Dùng cấu trúc dữ liệu phù hợp khi viết công cụ và dữ liệu kiểm thử.";
const SKILL_DESCRIPTION_EDITED = "Chọn cấu trúc dữ liệu phù hợp để sinh dữ liệu kiểm thử lớn và đo hiệu năng.";
const OTHER = { title: "Có kinh nghiệm thực tập kiểm thử phần mềm", description: "Yêu cầu khác, không gắn với kỹ năng trong danh mục." };
const OTHER_EDITED = { title: "Có ít nhất 3 tháng thực tập kiểm thử phần mềm", description: "Yêu cầu khác đã được kịch bản kiểm thử tự động chỉnh sửa." };

type Revision = { revisionId: string; cohortCode: string; name: string; version: number; isCurrent: boolean };
type Weights = { revisionId: string; revisions: Revision[]; items: { skillId: string; courseCode: string; courseName: string; weight: number }[] };
/** Nhãn chương trình đào tạo và tỷ lệ như trang hiển thị (CareerCourseWeights.tsx, competency-types.ts). */
const revisionLabel = (item: Revision) => `${item.cohortCode} · ${item.name} · Phiên bản ${item.version}${item.isCurrent ? " (hiện hành)" : ""}`;
const percentage = (weight: number) => `${Number((weight * 100).toFixed(6)).toLocaleString("vi-VN", { maximumFractionDigits: 6 })}%`;

let careerId = "";
const requirementsOf = (page: Page, query: Record<string, string> = {}) =>
  items<Requirement>(page.request, REQUIREMENTS_API, { careerPositionId: careerId, ...query });
const menuOf = (title: string) => `Thao tác với yêu cầu ${title}`;

test.beforeAll(async ({ playwright }) => {
  const api = await apiAs(playwright, "admin");
  const fields = (await (await api.get(FIELDS_API)).json()).items as CareerField[];
  const field = fields.find((item) => item.name === FIELD)!;
  const created = await api.post(CAREERS_API, { data: { ...CAREER, category: field.code } });
  expect(created.status()).toBe(201);
  careerId = ((await created.json()) as Career).id;
  const other = await api.post(REQUIREMENTS_API, { data: { careerPositionId: careerId, ...OTHER, skillId: null, skillName: "", isRequired: false } });
  expect(other.status()).toBe(201);
  await api.dispose();
});

test.afterAll(async ({ playwright }) => {
  if (!careerId) return;
  const api = await apiAs(playwright, "admin");
  const left = (await (await api.get(`${REQUIREMENTS_API}?careerPositionId=${careerId}`)).json()).items as Requirement[];
  for (const item of left) await confirmedDelete(api, `${REQUIREMENTS_API}/${item.id}`, item.version);
  const career = await api.get(`${CAREERS_API}/${careerId}`);
  if (career.ok()) await confirmedDelete(api, `${CAREERS_API}/${careerId}`, ((await career.json()) as Career).version);
  await api.dispose();
});

/** Trang Vị trí nghề nghiệp → menu Thao tác của vị trí → "Tạo liên kết kỹ năng". */
async function openLinks(page: Page) {
  await openAdmin(page, "vi-tri-nghe-nghiep");
  await page.getByRole("textbox", { name: "Tìm vị trí" }).fill(CAREER.nameVi);
  await rowAction(page, `Thao tác với ${CAREER.nameVi}`, "Tạo liên kết kỹ năng");
  await expect(page.getByRole("heading", { name: "Liên kết kỹ năng", level: 2 })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Vị trí nghề nghiệp" })).toHaveValue(careerId);
  await expect(page.getByRole("heading", { name: "Yêu cầu và kỹ năng", level: 3 })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
}

test("AD-REQ-03 · Tạo liên kết kỹ năng với nghề nghiệp (Thủ công)", async ({ page }) => {
  const skill = (await items<{ id: string; name: string }>(page.request, `${REQUIREMENTS_API}/skills`)).find((item) => item.name === SKILL)!;
  const before = await requirementsOf(page);
  await openLinks(page);
  await expect(bodyRows(page)).toHaveCount(before.length);
  await page.getByRole("button", { name: "Tạo liên kết kỹ năng (Thủ công)" }).click();
  const dialog = page.getByRole("dialog", { name: "Tạo liên kết kỹ năng với vị trí nghề nghiệp" });
  await expect(dialog).toContainText(CAREER.nameVi);
  await expect(dialog.getByRole("region", { name: "Kỹ năng đã liên kết" })).toContainText("Chưa có kỹ năng nào");
  const select = dialog.getByRole("combobox", { name: "Kỹ năng liên kết" });
  await expect(select).toBeEnabled();
  // Chưa chọn kỹ năng thì chưa lưu được.
  await dialog.getByRole("button", { name: "Lưu liên kết kỹ năng" }).click();
  await expect(select).toHaveAttribute("aria-invalid", "true");
  await select.selectOption({ label: SKILL });
  // Nội dung yêu cầu tự điền theo tên kỹ năng; mặc định là yêu cầu ưu tiên.
  await expect(dialog.getByRole("textbox", { name: "Nội dung yêu cầu" })).toHaveValue(SKILL);
  await expect(dialog.getByRole("combobox", { name: "Tính chất" })).toHaveValue("preferred");
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(SKILL_DESCRIPTION);
  await shot(page, "AD-REQ-03-lien-ket-thu-cong");
  await dialog.getByRole("button", { name: "Lưu liên kết kỹ năng" }).click();
  await expect(dialog).toBeHidden();
  const row = rowWithMenu(page, menuOf(SKILL));
  await expect(row).toContainText(SKILL_DESCRIPTION);
  await expect(row).toContainText("Ưu tiên");
  const after = await requirementsOf(page);
  expect(after.length).toBe(before.length + 1);
  const link = after.find((item) => item.skillId === skill.id)!;
  expect(link.title).toBe(SKILL);
  expect(link.description).toBe(SKILL_DESCRIPTION);
  expect(link.isRequired).toBe(false);
  // Danh sách kỹ năng của vị trí (cột Kỹ năng liên kết, tìm kiếm) cập nhật theo liên kết.
  expect(((await (await page.request.get(`${CAREERS_API}/${careerId}`)).json()) as Career).skills).toEqual([SKILL]);

  // Liên kết lại kỹ năng đã có bị chặn ngay trên biểu mẫu.
  await page.getByRole("button", { name: "Tạo liên kết kỹ năng (Thủ công)" }).click();
  await expect(dialog.getByRole("region", { name: "Kỹ năng đã liên kết" })).toContainText(SKILL);
  await expect(select).toBeEnabled();
  await select.selectOption({ label: `${SKILL} — Đã liên kết` });
  await expect(dialog.getByRole("alert").filter({ hasText: "Kỹ năng đã được liên kết với vị trí nghề nghiệp này." })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Lưu liên kết kỹ năng" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await requirementsOf(page)).length).toBe(before.length + 1);
});

test("AD-REQ-07 · Xem chi tiết yêu cầu nghề nghiệp", async ({ page, browser }) => {
  await openLinks(page);
  await rowAction(page, menuOf(SKILL), "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: "Chi tiết yêu cầu vị trí nghề nghiệp" });
  await expect(dialog.getByRole("heading", { name: SKILL, level: 3 })).toBeVisible();
  await expect(dialog).toContainText(SKILL_DESCRIPTION);
  await expect(dialog.getByRole("term")).toHaveText(["Vị trí nghề nghiệp", "Kỹ năng liên kết", "Tính chất"]);
  await expect(dialog.getByRole("definition")).toHaveText([`${CAREER.nameVi} · ${FIELD}`, SKILL, "Ưu tiên"]);
  await shot(page, "AD-REQ-07-chi-tiet-yeu-cau");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Yêu cầu khác: không liên kết kỹ năng.
  await rowAction(page, menuOf(OTHER.title), "Xem chi tiết");
  await expect(dialog.getByRole("definition")).toHaveText([`${CAREER.nameVi} · ${FIELD}`, "Không liên kết kỹ năng", "Ưu tiên"]);
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Cố vấn học tập xem được chi tiết yêu cầu từ trang chi tiết vị trí (chỉ xem).
  const context = await browser.newContext(signedInAs("cvht"));
  try {
    const advisor = await context.newPage();
    await openAdmin(advisor, "vi-tri-nghe-nghiep");
    await advisor.getByRole("textbox", { name: "Tìm vị trí" }).fill(CAREER.nameVi);
    await rowAction(advisor, `Thao tác với ${CAREER.nameVi}`, "Xem chi tiết");
    await rowAction(advisor, menuOf(SKILL), "Xem chi tiết");
    await expect(advisor.getByRole("dialog", { name: "Chi tiết yêu cầu vị trí nghề nghiệp" }).getByRole("definition"))
      .toHaveText([`${CAREER.nameVi} · ${FIELD}`, SKILL, "Ưu tiên"]);
  } finally {
    await context.close();
  }
});

test("AD-REQ-08 · Xem trọng số học phần của kỹ năng nghề nghiệp", async ({ page }) => {
  const skillId = (await requirementsOf(page, { kind: "skill" })).find((item) => item.skillName === SKILL)!.skillId!;
  const weights = async (revisionId?: string) => (await (await page.request.get(`${REQUIREMENTS_API}/course-weights?${new URLSearchParams({
    careerPositionId: careerId, ...(revisionId ? { revisionId } : {}),
  })}`)).json()) as Weights;
  const initial = await weights();
  const courses = initial.items.filter((item) => item.skillId === skillId);
  expect(courses.length).toBeGreaterThan(0);
  await openLinks(page);
  // Mặc định: chương trình đào tạo hiện hành mới nhất có cấu hình kỹ năng môn học.
  const selector = page.getByRole("combobox", { name: "Trọng số học phần theo chương trình đào tạo" });
  await expect(selector).toHaveValue(initial.revisionId);
  const button = page.getByRole("button", { name: `Xem trọng số học phần của ${SKILL}` });
  await expect(button).toHaveText(`${courses.length} học phần`);
  await expect(rowWithMenu(page, menuOf(OTHER.title))).toContainText("Không liên kết kỹ năng");
  await button.click();
  const dialog = page.getByRole("dialog", { name: `Trọng số học phần · ${SKILL}` });
  await expect(dialog).toContainText(revisionLabel(initial.revisions.find((item) => item.revisionId === initial.revisionId)!));
  await expect(bodyRows(dialog)).toHaveCount(courses.length);
  for (const course of courses) {
    const row = bodyRows(dialog).filter({ hasText: course.courseCode });
    await expect(row).toContainText(course.courseName);
    await expect(row).toContainText(percentage(course.weight));
  }
  await shot(page, "AD-REQ-08-trong-so-hoc-phan");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Đổi sang chương trình đào tạo hiện hành của khóa khác: số học phần theo đúng khóa và phiên bản đó.
  const other = initial.revisions.find((item) => item.revisionId !== initial.revisionId && item.isCurrent)!;
  const switched = (await weights(other.revisionId)).items.filter((item) => item.skillId === skillId);
  await selector.selectOption({ label: revisionLabel(other) });
  await expect(selector).toHaveValue(other.revisionId);
  if (switched.length) await expect(button).toHaveText(`${switched.length} học phần`);
  else await expect(rowWithMenu(page, menuOf(SKILL))).toContainText("Chưa có trọng số học phần");
});

test("AD-REQ-05 · Chỉnh sửa liên kết kỹ năng với nghề nghiệp", async ({ page }) => {
  const before = (await requirementsOf(page, { kind: "skill" })).find((item) => item.skillName === SKILL)!;
  await openLinks(page);
  await rowAction(page, menuOf(SKILL), "Chỉnh sửa liên kết kỹ năng");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa liên kết kỹ năng" });
  const select = dialog.getByRole("combobox", { name: "Kỹ năng liên kết" });
  await expect(select).toBeEnabled();
  await expect(select).toHaveValue(before.skillId!);
  await expect(dialog.getByRole("textbox", { name: "Nội dung yêu cầu" })).toHaveValue(SKILL);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(SKILL_DESCRIPTION_EDITED);
  await dialog.getByRole("combobox", { name: "Tính chất" }).selectOption({ label: "Bắt buộc" });
  await shot(page, "AD-REQ-05-sua-lien-ket");
  await dialog.getByRole("button", { name: "Lưu liên kết kỹ năng" }).click();
  await expect(dialog).toBeHidden();
  const row = rowWithMenu(page, menuOf(SKILL));
  await expect(row).toContainText(SKILL_DESCRIPTION_EDITED);
  await expect(row).toContainText("Bắt buộc");
  const after = (await requirementsOf(page, { kind: "skill" })).find((item) => item.id === before.id)!;
  expect(after.skillId).toBe(before.skillId);
  expect(after.isRequired).toBe(true);
  expect(after.description).toBe(SKILL_DESCRIPTION_EDITED);
  expect(after.version).not.toBe(before.version);
});

test("AD-REQ-01 · Chỉnh sửa yêu cầu nghề nghiệp", async ({ page }) => {
  const [before] = await requirementsOf(page, { kind: "other" });
  expect(before!.title).toBe(OTHER.title);
  await openLinks(page);
  await rowAction(page, menuOf(OTHER.title), "Chỉnh sửa yêu cầu vị trí nghề nghiệp");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa yêu cầu vị trí nghề nghiệp" });
  // Yêu cầu khác không có ô chọn kỹ năng; nội dung yêu cầu là trường bắt buộc.
  await expect(dialog.getByRole("combobox", { name: "Kỹ năng liên kết" })).toHaveCount(0);
  const title = dialog.getByRole("textbox", { name: "Nội dung yêu cầu" });
  await expect(title).toHaveValue(OTHER.title);
  await title.fill("");
  await dialog.getByRole("button", { name: "Lưu yêu cầu vị trí nghề nghiệp" }).click();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await title.fill(OTHER_EDITED.title);
  await dialog.getByRole("textbox", { name: /^Mô tả/ }).fill(OTHER_EDITED.description);
  await dialog.getByRole("combobox", { name: "Tính chất" }).selectOption({ label: "Bắt buộc" });
  await shot(page, "AD-REQ-01-sua-yeu-cau");
  await dialog.getByRole("button", { name: "Lưu yêu cầu vị trí nghề nghiệp" }).click();
  await expect(dialog).toBeHidden();
  const row = rowWithMenu(page, menuOf(OTHER_EDITED.title));
  await expect(row).toContainText(OTHER_EDITED.description);
  await expect(row).toContainText("Bắt buộc");
  const [after] = await requirementsOf(page, { kind: "other" });
  expect(after!.id).toBe(before!.id);
  expect(after!.title).toBe(OTHER_EDITED.title);
  expect(after!.isRequired).toBe(true);
  expect(after!.skillId).toBeNull();
});

test("AD-REQ-09 · Tìm kiếm yêu cầu nghề nghiệp", async ({ page }) => {
  const all = await requirementsOf(page);
  await openLinks(page);
  await expect(bodyRows(page)).toHaveCount(all.length);
  const box = page.getByRole("textbox", { name: "Tìm yêu cầu" });
  // Theo nội dung yêu cầu, gõ không dấu cũng được.
  await box.fill("thuc tap kiem thu");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(rowWithMenu(page, menuOf(OTHER_EDITED.title))).toBeVisible();
  await shot(page, "AD-REQ-09-tim-yeu-cau");
  // Theo tên kỹ năng liên kết.
  await box.fill("cấu trúc");
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(rowWithMenu(page, menuOf(SKILL))).toBeVisible();
  // Không có yêu cầu phù hợp.
  await box.fill("không có yêu cầu nào như thế này");
  await expect(page.getByText("Không có yêu cầu phù hợp với bộ lọc.")).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(0);
});

test("AD-REQ-10 · Lọc yêu cầu nghề nghiệp", async ({ page }) => {
  await openLinks(page);
  const kind = page.getByRole("combobox", { name: "Loại yêu cầu" });
  const priority = page.getByRole("combobox", { name: "Tính chất" });
  const skill = page.getByRole("combobox", { name: "Kỹ năng", exact: true });
  // Loại yêu cầu: yêu cầu khác / liên kết kỹ năng.
  await kind.selectOption({ label: "Yêu cầu khác" });
  await expect(bodyRows(page)).toHaveCount((await requirementsOf(page, { kind: "other" })).length);
  await expect(rowWithMenu(page, menuOf(OTHER_EDITED.title))).toBeVisible();
  await expect(rowWithMenu(page, menuOf(SKILL))).toHaveCount(0);
  await kind.selectOption({ label: "Liên kết kỹ năng" });
  await expect(bodyRows(page)).toHaveCount((await requirementsOf(page, { kind: "skill" })).length);
  await expect(rowWithMenu(page, menuOf(SKILL))).toBeVisible();
  await expect(rowWithMenu(page, menuOf(OTHER_EDITED.title))).toHaveCount(0);
  await kind.selectOption({ label: "Tất cả loại" });
  // Tính chất: hai yêu cầu đã chuyển sang Bắt buộc ở các bước trước.
  await priority.selectOption({ label: "Ưu tiên" });
  await expect(bodyRows(page)).toHaveCount((await requirementsOf(page, { priority: "preferred" })).length);
  await priority.selectOption({ label: "Bắt buộc" });
  await expect(bodyRows(page)).toHaveCount((await requirementsOf(page, { priority: "required" })).length);
  // Kết hợp với kỹ năng.
  await skill.selectOption({ label: SKILL });
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(rowWithMenu(page, menuOf(SKILL))).toContainText("Bắt buộc");
  await shot(page, "AD-REQ-10-loc-yeu-cau");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(bodyRows(page)).toHaveCount((await requirementsOf(page)).length);
  for (const select of [kind, priority, skill]) await expect(select).toHaveValue("");
});

test("AD-REQ-04 · Tạo liên kết kỹ năng với nghề nghiệp (AI)", async ({ page }) => {
  test.setTimeout(180_000);
  const before = await requirementsOf(page, { kind: "skill" });
  await openLinks(page);
  await page.getByRole("button", { name: "Tạo liên kết kỹ năng (AI)" }).click();
  const dialog = page.getByRole("dialog", { name: "Tạo liên kết kỹ năng (AI)" });
  await expect(dialog.getByRole("heading", { name: CAREER.nameVi, level: 3 })).toBeVisible();
  await expect(dialog).toContainText("AI không nhận dữ liệu sinh viên");
  await dialog.getByRole("button", { name: "Tạo đề xuất" }).click();
  // Máy AI nhận việc, đọc tên, mô tả, lĩnh vực của vị trí và danh mục kỹ năng chưa liên kết rồi trả đề xuất (ở đây là mô hình
  // giả lập); kết quả chỉ là gợi ý để người quản trị chọn, sửa rồi mới lưu.
  const review = dialog.getByRole("heading", { name: new RegExp(`^AI đề xuất \\d+ kỹ năng cho ${CAREER.nameVi}$`) });
  const failed = dialog.getByRole("heading", { name: "Chưa tạo được đề xuất" });
  await expect(review.or(failed)).toBeVisible({ timeout: 150_000 });
  await expect(failed).toHaveCount(0);
  const catalog = dialog.getByRole("region", { name: /^Kỹ năng trong danh mục/ });
  const boxes = catalog.getByRole("checkbox");
  const total = await boxes.count();
  expect(total).toBeGreaterThan(0);
  // Kỹ năng chưa có trong danh mục (nếu có) mặc định không được chọn.
  const fresh = dialog.getByRole("region", { name: /^Kỹ năng chưa có trong danh mục/ }).getByRole("checkbox");
  for (let index = 0; index < await fresh.count(); index += 1) await expect(fresh.nth(index)).not.toBeChecked();
  // Giữ 2 kỹ năng đầu trong danh mục, bỏ chọn các dòng còn lại.
  const kept: string[] = [];
  for (let index = 0; index < total; index += 1) {
    const box = boxes.nth(index);
    if (kept.length < 2 && await box.isEnabled()) {
      await box.check();
      kept.push((await box.locator("xpath=..").innerText()).trim());
    } else if (await box.isChecked()) {
      await box.uncheck();
    }
  }
  expect(kept.length).toBeGreaterThan(0);
  await expect(dialog.getByText(new RegExp(`^Đã chọn ${kept.length}/\\d+ kỹ năng · \\d+ bắt buộc$`))).toBeVisible();
  await shot(page, "AD-REQ-04-de-xuat-ai");
  await dialog.getByRole("button", { name: `Lưu ${kept.length} liên kết` }).click();
  await expect(dialog).toBeHidden();
  // Chỉ các kỹ năng đã chọn được liên kết.
  const after = await requirementsOf(page, { kind: "skill" });
  expect(after.length).toBe(before.length + kept.length);
  for (const name of kept) {
    expect(after.map((item) => item.skillName)).toContain(name);
    await expect(page.getByRole("table")).toContainText(name);
  }
  await shot(page, "AD-REQ-04-da-luu-lien-ket-ai");
});

test("AD-REQ-06 · Xóa liên kết kỹ năng với nghề nghiệp", async ({ page }) => {
  const before = await requirementsOf(page, { kind: "skill" });
  await openLinks(page);
  await rowAction(page, menuOf(SKILL), "Xóa liên kết kỹ năng");
  const dialog = page.getByRole("dialog", { name: "Xóa liên kết kỹ năng" });
  await expect(dialog).toContainText(`Xóa liên kết kỹ năng với ${CAREER.nameVi}. Kỹ năng vẫn được giữ để sử dụng cho các vị trí nghề nghiệp khác.`);
  await shot(page, "AD-REQ-06-xoa-lien-ket");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(rowWithMenu(page, menuOf(SKILL))).toHaveCount(0);
  const after = await requirementsOf(page, { kind: "skill" });
  expect(after.length).toBe(before.length - 1);
  expect(after.some((item) => item.skillName === SKILL)).toBeFalsy();
  // Kỹ năng vẫn còn trong danh mục; vị trí không còn kỹ năng này.
  expect((await items<{ name: string }>(page.request, `${REQUIREMENTS_API}/skills`)).some((item) => item.name === SKILL)).toBeTruthy();
  expect(((await (await page.request.get(`${CAREERS_API}/${careerId}`)).json()) as Career).skills).not.toContain(SKILL);
});

test("AD-REQ-02 · Xóa yêu cầu nghề nghiệp", async ({ page }) => {
  const before = await requirementsOf(page);
  const removed = before.find((item) => item.skillId === null)!;
  expect(removed.title).toBe(OTHER_EDITED.title);
  await openLinks(page);
  await rowAction(page, menuOf(OTHER_EDITED.title), "Xóa yêu cầu vị trí nghề nghiệp");
  const dialog = page.getByRole("dialog", { name: "Xóa yêu cầu vị trí nghề nghiệp" });
  await expect(dialog).toContainText(`Xóa yêu cầu này khỏi ${CAREER.nameVi}.`);
  await shot(page, "AD-REQ-02-xoa-yeu-cau");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(rowWithMenu(page, menuOf(OTHER_EDITED.title))).toHaveCount(0);
  expect((await requirementsOf(page)).length).toBe(before.length - 1);
  expect(await requirementsOf(page, { kind: "other" })).toEqual([]);
  // Xóa lần nữa bằng phiên bản cũ: máy chủ báo yêu cầu đã thay đổi.
  const again = await confirmedDelete(page.request, `${REQUIREMENTS_API}/${removed.id}`, removed.version);
  expect(again.status()).toBe(409);
  expect((await again.json()).error).toBe("requirement_changed");
});

// Vị trí nghề nghiệp (AD-CAREER-01…07) trên trang Quản trị › Vị trí nghề nghiệp: thêm, xem danh sách, tìm kiếm, lọc, xem
// chi tiết, chỉnh sửa và xóa. Kịch bản tạo một vị trí "Kiểm thử …" riêng và chỉ sửa, xóa vị trí đó; các vị trí sao chép mà
// kịch bản sinh viên dùng (Lập trình viên toàn diện, Kỹ sư phần mềm…) chỉ được xem. Số đếm so với API ngay lúc chạy.
import type { Page } from "@playwright/test";
import { expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import {
  CAREERS_API, FIELDS_API, REQUIREMENTS_API, bodyRows, expectAdvisorReadOnly, items, pageCount, resultCount, rowAction, rowWithMenu,
  writeHeaders, type Career, type CareerField, type Requirement,
} from "../support/admin-careers.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const FIELD = "Kiểm thử & Chất lượng";
const NEW_FIELD = "Phát triển phần mềm";
const CAREER = {
  nameVi: "Kiểm thử viên tự động E2E-42",
  nameEn: "E2E Automation Tester",
  description: "Vị trí tạm do kịch bản kiểm thử tự động tạo: viết và chạy kịch bản kiểm thử tự động cho ứng dụng web.",
};
const EDITED = {
  nameVi: "Kỹ sư kiểm thử tự động E2E-42",
  nameEn: "E2E Test Automation Engineer",
  description: "Vị trí tạm đã được kịch bản kiểm thử tự động chỉnh sửa.",
};
/** Vị trí sao chép có sẵn yêu cầu và liên kết kỹ năng; chỉ xem. */
const COPIED = "Kỹ sư phần mềm";

const menuOf = (nameVi: string) => `Thao tác với ${nameVi}`;
const careerNamed = async (page: Page, nameVi: string) => (await items<Career>(page.request, CAREERS_API)).find((career) => career.nameVi === nameVi);
const fieldNamed = async (page: Page, name: string) => (await items<CareerField>(page.request, FIELDS_API)).find((field) => field.name === name)!;
const countHeading = (page: Page, count: number) => page.getByRole("heading", { name: `Vị trí nghề nghiệp ${count}`, level: 2, exact: true });
const search = (page: Page) => page.getByRole("textbox", { name: "Tìm vị trí" });

async function openCareers(page: Page) {
  await openAdmin(page, "vi-tri-nghe-nghiep");
  await expect(page.getByRole("heading", { name: "Vị trí nghề nghiệp", level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
}

test("AD-CAREER-03 · Thêm vị trí nghề nghiệp", async ({ page }) => {
  const before = await items<Career>(page.request, CAREERS_API);
  expect(before.some((career) => career.nameVi === CAREER.nameVi)).toBeFalsy();
  const field = await fieldNamed(page, FIELD);
  await openCareers(page);
  await page.getByRole("button", { name: "Thêm vị trí nghề nghiệp" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm vị trí nghề nghiệp" });
  await expect(dialog).toContainText("Mã vị trí được cấp tự động khi lưu (NN001, NN002…).");
  // Tên tiếng Việt và tiếng Anh là trường bắt buộc.
  await dialog.getByRole("button", { name: "Lưu vị trí nghề nghiệp" }).click();
  await expect(dialog.getByRole("textbox", { name: "Tên tiếng Việt" })).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByRole("textbox", { name: "Tên tiếng Anh" })).toHaveAttribute("aria-invalid", "true");
  await dialog.getByRole("textbox", { name: "Tên tiếng Việt" }).fill(CAREER.nameVi);
  await dialog.getByRole("textbox", { name: "Tên tiếng Anh" }).fill(CAREER.nameEn);
  await dialog.getByRole("combobox", { name: /^Lĩnh vực/ }).selectOption({ label: FIELD });
  await dialog.getByRole("textbox", { name: /^Mô tả công việc/ }).fill(CAREER.description);
  await shot(page, "AD-CAREER-03-them-vi-tri");
  await dialog.getByRole("button", { name: "Lưu vị trí nghề nghiệp" }).click();
  await expect(dialog).toBeHidden();
  await expect(countHeading(page, before.length + 1)).toBeVisible();
  // Mã NNxxx do cơ sở dữ liệu cấp; vị trí mới chưa liên kết kỹ năng nào.
  const created = (await careerNamed(page, CAREER.nameVi))!;
  expect(created).toBeTruthy();
  expect(created.code).toMatch(/^NN\d{3,}$/);
  expect(before.some((career) => career.code === created.code)).toBeFalsy();
  expect(created.nameEn).toBe(CAREER.nameEn);
  expect(created.category).toBe(field.code);
  expect(created.description).toBe(CAREER.description);
  expect(created.skills).toEqual([]);
});

test("AD-CAREER-01 · Xem danh sách vị trí nghề nghiệp", async ({ page, browser }) => {
  const all = await items<Career>(page.request, CAREERS_API);
  await openCareers(page);
  await expect(countHeading(page, all.length)).toBeVisible();
  const table = page.getByRole("table");
  for (const column of ["STT", "Mã vị trí", "Vị trí nghề nghiệp", "Lĩnh vực", "Kỹ năng liên kết", "Thao tác"]) {
    await expect(table.getByRole("columnheader", { name: column, exact: true })).toBeVisible();
  }
  // 10 dòng một trang theo tên tiếng Việt; mỗi dòng có mã, tên hai thứ tiếng, lĩnh vực và tối đa 3 kỹ năng liên kết.
  await expect(bodyRows(page)).toHaveCount(Math.min(all.length, 10));
  await expect(resultCount(page)).toHaveText(`${all.length} kết quả`);
  await expect(page.getByText(`Trang 1 / ${pageCount(all.length)}`)).toBeVisible();
  const first = all[0]!;
  const firstRow = bodyRows(page).first();
  for (const text of [first.code, first.nameVi, first.nameEn, first.categoryName]) await expect(firstRow).toContainText(text);
  if (first.skills.length) await expect(firstRow).toContainText(first.skills.slice(0, 3).join(" · "));
  await shot(page, "AD-CAREER-01-danh-sach-vi-tri");
  // Sắp xếp theo mã vị trí: dòng đầu là mã nhỏ nhất.
  await table.getByRole("button", { name: "Mã vị trí", exact: true }).click();
  await expect(table.getByRole("columnheader", { name: "Mã vị trí" })).toHaveAttribute("aria-sort", "ascending");
  const smallest = [...all].sort((left, right) => left.code.localeCompare(right.code))[0]!;
  await expect(bodyRows(page).first()).toContainText(smallest.code);
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await expect(page.getByText(`Trang 2 / ${pageCount(all.length)}`)).toBeVisible();
  // Cố vấn học tập: chỉ xem.
  await expectAdvisorReadOnly(browser, "vi-tri-nghe-nghiep", "Thêm vị trí nghề nghiệp", menuOf(first.nameVi));
});

test("AD-CAREER-07 · Tìm kiếm vị trí nghề nghiệp", async ({ page }) => {
  const created = (await careerNamed(page, CAREER.nameVi))!;
  await openCareers(page);
  const row = rowWithMenu(page, menuOf(CAREER.nameVi));
  // Theo tên tiếng Việt, kể cả gõ không dấu; theo tên tiếng Anh; theo mã vị trí. Kết quả do máy chủ lọc, khớp với API.
  for (const term of ["kiểm thử viên tự động", "kiem thu vien tu dong", "automation tester", created.code.toLowerCase()]) {
    const expected = await items<Career>(page.request, CAREERS_API, { q: term });
    expect(expected.some((career) => career.id === created.id)).toBeTruthy();
    await search(page).fill(term);
    await expect(countHeading(page, expected.length)).toBeVisible();
    await expect(row).toBeVisible();
  }
  await search(page).fill("kiem thu vien tu dong");
  await expect(row).toBeVisible();
  await shot(page, "AD-CAREER-07-tim-vi-tri");
  // Theo kỹ năng liên kết: các vị trí có kỹ năng SQL.
  const withSql = await items<Career>(page.request, CAREERS_API, { q: "SQL" });
  expect(withSql.length).toBeGreaterThan(0);
  await search(page).fill("SQL");
  await expect(countHeading(page, withSql.length)).toBeVisible();
  for (const career of withSql.slice(0, 10)) await expect(rowWithMenu(page, menuOf(career.nameVi))).toBeVisible();
  await search(page).fill("không có vị trí nào như thế này");
  await expect(countHeading(page, 0)).toBeVisible();
  await expect(page.getByText("Không có vị trí phù hợp với bộ lọc.")).toBeVisible();
});

test("AD-CAREER-06 · Lọc vị trí nghề nghiệp", async ({ page }) => {
  const field = await fieldNamed(page, FIELD);
  await openCareers(page);
  const row = rowWithMenu(page, menuOf(CAREER.nameVi));
  // Theo lĩnh vực: mọi dòng thuộc lĩnh vực đã chọn.
  const inField = await items<Career>(page.request, CAREERS_API, { category: field.code });
  await page.getByRole("combobox", { name: "Lĩnh vực", exact: true }).selectOption({ label: FIELD });
  await expect(countHeading(page, inField.length)).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(Math.min(inField.length, 10));
  for (const career of inField.slice(0, 10)) await expect(rowWithMenu(page, menuOf(career.nameVi))).toContainText(FIELD);
  await expect(row).toBeVisible();
  // Thêm điều kiện "Chưa liên kết" kỹ năng: vị trí vừa tạo vẫn có, các vị trí đã có kỹ năng bị loại.
  const unlinked = await items<Career>(page.request, CAREERS_API, { category: field.code, skillLink: "unlinked" });
  const skillLink = page.getByRole("combobox", { name: "Kỹ năng liên kết" });
  await skillLink.selectOption({ label: "Chưa liên kết" });
  await expect(countHeading(page, unlinked.length)).toBeVisible();
  await expect(row).toContainText("Chưa liên kết");
  await shot(page, "AD-CAREER-06-loc-vi-tri");
  const linked = await items<Career>(page.request, CAREERS_API, { category: field.code, skillLink: "linked" });
  expect(linked.length + unlinked.length).toBe(inField.length);
  await skillLink.selectOption({ label: "Đã liên kết" });
  await expect(countHeading(page, linked.length)).toBeVisible();
  await expect(row).toHaveCount(0);
  // Xóa bộ lọc: trở lại toàn bộ danh sách.
  const all = await items<Career>(page.request, CAREERS_API);
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(countHeading(page, all.length)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Lĩnh vực", exact: true })).toHaveValue("");
  await expect(skillLink).toHaveValue("");
});

test("AD-CAREER-02 · Xem chi tiết vị trí nghề nghiệp", async ({ page }) => {
  const created = (await careerNamed(page, CAREER.nameVi))!;
  const detail = await (await page.request.get(`${CAREERS_API}/${created.id}`)).json() as Career;
  await openCareers(page);
  await search(page).fill(CAREER.nameVi);
  await rowAction(page, menuOf(CAREER.nameVi), "Xem chi tiết");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: CAREER.nameVi, level: 2 })).toBeVisible();
  await expect(main).toContainText(CAREER.nameEn);
  await expect(main.getByRole("term")).toHaveText(["Mã vị trí", "Lĩnh vực", "Sinh viên đang chọn"]);
  await expect(main.getByRole("definition")).toHaveText([created.code, FIELD, String(detail.studentCount ?? 0)]);
  await expect(main.getByRole("heading", { name: "Mô tả công việc", level: 3 })).toBeVisible();
  await expect(main).toContainText(CAREER.description);
  // Phần yêu cầu ở trang chi tiết chỉ để xem: không có nút tạo liên kết kỹ năng.
  await expect(main.getByRole("heading", { name: "Yêu cầu và kỹ năng", level: 3 })).toBeVisible();
  await expect(main.getByRole("button", { name: /^Tạo liên kết kỹ năng/ })).toHaveCount(0);
  await expect(main.getByText("Không có yêu cầu phù hợp với bộ lọc.")).toBeVisible();
  await shot(page, "AD-CAREER-02-chi-tiet-vi-tri");
  await main.getByRole("button", { name: "Trở về danh sách" }).click();
  await expect(page.getByRole("heading", { name: /^Vị trí nghề nghiệp \d+$/, level: 2 })).toBeVisible();

  // Một vị trí có sẵn yêu cầu: bảng yêu cầu khớp với API, menu mỗi yêu cầu chỉ có "Xem chi tiết".
  const copied = (await careerNamed(page, COPIED))!;
  const requirements = await items<Requirement>(page.request, REQUIREMENTS_API, { careerPositionId: copied.id });
  expect(requirements.length).toBeGreaterThan(0);
  await search(page).fill(COPIED);
  await rowAction(page, menuOf(COPIED), "Xem chi tiết");
  await expect(main.getByRole("heading", { name: COPIED, level: 2 })).toBeVisible();
  await expect(bodyRows(main)).toHaveCount(Math.min(requirements.length, 10));
  for (const requirement of requirements.slice(0, 10)) await expect(main.getByRole("table")).toContainText(requirement.title);
  await page.getByRole("button", { name: `Thao tác với yêu cầu ${requirements[0]!.title}`, exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(1);
  await expect(page.getByRole("menuitem", { name: "Xem chi tiết", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByRole("table").scrollIntoViewIfNeeded();
  await shot(page, "AD-CAREER-02-chi-tiet-vi-tri-yeu-cau");
});

test("AD-CAREER-04 · Chỉnh sửa vị trí nghề nghiệp", async ({ page }) => {
  const created = (await careerNamed(page, CAREER.nameVi))!;
  const newField = await fieldNamed(page, NEW_FIELD);
  await openCareers(page);
  await search(page).fill("E2E-42");
  await rowAction(page, menuOf(CAREER.nameVi), "Chỉnh sửa vị trí nghề nghiệp");
  const dialog = page.getByRole("dialog", { name: "Chỉnh sửa vị trí nghề nghiệp" });
  await expect(dialog).toContainText(`Mã vị trí: ${created.code} · Mã được giữ nguyên khi cập nhật.`);
  await expect(dialog).toContainText("Chưa liên kết kỹ năng.");
  const nameVi = dialog.getByRole("textbox", { name: "Tên tiếng Việt" });
  await expect(nameVi).toHaveValue(CAREER.nameVi);
  await expect(dialog.getByRole("textbox", { name: "Tên tiếng Anh" })).toHaveValue(CAREER.nameEn);
  await nameVi.fill(EDITED.nameVi);
  await dialog.getByRole("textbox", { name: "Tên tiếng Anh" }).fill(EDITED.nameEn);
  await dialog.getByRole("combobox", { name: /^Lĩnh vực/ }).selectOption({ label: NEW_FIELD });
  await dialog.getByRole("textbox", { name: /^Mô tả công việc/ }).fill(EDITED.description);
  await shot(page, "AD-CAREER-04-sua-vi-tri");
  await dialog.getByRole("button", { name: "Lưu vị trí nghề nghiệp" }).click();
  await expect(dialog).toBeHidden();
  const row = rowWithMenu(page, menuOf(EDITED.nameVi));
  await expect(row).toContainText(EDITED.nameEn);
  await expect(row).toContainText(NEW_FIELD);
  await expect(row).toContainText(created.code);
  // Cùng vị trí, giữ mã, đổi lĩnh vực, phiên bản mới; lưu đè bằng phiên bản cũ bị từ chối.
  const updated = (await careerNamed(page, EDITED.nameVi))!;
  expect(updated.id).toBe(created.id);
  expect(updated.code).toBe(created.code);
  expect(updated.category).toBe(newField.code);
  expect(updated.description).toBe(EDITED.description);
  expect(updated.version).not.toBe(created.version);
  const stale = await page.request.patch(`${CAREERS_API}/${created.id}`, {
    headers: writeHeaders(created.version), data: { ...CAREER, category: created.category },
  });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).error).toBe("career_changed");
});

test("AD-CAREER-05 · Xóa vị trí nghề nghiệp", async ({ page }) => {
  const created = (await careerNamed(page, EDITED.nameVi))!;
  const before = await items<Career>(page.request, CAREERS_API);
  await openCareers(page);
  await search(page).fill(EDITED.nameVi);
  await rowAction(page, menuOf(EDITED.nameVi), "Xóa vị trí nghề nghiệp");
  const dialog = page.getByRole("dialog", { name: "Xóa vị trí nghề nghiệp" });
  await expect(dialog).toContainText(`${EDITED.nameVi} — ${EDITED.nameEn}`);
  await expect(dialog).toContainText("Vị trí sẽ được xóa khỏi danh mục lựa chọn.");
  await shot(page, "AD-CAREER-05-xoa-vi-tri");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Không có vị trí phù hợp với bộ lọc.")).toBeVisible();
  const after = await items<Career>(page.request, CAREERS_API);
  expect(after.length).toBe(before.length - 1);
  expect(after.some((career) => career.id === created.id)).toBeFalsy();
  expect((await page.request.get(`${CAREERS_API}/${created.id}`)).status()).toBe(404);
});

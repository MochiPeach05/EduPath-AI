// Định hướng nghề nghiệp (STU-CAREER-01…09): lĩnh vực và vị trí nghề nghiệp, tìm, lọc, chi tiết yêu cầu, so sánh, chọn vị trí
// mục tiêu, mức phù hợp và gợi ý theo năng lực. Sinh viên K29 chọn "Lập trình viên toàn diện": 3 trong 7 kỹ năng của vị trí
// này chưa đạt ngưỡng với bảng điểm tổng hợp, nên trang Khoảng trống kỹ năng (06) có nội dung để kiểm tra.
import type { Locator, Page } from "@playwright/test";
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";
import { latestAssessment, waitOutCooldown } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("sv_k29"));

const TARGET = "Lập trình viên toàn diện";
const OTHER = "Kỹ sư phần mềm";

/** Opens the list of every vị trí nghề nghiệp ("Chọn vị trí nghề nghiệp", "Đổi vị trí nghề nghiệp" once a target is set). */
async function openList(page: Page): Promise<Locator> {
  await openStudent(page, "career");
  await page.getByRole("button", { name: /^(Chọn|Đổi) vị trí nghề nghiệp$/ }).first().click();
  const count = page.getByRole("status").filter({ hasText: /^\d+ vị trí nghề nghiệp$/ }).first();
  await expect(count).toBeVisible();
  return count;
}
const countOf = async (status: Locator) => Number((await status.textContent())!.match(/\d+/)![0]);

test("STU-CAREER-02 · Xem danh sách vị trí nghề nghiệp", async ({ page }) => {
  const count = await openList(page);
  const total = await countOf(count);
  expect(total).toBeGreaterThan(1);
  // Every vị trí of the list can be compared, opened and chosen.
  await expect(page.getByRole("button", { name: /^So sánh / })).toHaveCount(total);
  await expect(page.getByRole("button", { name: `Chọn làm mục tiêu: ${TARGET}` })).toBeVisible();
  await page.getByRole("textbox", { name: "Tìm vị trí nghề nghiệp" }).scrollIntoViewIfNeeded();
  await shot(page, "STU-CAREER-02-danh-sach-vi-tri");
});

test("STU-CAREER-01 · Xem danh sách lĩnh vực nghề nghiệp", async ({ page }) => {
  await openList(page);
  const fields = page.getByRole("combobox", { name: "Lĩnh vực" });
  const options = await fields.getByRole("option").allTextContents();
  expect(options[0]).toBe("Tất cả lĩnh vực");
  expect(options.length).toBeGreaterThan(2);
  expect(options).toContain("Phát triển phần mềm");
  // Each vị trí names its lĩnh vực beside its English name.
  await expect(page.getByRole("main")).toContainText("Full-stack Developer · Phát triển phần mềm");
});

test("STU-CAREER-03 · Tìm kiếm vị trí nghề nghiệp", async ({ page }) => {
  const count = await openList(page);
  const total = await countOf(count);
  const search = page.getByRole("textbox", { name: "Tìm vị trí nghề nghiệp" });
  await search.fill("Full-stack");
  await expect(count).toHaveText("1 vị trí nghề nghiệp");
  await expect(page.getByRole("button", { name: `So sánh ${TARGET}` })).toBeVisible();
  await search.fill("phần mềm");
  await expect.poll(() => countOf(count)).toBeLessThan(total);
  await shot(page, "STU-CAREER-03-tim-vi-tri");
  await search.fill("không có vị trí nào tên như thế này");
  await expect(count).toHaveText("0 vị trí nghề nghiệp");
});

test("STU-CAREER-04 · Lọc vị trí nghề nghiệp theo lĩnh vực", async ({ page }) => {
  const count = await openList(page);
  const total = await countOf(count);
  await page.getByRole("combobox", { name: "Lĩnh vực" }).selectOption({ label: "Phát triển phần mềm" });
  await expect.poll(() => countOf(count)).toBeLessThan(total);
  await expect(page.getByRole("button", { name: `So sánh ${TARGET}` })).toBeVisible();
  await expect(page.getByRole("button", { name: "So sánh Chuyên viên phân tích nghiệp vụ CNTT" })).toHaveCount(0);
  await shot(page, "STU-CAREER-04-loc-linh-vuc");
});

test("STU-CAREER-06 · Xem chi tiết yêu cầu của nghề nghiệp", async ({ page }) => {
  await openList(page);
  // The opened list holds the search box; the card found there is the last "Xem chi tiết" of that name on the page (the
  // ranked lists above, scrolled out of view, may hold it too).
  await page.getByRole("textbox", { name: "Tìm vị trí nghề nghiệp" }).fill("Full-stack");
  await page.getByRole("button", { name: `Xem chi tiết ${TARGET}` }).last().click();
  const dialog = page.getByRole("dialog", { name: TARGET });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Yêu cầu kỹ năng và mức hiện tại của bạn" })).toBeVisible();
  await expect(dialog).toContainText("Điểm phù hợp kỹ năng");
  await expect(dialog).toContainText("JavaScript/TypeScript");
  await shot(page, "STU-CAREER-06-chi-tiet-yeu-cau");
  await dialog.getByRole("button", { name: "Đóng" }).first().click();
  await expect(dialog).toBeHidden();
});

test("STU-CAREER-09 · So sánh nghề nghiệp", async ({ page }) => {
  await openList(page);
  // Filter the list down to each position first: once one is picked, the compare tray docks at the bottom of the list and
  // would sit over the cards further down.
  const search = page.getByRole("textbox", { name: "Tìm vị trí nghề nghiệp" });
  await search.fill("Full-stack");
  await page.getByRole("button", { name: `So sánh ${TARGET}` }).click();
  await search.fill(OTHER);
  await page.getByRole("button", { name: `So sánh ${OTHER}`, exact: true }).click();
  await page.getByRole("button", { name: /^Xem so sánh/ }).click();
  const dialog = page.getByRole("dialog", { name: "So sánh 2 vị trí nghề nghiệp" });
  const table = dialog.getByRole("region", { name: "Bảng so sánh vị trí nghề nghiệp" }).getByRole("table");
  await expect(table).toBeVisible();
  await expect(table.getByRole("rowheader", { name: "Điểm phù hợp kỹ năng" })).toBeVisible();
  await expect(table).toContainText(TARGET);
  await expect(table).toContainText(OTHER);
  await shot(page, "STU-CAREER-09-so-sanh");
});

test("STU-CAREER-05 · Chọn nghề mục tiêu", async ({ page }) => {
  // The server re-assesses for a new target only 60 s after the previous assessment (STU-COMP-01 made one).
  test.setTimeout(180_000);
  await waitOutCooldown(page.request);
  await openList(page);
  await page.getByRole("textbox", { name: "Tìm vị trí nghề nghiệp" }).fill("Full-stack");
  await page.getByRole("button", { name: `Chọn làm mục tiêu: ${TARGET}` }).click();
  const main = page.getByRole("main");
  await expect(main.getByText("Vị trí nghề nghiệp mục tiêu:")).toBeVisible();
  await expect(main.getByText(TARGET, { exact: true }).first()).toBeVisible();
  await shot(page, "STU-CAREER-05-chon-muc-tieu");
  // Choosing a new target re-assesses the student: the newest result is computed for it.
  await expect.poll(async () => (await latestAssessment(page.request)).assessment?.result.career?.nameVi, { timeout: 30_000 }).toBe(TARGET);
});

test("STU-CAREER-07 · Xem mức độ phù hợp với nghề mục tiêu", async ({ page }) => {
  await openStudent(page, "career");
  const main = page.getByRole("main");
  await expect(main.getByText("Điểm phù hợp kỹ năng:")).toBeVisible();
  const career = (await latestAssessment(page.request)).assessment!.result.career!;
  expect(career.fitScore).not.toBeNull();
  const shown = String(Number(career.fitScore!.toFixed(1))).replace(".", ",");
  // "68 /100": the score and "/100" are separate elements, so the text has no space between them.
  await expect(main).toContainText(new RegExp(`(^|[^\\d,])${shown}\\s*/\\s*100`));
  await shot(page, "STU-CAREER-07-muc-phu-hop");
  await page.getByRole("link", { name: "Xem Khoảng trống kỹ năng" }).click();
  await expect(page.getByRole("heading", { name: "Khoảng trống kỹ năng", level: 1 })).toBeVisible();
});

test("STU-CAREER-08 · Xem gợi ý nghề nghiệp phù hợp", async ({ page }) => {
  await openStudent(page, "career");
  await expect(page.getByRole("heading", { name: "Vị trí nghề nghiệp phù hợp với năng lực hiện tại" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("article").first()).toContainText(/Hạng 1 \/ \d+ vị trí/);
  const ranking = page.getByRole("region", { name: "Theo bảng xếp hạng" });
  await expect(ranking.getByRole("button", { name: /^Xem chi tiết / }).nth(2)).toBeVisible();
  await expect(page.getByRole("region", { name: "Vị trí nghề nghiệp phù hợp với sở thích và thế mạnh" })).toBeVisible();
  await ranking.scrollIntoViewIfNeeded();
  await shot(page, "STU-CAREER-08-goi-y");
});

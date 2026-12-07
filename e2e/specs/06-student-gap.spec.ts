// Khoảng trống kỹ năng (STU-GAP-01…07) của sinh viên K29 với vị trí mục tiêu "Lập trình viên toàn diện": 3 kỹ năng dưới
// ngưỡng (JavaScript/TypeScript, HTML/CSS, SQL) theo bảng điểm tổng hợp.
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";
import { ensureTarget, latestAssessment } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("sv_k29"));

const TARGET = "Lập trình viên toàn diện";
const REPORT = `Kỹ năng của vị trí nghề nghiệp ${TARGET}: điểm hiện tại so với ngưỡng`;

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(180_000);
  const context = await browser.newContext(signedInAs("sv_k29"));
  await ensureTarget(context.request, TARGET);
  await context.close();
});

test("STU-GAP-01 · Phân tích khoảng trống kỹ năng", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const result = page.getByRole("region", { name: "Kết quả phân tích khoảng trống kỹ năng" });
  await expect(result).toBeVisible();
  await expect(result).toContainText(TARGET);
  await expect(result.getByRole("button", { name: "Đánh giá lại" })).toBeVisible();
  const comment = page.getByRole("region", { name: "Nhận xét từ EduPath AI về khoảng trống kỹ năng" });
  await expect(comment.getByRole("heading", { name: "Khoảng trống nên ưu tiên" })).toBeVisible();
  await shot(page, "STU-GAP-01-phan-tich");
});

test("STU-GAP-02 · Xác định kỹ năng còn thiếu", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const fit = page.getByRole("region", { name: "Mức phù hợp với vị trí nghề nghiệp mục tiêu" });
  const career = (await latestAssessment(page.request)).assessment!.result.career as unknown as { counts: { below: number } };
  expect(career.counts.below).toBe(3);
  await expect(fit.getByRole("heading", { name: "Kỹ năng còn thiếu 3", level: 3 })).toBeVisible();
  for (const skill of ["JavaScript/TypeScript", "HTML/CSS", "SQL"]) await expect(fit).toContainText(skill);
  await fit.scrollIntoViewIfNeeded();
  await shot(page, "STU-GAP-02-ky-nang-con-thieu");
});

test("STU-GAP-03 · Xác định mức độ thiếu hụt", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const table = page.getByRole("table", { name: REPORT });
  const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "JavaScript/TypeScript" }) });
  // Hiện tại, Ngưỡng, Chênh lệch (âm khi dưới ngưỡng) và Trạng thái.
  await expect(row).toContainText(/62,5/);
  await expect(row).toContainText(/−\d+(,\d+)?/);
  await expect(row).toContainText(/Dưới ngưỡng|Gần ngưỡng/);
  const reached = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Git" }) });
  await expect(reached).toContainText("Đạt ngưỡng");
  await row.scrollIntoViewIfNeeded();
  await shot(page, "STU-GAP-03-muc-do-thieu-hut");
});

test("STU-GAP-06 · Xem chi tiết báo cáo khoảng trống kỹ năng", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const report = page.getByRole("region", { name: "Báo cáo chi tiết khoảng trống kỹ năng" });
  const table = report.getByRole("table", { name: REPORT });
  const rows = table.getByRole("rowgroup").last().getByRole("row");
  await expect(rows).toHaveCount(7);
  await report.getByRole("checkbox", { name: "Chỉ kỹ năng còn thiếu" }).check();
  await expect(rows).toHaveCount(3);
  await report.scrollIntoViewIfNeeded();
  await shot(page, "STU-GAP-06-bao-cao-chi-tiet");
  await report.getByRole("checkbox", { name: "Chỉ kỹ năng còn thiếu" }).uncheck();
  await expect(rows).toHaveCount(7);
});

test("STU-GAP-07 · Theo dõi chi tiết mức độ cải thiện kỹ năng", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const region = page.getByRole("region", { name: "Theo dõi mức độ cải thiện kỹ năng" });
  const table = region.getByRole("table", { name: "Điểm từng kỹ năng của vị trí nghề nghiệp ở cuối mỗi học kỳ" });
  await expect(table).toContainText("Năm học 2023–2024");
  await expect(table.getByRole("rowheader", { name: /^JavaScript\/TypeScript/ })).toBeVisible();
  await expect(table.getByRole("rowheader", { name: "Kỹ năng đạt ngưỡng" })).toBeVisible();
  await region.scrollIntoViewIfNeeded();
  await shot(page, "STU-GAP-07-theo-doi-cai-thien");
});

test("STU-GAP-04 · Xác định học phần nên ưu tiên", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const region = page.getByRole("region", { name: "Học phần nên ưu tiên và kỹ năng cần tự học" });
  await expect(region.getByRole("heading", { name: "Học phần nên học", level: 3 })).toBeVisible();
  await expect(region).toContainText(/Hỗ trợ \d+ kỹ năng của vị trí nghề nghiệp/);
  await expect(region.getByRole("heading", { name: "Học cải thiện", level: 3 })).toBeVisible();
  await region.getByRole("heading", { name: "Học phần nên học" }).scrollIntoViewIfNeeded();
  await shot(page, "STU-GAP-04-hoc-phan-uu-tien");
});

test("STU-GAP-05 · Xác định kỹ năng tự học cần bổ sung", async ({ page }) => {
  await openStudent(page, "skill-gap");
  const region = page.getByRole("region", { name: "Học phần nên ưu tiên và kỹ năng cần tự học" });
  const heading = region.getByRole("heading", { name: "Kỹ năng cần tự học ngoài chương trình", level: 3 });
  await expect(heading).toBeVisible();
  await expect(region.getByRole("heading", { name: "Nâng kỹ năng của vị trí nghề nghiệp lên mức Giỏi", level: 3 })).toBeVisible();
  await heading.scrollIntoViewIfNeeded();
  await shot(page, "STU-GAP-05-ky-nang-tu-hoc");
});

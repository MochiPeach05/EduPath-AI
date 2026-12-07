// Chương trình đào tạo, kế hoạch đào tạo và xét tốt nghiệp của sinh viên (STU-CURR-01…04).
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";

test.use(signedInAs("sv_k29"));

test("STU-CURR-01 · Xem khung chương trình đào tạo", async ({ page }) => {
  await openStudent(page, "curriculum");
  await expect(page.getByRole("heading", { name: /Khung chương trình đào tạo ngành Công nghệ thông tin khóa 29/ })).toBeVisible();
  const count = page.getByRole("status").filter({ hasText: "học phần" }).first();
  await expect(count).toHaveText(/^(\d+) \/ \1 học phần$/);
  await page.getByRole("searchbox", { name: "Tìm học phần" }).fill("Cơ sở dữ liệu");
  await expect(count).not.toHaveText(/^(\d+) \/ \1 học phần$/);
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await page.getByRole("combobox", { name: "Loại môn" }).selectOption({ label: "Tự chọn" });
  await expect(count).not.toHaveText(/^(\d+) \/ \1 học phần$/);
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await page.getByRole("combobox", { name: "Chuyên ngành" }).selectOption({ label: "Công nghệ Phần mềm" });
  await shot(page, "STU-CURR-01-ctdt");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await page.getByRole("button", { name: "Pháp luật đại cương" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shot(page, "STU-CURR-01-chi-tiet-hoc-phan");
});

test("STU-CURR-02 · Xem kế hoạch đào tạo", async ({ page }) => {
  await openStudent(page, "plans");
  await expect(page.getByRole("heading", { name: /Kế hoạch đào tạo ngành Công nghệ thông tin – khóa 29/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "HK1 2023–2024", level: 3 })).toBeVisible();
  const count = page.getByRole("status").filter({ hasText: "học phần" }).first();
  await page.getByRole("combobox", { name: "Học kỳ" }).selectOption({ label: "HK2 2023–2024" });
  await expect(page.getByRole("heading", { name: "HK1 2023–2024", level: 3 })).toBeHidden();
  await expect(count).not.toHaveText(/^(\d+) \/ \1 học phần$/);
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await page.getByRole("textbox", { name: "Tìm học phần" }).fill("Anh văn");
  await shot(page, "STU-CURR-02-khdt");
});

test("STU-CURR-03 · Xem điều kiện xét tốt nghiệp", async ({ page }) => {
  await openStudent(page, "graduation");
  await expect(page.getByRole("heading", { name: /Tiêu chuẩn xét tốt nghiệp khóa K29/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kết quả xét tốt nghiệp tính đến thời điểm hiện tại" })).toBeVisible();
  const table = page.getByRole("table", { name: "Đối chiếu theo nhóm kiến thức" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("button", { name: "Nhóm bắt buộc" })).toBeVisible();
  await shot(page, "STU-CURR-03-xet-tot-nghiep");
  await page.getByRole("button", { name: "Đối chiếu theo danh sách học phần" }).click();
  await expect(page.getByRole("button", { name: "Đối chiếu theo danh sách học phần" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "STU-CURR-03-theo-hoc-phan");
});

test("STU-CURR-04 · Tạo lời khuyên xét tốt nghiệp (AI)", async ({ page }) => {
  await openStudent(page, "graduation");
  const advice = page.getByRole("region", { name: "Lời khuyên từ EduPath AI" });
  await expect(advice.getByRole("heading", { name: "Lời khuyên", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(advice.getByRole("heading", { name: "Bước tiếp theo", exact: true })).toBeVisible();
  await expect(advice.getByRole("listitem").first()).not.toBeEmpty();
  await advice.scrollIntoViewIfNeeded();
  await shot(page, "STU-CURR-04-loi-khuyen-ai");
  const status = await page.request.get("/api/student/graduation/advice/status");
  expect(JSON.stringify(await status.json())).toMatch(/completed|ready/);
});

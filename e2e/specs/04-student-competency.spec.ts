// Đánh giá năng lực của sinh viên (STU-COMP-01…11). Nhận xét AI đi qua hàng đợi, AI worker thật và mô hình giả lập.
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";
import { aiSettled, assess, latestAssessment, waitOutCooldown, WRITE_HEADERS } from "../support/student.js";

test.describe.configure({ mode: "serial" });

test.describe("Sinh viên K29", () => {
  test.use(signedInAs("sv_k29"));

  test("STU-COMP-06 · Xem kết quả tổng quát", async ({ page }) => {
    await openStudent(page, "competency");
    await expect(page.getByRole("heading", { name: "Kết quả đánh giá năng lực", level: 2 })).toBeVisible();
    const overview = page.getByRole("region", { name: "Tổng quan" });
    await expect(overview.getByRole("heading", { name: "Theo nhóm năng lực" })).toBeVisible();
    await expect(overview).toContainText(/Chuyên môn/);
    await shot(page, "STU-COMP-06-tong-quat");
  });

  test("STU-COMP-03 · Phân tích năng lực từ bảng điểm", async ({ page }) => {
    await openStudent(page, "competency");
    const analysis = page.getByRole("region", { name: "Bảng phân tích mức độ thành thạo theo nhóm năng lực" });
    await expect(analysis).toBeVisible();
    await analysis.getByRole("button", { name: "Mở rộng tất cả" }).click();
    await expect(analysis).toContainText(/học phần|Học phần/);
    await shot(page, "STU-COMP-03-phan-tich", { fullPage: false });
  });

  test("STU-COMP-02 · Đánh giá theo nhóm năng lực", async ({ page }) => {
    await openStudent(page, "competency");
    const analysis = page.getByRole("region", { name: "Bảng phân tích mức độ thành thạo theo nhóm năng lực" });
    await analysis.getByRole("combobox", { name: "Nhóm" }).selectOption({ label: "Kỹ năng mềm" });
    await expect(analysis).toContainText("Kỹ năng mềm");
    await shot(page, "STU-COMP-02-theo-nhom");
  });

  test("STU-COMP-04 · Tính điểm năng lực", async ({ page }) => {
    await openStudent(page, "competency");
    const tracking = page.getByRole("table", { name: /Điểm năng lực tổng và điểm từng nhóm năng lực/ });
    await expect(tracking).toBeVisible();
    await expect(tracking).toContainText(/\d+(,\d+)?/);
    // The engine's numbers (thang 100) and their level (Xếp loại), as the page prints them.
    const { assessment } = await latestAssessment(page.request);
    const overall = assessment!.result.overall;
    expect(overall.score).not.toBeNull();
    expect(overall.score!).toBeGreaterThanOrEqual(0);
    expect(overall.score!).toBeLessThanOrEqual(100);
    expect(["Xuất sắc", "Giỏi", "Khá", "Trung bình", "Yếu"]).toContain(overall.levelLabel);
    for (const group of assessment!.result.groups) {
      if (group.score === null) continue;
      expect(group.score).toBeGreaterThanOrEqual(0);
      expect(group.score).toBeLessThanOrEqual(100);
    }
    // Printed with one decimal and a comma, without a trailing ",0" (78.7 → "78,7", 68.05 → "68").
    const shown = String(Number(overall.score!.toFixed(1))).replace(".", ",");
    await expect(page.getByRole("main")).toContainText(shown);
    await tracking.scrollIntoViewIfNeeded();
    await shot(page, "STU-COMP-04-diem-nang-luc");
  });

  test("STU-COMP-05 · Xác định mức độ thành thạo", async ({ page }) => {
    await openStudent(page, "competency");
    const analysis = page.getByRole("region", { name: "Bảng phân tích mức độ thành thạo theo nhóm năng lực" });
    const level = analysis.getByRole("combobox", { name: "Mức" });
    await expect(level.getByRole("option")).toContainText(["Tất cả mức", "Xuất sắc", "Giỏi", "Khá", "Trung bình", "Yếu"]);
    await level.selectOption({ label: "Khá" });
    await shot(page, "STU-COMP-05-muc-do");
  });

  test("STU-COMP-07 · Theo dõi năng lực theo học kỳ", async ({ page }) => {
    await openStudent(page, "competency");
    const region = page.getByRole("region", { name: "Theo dõi năng lực theo học kỳ" });
    await expect(region).toBeVisible();
    const rows = region.getByRole("table").getByRole("row");
    expect(await rows.count()).toBeGreaterThan(2);
    await region.scrollIntoViewIfNeeded();
    await shot(page, "STU-COMP-07-theo-hoc-ky");
  });

  test("STU-COMP-08 · Tìm kiếm kỹ năng", async ({ page }) => {
    await openStudent(page, "competency");
    const analysis = page.getByRole("region", { name: "Bảng phân tích mức độ thành thạo theo nhóm năng lực" });
    await analysis.getByRole("searchbox", { name: "Tìm kỹ năng" }).fill("dữ liệu");
    await expect(analysis).toContainText(/dữ liệu/i);
    await shot(page, "STU-COMP-08-tim-ky-nang");
  });

  test("STU-COMP-09 · Lọc kỹ năng", async ({ page }) => {
    await openStudent(page, "competency");
    const analysis = page.getByRole("region", { name: "Bảng phân tích mức độ thành thạo theo nhóm năng lực" });
    await analysis.getByRole("combobox", { name: "Độ tin cậy" }).selectOption({ label: "Cao" });
    await analysis.getByRole("checkbox", { name: "Chỉ kỹ năng cần củng cố" }).check();
    await expect(analysis.getByRole("checkbox", { name: "Chỉ kỹ năng cần củng cố" })).toBeChecked();
    await shot(page, "STU-COMP-09-loc-ky-nang");
  });

  test("STU-COMP-01 · Gửi yêu cầu đánh giá năng lực", async ({ page }) => {
    test.setTimeout(180_000);
    await waitOutCooldown(page.request);
    await openStudent(page, "competency");
    const before = (await latestAssessment(page.request)).assessment?.id;
    await page.getByRole("button", { name: "Đánh giá lại" }).first().click();
    const dialog = page.getByRole("dialog");
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Đánh giá|Xác nhận|Tiếp tục/ }).last().click();
    await expect.poll(async () => (await latestAssessment(page.request)).assessment?.id, { timeout: 30_000 }).not.toBe(before);
    await aiSettled(page.request);
    await page.reload();
    await expect(page.getByRole("region", { name: "Nhận xét từ EduPath AI" }).getByRole("heading", { name: "Điểm mạnh" })).toBeVisible();
    await shot(page, "STU-COMP-01-danh-gia");
  });

  test("STU-COMP-10 · Tạo lại nhận xét AI", async ({ page }) => {
    await openStudent(page, "competency");
    const latest = (await latestAssessment(page.request)).assessment!;
    const button = page.getByRole("button", { name: "Tạo lại nhận xét" });
    if (await button.isVisible().catch(() => false)) {
      await button.click();
    } else {
      // The button shows when a comment can be written again; the page calls the same endpoint.
      const response = await page.request.post(`/api/student/competency-assessments/${latest.id}/ai`, { headers: WRITE_HEADERS });
      expect([202, 409]).toContain(response.status());
    }
    await aiSettled(page.request);
    await page.reload();
    const panel = page.getByRole("region", { name: "Nhận xét từ EduPath AI" });
    await expect(panel.getByRole("heading", { name: "Bước tiếp theo" })).toBeVisible();
    await panel.scrollIntoViewIfNeeded();
    await shot(page, "STU-COMP-10-nhan-xet-ai");
  });
});

test.describe("Sinh viên K30", () => {
  test.use(signedInAs("sv_k30"));

  test("STU-COMP-11 · Xóa kết quả đánh giá", async ({ page }) => {
    test.setTimeout(180_000);
    await openStudent(page, "competency");
    await page.getByRole("button", { name: "Xóa kết quả đánh giá" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await shot(page, "STU-COMP-11-xac-nhan-xoa");
    // Deleting also withdraws the consent to the assessment; the next one asks for it again.
    await expect(dialog.getByRole("heading", { name: "Xóa kết quả đánh giá" })).toBeVisible();
    await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect.poll(async () => (await latestAssessment(page.request)).assessment ?? null).toBeNull();
    // The other tests of K30 need a result again.
    await assess(page.request);
  });
});

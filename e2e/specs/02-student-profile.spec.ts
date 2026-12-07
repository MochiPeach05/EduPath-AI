// Hồ sơ, bảng điểm và Khảo sát nhanh của sinh viên (STU-PROF-01…08).
// Sinh viên mới (sv_moi) chọn chuyên ngành, import bảng điểm PDF tổng hợp, đổi chuyên ngành, cập nhật rồi xóa bảng điểm.
import type { Page } from "@playwright/test";
import { expect, fixtureFile, openStudent, shot, signedInAs, test } from "../support/fixtures.js";

test.describe.configure({ mode: "serial" });

/** Chooses the PDF and confirms what the page asks before importing (ownership, policy). */
async function choosePdf(page: Page, file: string) {
  await page.locator('input[type="file"]').first().setInputFiles(file);
  const confirmations = page.getByRole("main").getByRole("checkbox");
  for (let index = 0; index < await confirmations.count(); index += 1) {
    const box = confirmations.nth(index);
    if (await box.isVisible() && !(await box.isChecked())) await box.check();
  }
}

test.describe("Sinh viên mới: hồ sơ và bảng điểm", () => {
  test.use(signedInAs("sv_moi"));

  test("STU-PROF-05 · Xem hồ sơ cá nhân", async ({ page }) => {
    await openStudent(page, "profile");
    await expect(page.getByRole("heading", { name: "Hồ sơ và bảng điểm", level: 1 })).toBeVisible();
    const main = page.getByRole("main");
    await expect(main).toContainText("2374802010901");
    await expect(main).toContainText("Công nghệ thông tin");
    await expect(main).toContainText("71K29CNTT99");
    await shot(page, "STU-PROF-05-ho-so");
  });

  test("STU-PROF-01 · Import bảng điểm PDF", async ({ page }) => {
    await openStudent(page, "profile");
    await page.getByRole("radio", { name: "Công nghệ phần mềm" }).check();
    await choosePdf(page, fixtureFile("bang-diem-sv_moi.pdf"));
    await shot(page, "STU-PROF-01-chon-tep");
    await page.getByRole("button", { name: "Import bảng điểm" }).click();
    await expect(page.getByRole("button", { name: "Cập nhật bảng điểm" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: /^HK1 2023–2024/ })).toBeVisible();
    await shot(page, "STU-PROF-01-bang-diem");
  });

  test("STU-PROF-04 · Chỉnh sửa thông tin cá nhân (chuyên ngành)", async ({ page }) => {
    await openStudent(page, "profile");
    await page.getByRole("button", { name: "Đổi" }).click();
    await page.getByRole("radio", { name: "Công nghệ dữ liệu" }).check();
    await shot(page, "STU-PROF-04-doi-chuyen-nganh");
    await page.getByRole("button", { name: /^(Lưu|Lưu chuyên ngành|Xác nhận)$/ }).first().click();
    await expect(page.getByRole("main").getByText("Công nghệ dữ liệu", { exact: true })).toBeVisible();
  });

  test("STU-PROF-02 · Cập nhật bảng điểm", async ({ page }) => {
    await openStudent(page, "profile");
    const before = await page.getByRole("main").locator("time").first().textContent();
    await page.getByRole("button", { name: "Cập nhật bảng điểm" }).click();
    await choosePdf(page, fixtureFile("bang-diem-sv_moi.pdf"));
    const confirm = page.getByRole("button", { name: /^(Import bảng điểm|Cập nhật|Xác nhận)/ }).last();
    if (await confirm.isVisible()) await confirm.click();
    await expect(page.getByRole("button", { name: "Cập nhật bảng điểm" })).toBeVisible({ timeout: 30_000 });
    await shot(page, "STU-PROF-02-cap-nhat");
    expect(before).toBeTruthy();
  });

  test("STU-PROF-03 · Xóa bảng điểm", async ({ page }) => {
    await openStudent(page, "profile");
    await page.getByRole("button", { name: "Xóa bảng điểm" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await shot(page, "STU-PROF-03-xac-nhan-xoa");
    await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect(page.getByRole("button", { name: "Import bảng điểm" })).toBeVisible();
    const transcript = await page.request.get("/api/student/transcript");
    expect((await transcript.json()).transcript).toBeNull();
  });
});

test.describe("Khảo sát nhanh", () => {
  test.use(signedInAs("sv_k29"));

  test("STU-PROF-06 · Thực hiện khảo sát định hướng", async ({ page }) => {
    await openStudent(page, "career");
    const survey = page.getByRole("region", { name: "Khảo sát nhanh" });
    await survey.getByRole("radio", { name: "Web" }).check();
    await survey.getByRole("checkbox", { name: /Web back-end/ }).check();
    await survey.getByRole("checkbox", { name: /Cơ sở dữ liệu/ }).check();
    await survey.getByRole("radio", { name: "Đi làm ngay" }).check();
    await survey.getByRole("radio", { name: "5–10 giờ" }).check();
    await survey.getByRole("radio", { name: "Đọc hiểu tốt" }).check();
    await survey.getByRole("checkbox", { name: /Tôi đồng ý/ }).check();
    await shot(page, "STU-PROF-06-khao-sat");
    await survey.getByRole("button", { name: "Lưu khảo sát" }).click();
    await expect(page.getByRole("main")).toContainText(/Đã lưu|đã lưu/);
    const saved = await page.request.get("/api/student/survey");
    expect(saved.ok()).toBeTruthy();
    const { survey: answers } = await saved.json();
    expect(answers.answers).toMatchObject({ field: "web", goal: "work" });
    expect(answers.interestTech).toEqual(expect.arrayContaining(["web_backend"]));
  });

  test("STU-PROF-07 · Chỉnh sửa câu trả lời khảo sát", async ({ page }) => {
    await openStudent(page, "career");
    // Saved answers show as a summary; "Chỉnh sửa khảo sát" opens the form again.
    await page.getByRole("button", { name: "Chỉnh sửa khảo sát" }).first().click();
    const survey = page.getByRole("region", { name: "Khảo sát nhanh" });
    await survey.getByRole("radio", { name: "AI, dữ liệu" }).check();
    await survey.getByRole("button", { name: "Lưu khảo sát" }).click();
    await expect(page.getByRole("main")).toContainText(/Đã lưu|đã lưu/);
    await expect.poll(async () => (await (await page.request.get("/api/student/survey")).json()).survey?.answers?.field).toBe("data");
    await shot(page, "STU-PROF-07-sua-khao-sat");
  });

  test("STU-PROF-08 · Xóa câu trả lời khảo sát", async ({ page }) => {
    await openStudent(page, "career");
    await page.getByRole("button", { name: "Chỉnh sửa khảo sát" }).first().click();
    await page.getByRole("button", { name: "Xóa câu trả lời" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Xóa câu trả lời khảo sát");
    await shot(page, "STU-PROF-08-xac-nhan-xoa");
    await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
    await expect.poll(async () => (await (await page.request.get("/api/student/survey")).json()).survey ?? null).toBeNull();
    await shot(page, "STU-PROF-08-xoa-khao-sat");
  });
});

// Tổng quan và thông báo của sinh viên (STU-PROG-01…03, STU-NOTI-01…07). Thông báo của sinh viên K29 do chính hệ thống tạo
// trong lần chạy: kết quả AI (nhận xét năng lực, lời khuyên xét tốt nghiệp, lộ trình AI) và cảnh báo tiến độ.
import type { Locator, Page } from "@playwright/test";
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("sv_k29"));

/**
 * A button on the lower edge of the bell (Đánh dấu tất cả đã đọc, Xóa, Hoàn tác), pressed from the keyboard as a keyboard
 * user does. The 2026-12-07 run found the corner robot of Trợ lý AI over that edge at 1366×768, taking the mouse click
 * (LỖI-01, fixed 2026-12-11); 63-giao-dien.spec.ts checks the mouse on its own.
 */
async function press(page: Page, button: Locator) {
  await button.focus();
  await page.keyboard.press("Enter");
}

type Notification = { id: string; title: string; type: string; read: boolean };
async function notifications(page: Page, filter = "all"): Promise<{ items: Notification[]; unread: number }> {
  return (await page.request.get(`/api/student/notifications?filter=${filter}&limit=50`)).json();
}
async function openBell(page: Page) {
  await openStudent(page, "overview");
  await page.getByRole("button", { name: /^Thông báo/ }).first().click();
  const bell = page.getByRole("dialog", { name: /^Thông báo/ });
  await expect(bell).toBeVisible();
  return bell;
}

test("STU-PROG-01 · Xem dashboard cá nhân", async ({ page }) => {
  await openStudent(page, "overview");
  await expect(page.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^GPA tích lũy \d,\d+\s*\/ 4/ })).toBeVisible();
  for (const name of ["Tiến độ học tập", "Học kỳ này và học kỳ tới", "Xét tốt nghiệp", "Năng lực và vị trí nghề nghiệp mục tiêu",
    "Điểm trung bình theo học kỳ", "Hỏi nhanh Trợ lý AI"]) {
    await expect(page.getByRole("region", { name })).toBeVisible();
  }
  await shot(page, "STU-PROG-01-tong-quan");
  await shot(page, "STU-PROG-01-tong-quan-toan-trang", { fullPage: true });
  // Hỏi nhanh opens Trợ lý AI with the question asked.
  const quick = page.getByRole("region", { name: "Hỏi nhanh Trợ lý AI" });
  await quick.getByRole("textbox", { name: "Câu hỏi cho Trợ lý AI" }).fill("Mình còn nợ môn nào không?");
  await quick.getByRole("button", { name: "Hỏi" }).click();
  await expect(page.getByRole("heading", { name: "Trợ lý AI", level: 1 })).toBeVisible();
  await expect(page.getByRole("list", { name: "Nội dung cuộc trò chuyện" })).toContainText("Mình còn nợ môn nào không?");
});

test("STU-PROG-02 · Xem chi tiết tiến độ cá nhân so với CTĐT", async ({ page }) => {
  await openStudent(page, "overview");
  const progress = page.getByRole("region", { name: "Tiến độ học tập" });
  await expect(progress).toContainText(/TC/);
  await progress.getByRole("button", { name: "Xem chi tiết tiến độ" }).click();
  await expect(page.getByRole("heading", { name: "Lộ trình học tập", level: 1 })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Theo dõi tiến độ" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("region", { name: "Yêu cầu của chương trình" })).toBeVisible();
  await shot(page, "STU-PROG-02-chi-tiet-tien-do");
});

test("STU-PROG-03 · Xem cảnh báo chậm tiến độ", async ({ page }) => {
  await openStudent(page, "overview");
  const warning = page.getByRole("region", { name: "Cảnh báo chậm tiến độ" });
  await expect(warning).toContainText("Nguy cơ chậm tiến độ");
  await expect(warning).toContainText(/còn thiếu \d+ học phần/);
  await warning.scrollIntoViewIfNeeded();
  await shot(page, "STU-PROG-03-canh-bao-cham-tien-do");
  await warning.getByRole("button", { name: "Xem Theo dõi tiến độ" }).click();
  await expect(page.getByRole("heading", { name: "Lộ trình học tập", level: 1 })).toBeVisible();
});

test("STU-NOTI-01 · Nhận thông báo", async ({ page }) => {
  await openStudent(page, "overview");
  const { items, unread } = await notifications(page);
  expect(unread).toBeGreaterThan(0);
  // The system wrote them itself during the run: AI results and progress warnings.
  expect(items.map((item) => item.title)).toContain("Nhận xét năng lực đã sẵn sàng");
  expect(items.some((item) => item.type === "warn")).toBeTruthy();
  await expect(page.getByRole("button", { name: `Thông báo, ${unread} chưa đọc` })).toBeVisible();
  await shot(page, "STU-NOTI-01-chuong-thong-bao");
});

test("STU-NOTI-02 · Xem danh sách thông báo", async ({ page }) => {
  const bell = await openBell(page);
  const { items } = await notifications(page);
  await expect(bell.getByRole("list").first().getByRole("listitem")).toHaveCount(Math.min(items.length, 50));
  await expect(bell).toContainText("Nhận xét năng lực đã sẵn sàng");
  await shot(page, "STU-NOTI-02-danh-sach");
});

test("STU-NOTI-06 · Lọc thông báo", async ({ page }) => {
  const bell = await openBell(page);
  const filters = bell.getByRole("group", { name: "Lọc thông báo" });
  await filters.getByRole("button", { name: "Kết quả AI" }).click();
  await expect(filters.getByRole("button", { name: "Kết quả AI" })).toHaveAttribute("aria-pressed", "true");
  const ai = (await notifications(page, "ai")).items.length;
  await expect(bell.getByRole("list").first().getByRole("listitem")).toHaveCount(ai);
  await shot(page, "STU-NOTI-06-loc-ket-qua-ai");
  await filters.getByRole("button", { name: "Cảnh báo" }).click();
  const warnings = (await notifications(page, "warn")).items.length;
  await expect(bell.getByRole("list").first().getByRole("listitem")).toHaveCount(warnings);
  await expect(bell.getByRole("list").first()).not.toContainText("Nhận xét năng lực đã sẵn sàng");
});

test("STU-NOTI-03 · Xem chi tiết thông báo", async ({ page }) => {
  const bell = await openBell(page);
  await bell.getByRole("button", { name: /^Nhận xét năng lực đã sẵn sàng/ }).click();
  const detail = bell.getByRole("article", { name: "Nhận xét năng lực đã sẵn sàng" });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("Kết quả AI");
  await shot(page, "STU-NOTI-03-chi-tiet");
  // The notification links to its page.
  await detail.getByRole("button", { name: "Mở Đánh giá năng lực" }).click();
  await expect(page.getByRole("heading", { name: "Đánh giá năng lực", level: 1 })).toBeVisible();
});

test("STU-NOTI-04 · Đánh dấu thông báo đã đọc", async ({ page }) => {
  const bell = await openBell(page);
  const target = (await notifications(page)).items.find((item) => item.title === "Nhận xét năng lực đã sẵn sàng")!;
  // Opened in STU-NOTI-03, so read; mark it unread, then read again from its detail.
  await bell.getByRole("button", { name: /^Nhận xét năng lực đã sẵn sàng/ }).click();
  const detail = bell.getByRole("article", { name: "Nhận xét năng lực đã sẵn sàng" });
  await detail.getByRole("button", { name: "Đánh dấu chưa đọc" }).click();
  await expect.poll(async () => (await notifications(page)).items.find((item) => item.id === target.id)?.read).toBe(false);
  await detail.getByRole("button", { name: "Đánh dấu đã đọc" }).click();
  await expect.poll(async () => (await notifications(page)).items.find((item) => item.id === target.id)?.read).toBe(true);
  await bell.getByRole("button", { name: "‹ Quay lại danh sách" }).click();
  await shot(page, "STU-NOTI-04-truoc-doc-tat-ca");
  await press(page, bell.getByRole("button", { name: "Đánh dấu tất cả đã đọc" }));
  await expect.poll(async () => (await notifications(page)).unread).toBe(0);
  await expect(page.getByRole("button", { name: /^Thông báo/ }).first()).not.toHaveAccessibleName(/chưa đọc/);
});

test("STU-NOTI-05 · Xóa thông báo", async ({ page }) => {
  const bell = await openBell(page);
  const before = (await notifications(page)).items;
  const target = before.find((item) => item.type === "warn")!;
  const openTarget = () => bell.getByRole("button", { name: new RegExp(`^${target.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
  const stored = async () => (await notifications(page)).items.some((item) => item.id === target.id);
  const toast = page.getByRole("status").filter({ hasText: "Đã xóa thông báo." });
  // "Hoàn tác" is offered for 10 s after a delete (UNDO_MS): check the server and undo at once, before anything slow such as
  // a screenshot (on a busy machine the two together took longer than the toast lasts).
  await openTarget();
  await press(page, bell.getByRole("article").getByRole("button", { name: "Xóa" }));
  await expect(toast).toBeVisible();
  await expect.poll(stored, { intervals: [100, 200, 300] }).toBe(false);
  await press(page, toast.getByRole("button", { name: "Hoàn tác" }));
  await expect.poll(stored).toBe(true);
  // Delete for good; the screenshot shows the toast of this delete.
  await openTarget();
  await press(page, bell.getByRole("article").getByRole("button", { name: "Xóa" }));
  await expect(toast).toBeVisible();
  await shot(page, "STU-NOTI-05-da-xoa");
  await expect.poll(async () => (await notifications(page)).items.length).toBe(before.length - 1);
});

// Tìm kiếm thông báo (STU-NOTI-07, làm ngày 11/12/2026 sau lần chạy 07/12 ghi nhận "chưa thực hiện"): ô "Tìm thông báo" dưới
// tiêu đề tìm theo từ trong tiêu đề và nội dung, có dấu hay không dấu, hoa hay thường đều như nhau, trong bộ lọc đang chọn.
test("STU-NOTI-07 · Tìm kiếm thông báo", async ({ page }) => {
  const bell = await openBell(page);
  const list = bell.getByRole("list").first();
  const filters = bell.getByRole("group", { name: "Lọc thông báo" });
  const box = bell.getByRole("searchbox", { name: "Tìm thông báo" });
  const search = async (q: string, filter = "all") =>
    ((await (await page.request.get(`/api/student/notifications?filter=${filter}&limit=50&q=${encodeURIComponent(q)}`)).json()) as { items: Notification[] }).items;
  // "Nothing found" shows once on screen (a paragraph) and once in the hidden status line that screen readers read out.
  const saysNothing = async (text: string) => {
    await expect(bell.getByRole("paragraph").filter({ hasText: /^Không tìm thấy/ })).toHaveText(text);
    await expect(bell.getByRole("status")).toHaveText(text);
  };
  const all = (await notifications(page)).items;
  // The API: words without tones or in capitals find the same notifications as with tones.
  const toned = await search("nhận xét năng lực");
  expect(toned.map((item) => item.title)).toContain("Nhận xét năng lực đã sẵn sàng");
  expect((await search("NHAN XET nang luc")).map((item) => item.id)).toEqual(toned.map((item) => item.id));
  expect(toned.length).toBeLessThan(all.length);
  // The box: typed without tones, the list keeps only those notifications.
  await box.fill("NHAN XET nang luc");
  await expect(list.getByRole("listitem")).toHaveCount(toned.length);
  await expect(list).toContainText("Nhận xét năng lực đã sẵn sàng");
  await shot(page, "STU-NOTI-07-tim-khong-dau");
  // The search keeps to the filter chosen: Kết quả AI still finds it, Cảnh báo has none of it and says so.
  await filters.getByRole("button", { name: "Kết quả AI" }).click();
  await expect(list.getByRole("listitem")).toHaveCount((await search("NHAN XET nang luc", "ai")).length);
  await expect(list).toContainText("Nhận xét năng lực đã sẵn sàng");
  expect(await search("NHAN XET nang luc", "warn")).toEqual([]);
  await filters.getByRole("button", { name: "Cảnh báo" }).click();
  await saysNothing("Không tìm thấy thông báo nào có “NHAN XET nang luc” trong mục Cảnh báo.");
  // Words no notification holds: the popover says so.
  await filters.getByRole("button", { name: "Tất cả" }).click();
  await box.fill("zzqq không tồn tại");
  await saysNothing("Không tìm thấy thông báo nào có “zzqq không tồn tại”.");
  await shot(page, "STU-NOTI-07-khong-ket-qua");
  // Emptying the box brings the whole list back; Esc empties it first and leaves the popover open.
  await bell.getByRole("button", { name: "Xóa nội dung tìm kiếm" }).click();
  await expect(box).toHaveValue("");
  await expect(list.getByRole("listitem")).toHaveCount(Math.min(all.length, 50));
  await box.fill("lo trinh");
  await box.press("Escape");
  await expect(box).toHaveValue("");
  await expect(bell).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(Math.min(all.length, 50));
});

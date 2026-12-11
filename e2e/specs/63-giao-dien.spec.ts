// Kiểm thử giao diện: không nút nào của ô Thông báo, menu tài khoản và các hộp thoại bị phần tử khác che (bấm chuột vào giữa
// nút phải trúng chính nút đó), ở màn hình laptop 1366×768 và điện thoại 360 px. Lần chạy ngày 07/12/2026 phát hiện robot Trợ
// lý AI ở góc phải che nút "Đánh dấu tất cả đã đọc" của ô Thông báo, ở cả hai kích thước (LỖI-01, sửa ngày 11/12/2026: ô
// đang mở của thanh đầu trang nằm trên robot).
import type { Locator, Page } from "@playwright/test";
import { BASE_URL } from "../support/environment.js";
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";

test.use(signedInAs("sv_k31"));

/** Visible buttons of `scope` whose middle point is covered by another element, with what covers them. A button scrolled
 * out of its own scrolling box (a row of filter chips wider than a phone) is not counted: it is reached by scrolling. */
async function coveredButtons(scope: Locator): Promise<{ button: string; coveredBy: string }[]> {
  return scope.evaluate((root) => {
    const covered: { button: string; coveredBy: string }[] = [];
    const clipped = (element: HTMLElement, x: number, y: number) => {
      for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (!/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) continue;
        const box = node.getBoundingClientRect();
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) return true;
      }
      return false;
    };
    for (const button of Array.from(root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea"))) {
      const rect = button.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1 || !button.checkVisibility()) continue;
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight || clipped(button, x, y)) continue;
      const top = document.elementFromPoint(x, y);
      if (!top || top === button || button.contains(top)) continue;
      const name = (button.getAttribute("aria-label") ?? button.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
      const by = top.closest("[class]")?.getAttribute("class")?.split(/\s+/)[0] ?? top.tagName.toLowerCase();
      covered.push({ button: name, coveredBy: `${top.tagName.toLowerCase()}.${by}` });
    }
    return covered;
  });
}

async function openBell(page: Page) {
  // One notification unread at least, so the lower edge shows "Đánh dấu tất cả đã đọc".
  const list = await (await page.request.get("/api/student/notifications?filter=all&limit=5")).json() as { items: { id: string; read: boolean }[] };
  expect(list.items.length, "sinh viên có thông báo").toBeGreaterThan(0);
  if (list.items.every((item) => item.read)) {
    expect((await page.request.post(`/api/student/notifications/${list.items[0]!.id}/unread`, { data: {}, headers: { origin: BASE_URL } })).ok()).toBeTruthy();
  }
  await openStudent(page, "overview");
  await expect(page.getByRole("button", { name: /^Thông báo, \d+ chưa đọc$/ })).toBeVisible();
  await page.getByRole("button", { name: /^Thông báo/ }).first().click();
  const bell = page.getByRole("dialog", { name: /^Thông báo/ });
  await expect(bell).toBeVisible();
  // Wait until the list is read (the lower edge holds "Đánh dấu tất cả đã đọc" while some are unread).
  await expect(bell.getByRole("list").first()).toBeVisible();
  await page.waitForTimeout(800);
  return bell;
}

for (const size of [{ width: 1366, height: 768, label: "1366×768" }, { width: 360, height: 780, label: "360 px" }]) {
  test.describe(`Màn hình ${size.label}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test(`Giao diện · Ô Thông báo không bị che (${size.label})`, async ({ page }) => {
      const bell = await openBell(page);
      const covered = await coveredButtons(bell);
      test.info().annotations.push({ type: "covered", description: JSON.stringify(covered) });
      await shot(page, `GIAO-DIEN-thong-bao-${size.width}`);
      expect(covered, "nút trong ô Thông báo bị phần tử khác che").toEqual([]);
    });

    test(`Giao diện · Menu tài khoản không bị che (${size.label})`, async ({ page }) => {
      await openStudent(page, "overview");
      await expect(page.locator(".ar-root")).toBeVisible();
      await page.getByRole("button", { name: /^Tài khoản / }).click();
      const menu = page.locator("#student-account-menu");
      await expect(menu).toBeVisible();
      await page.waitForTimeout(500);
      const covered = await coveredButtons(menu);
      test.info().annotations.push({ type: "covered", description: JSON.stringify(covered) });
      expect(covered, "nút trong menu tài khoản bị phần tử khác che").toEqual([]);
    });

    test(`Giao diện · Hộp thoại chi tiết vị trí nghề nghiệp không bị che (${size.label})`, async ({ page }) => {
      await openStudent(page, "career");
      await page.getByRole("button", { name: /^Xem chi tiết / }).first().click();
      const dialog = page.getByRole("dialog").last();
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(500);
      const covered = await coveredButtons(dialog);
      test.info().annotations.push({ type: "covered", description: JSON.stringify(covered) });
      expect(covered, "nút trong hộp thoại bị phần tử khác che").toEqual([]);
    });
  });
}

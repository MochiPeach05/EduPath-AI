// Kiểm thử khả năng tương thích (phi chức năng): trang chính của từng khu vực trên Chrome, Edge, Firefox và WebKit (nhân của
// Safari), ở 5 độ rộng màn hình từ điện thoại 360 px đến màn hình 1920 px. Mỗi trang phải hiện tiêu đề, không tràn ngang,
// không có lỗi JavaScript. Chạy: npm run test:e2e -- --project=compat-chrome --project=compat-edge --project=compat-firefox --project=compat-webkit
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { SHOTS_DIR } from "../support/environment.js";
import { expect, signedInAs, test } from "../support/fixtures.js";
import { COMPAT_PAGES, WIDTHS, slugOf } from "../support/pages.js";

const COMPAT_SHOTS = join(SHOTS_DIR, "tuong-thich");
mkdirSync(COMPAT_SHOTS, { recursive: true });

for (const site of COMPAT_PAGES) {
  test(`Tương thích · ${site.area} · ${site.name}`, async ({ browser }, testInfo) => {
    test.setTimeout(120_000);
    const browserName = testInfo.project.name.replace(/^compat-/, "");
    const context = await browser.newContext({ ...(site.account ? signedInAs(site.account) : {}), locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const rows: { width: number; heading: boolean; overflow: number; loadMs: number }[] = [];
    for (const size of WIDTHS) {
      await page.setViewportSize({ width: size.width, height: size.height });
      const started = Date.now();
      await page.goto(site.url);
      const heading = page.getByRole("heading", { level: 1 }).first();
      await expect(heading, `${size.label}: tiêu đề trang`).toBeVisible({ timeout: 30_000 });
      const loadMs = Date.now() - started;
      await page.waitForTimeout(400);
      // Sideways scroll of the whole page (a table or code block may scroll inside its own box).
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      rows.push({ width: size.width, heading: true, overflow, loadMs });
      expect.soft(overflow, `${size.label}: trang tràn ngang ${overflow} px`).toBeLessThanOrEqual(1);
      if (size.width === 360 || size.width === 1366) {
        await page.screenshot({ path: join(COMPAT_SHOTS, `${browserName}-${slugOf(site)}-${size.width}.png`), animations: "disabled" });
      }
    }
    testInfo.annotations.push({ type: "compat", description: JSON.stringify({ browser: browserName, version: browser.version(), page: site.name, url: site.url, rows, errors }) });
    expect(errors, "lỗi JavaScript trên trang").toEqual([]);
    await context.close();
  });
}

// Trang công khai, đăng nhập và đăng xuất (STU-HOME-01…04, STU-AUTH-01/02, AD-AUTH-01/02).
// Đăng nhập thật cần Microsoft: kịch bản kiểm tra yêu cầu chuyển hướng (client_id, redirect_uri, PKCE, state) và chặn
// trang của Microsoft bằng một trang giả, không gửi gì tới Microsoft.
import { join } from "node:path";
import { STATE_DIR } from "../support/environment.js";
import { CLIENT_ID_FOR_TESTS, expect, shot, test } from "../support/fixtures.js";

async function interceptMicrosoft(page: import("@playwright/test").Page) {
  let authorizeUrl: URL | null = null;
  await page.route(/login\.microsoftonline\.com/, async (route) => {
    authorizeUrl = new URL(route.request().url());
    await route.fulfill({ status: 200, contentType: "text/html", body: "<title>Microsoft (giả lập)</title><h1>Trang đăng nhập Microsoft giả lập</h1>" });
  });
  return () => authorizeUrl;
}

test.describe("Trang công khai", () => {
  test("STU-HOME-01 · Xem trang chủ", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hiểu mình hơn");
    await expect(page.getByRole("navigation", { name: "Điều hướng trang chủ" })).toBeVisible();
    for (const name of ["Về EduPath AI", "Tính năng", "Cách hoạt động", "Câu hỏi thường gặp"]) {
      await expect(page.getByRole("navigation", { name: "Điều hướng trang chủ" }).getByRole("link", { name })).toBeVisible();
    }
    await shot(page, "STU-HOME-01-trang-chu");
    await page.getByRole("link", { name: "Bắt đầu hành trình" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Đăng nhập bằng Microsoft" })).toBeVisible();
  });

  test("STU-HOME-02 · Xem chính sách bảo mật", async ({ page }) => {
    await page.goto("/chinh-sach-va-dieu-khoan");
    await expect(page.getByRole("heading", { name: "Chính sách & Điều khoản", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Chính sách bảo mật" })).toBeVisible();
    await page.getByRole("button", { name: "Bảng điểm của bạn" }).first().click();
    await expect(page.getByRole("heading", { name: "Bảng điểm của bạn" }).first()).toBeVisible();
    await shot(page, "STU-HOME-02-chinh-sach-bao-mat");
  });

  test("STU-HOME-03 · Xem điều khoản sử dụng", async ({ page }) => {
    await page.goto("/chinh-sach-va-dieu-khoan");
    await expect(page.getByRole("heading", { name: "Điều khoản sử dụng" })).toBeVisible();
    await page.getByRole("button", { name: "Quy tắc sử dụng" }).click();
    await expect(page.getByRole("heading", { name: "Quy tắc sử dụng" }).first()).toBeVisible();
    await shot(page, "STU-HOME-03-dieu-khoan");
  });

  test("STU-HOME-04 · Xem câu hỏi thường gặp", async ({ page }) => {
    await page.goto("/cau-hoi-thuong-gap");
    await expect(page.getByRole("heading", { name: "Câu hỏi thường gặp", level: 1 })).toBeVisible();
    const question = page.locator("details summary, [aria-expanded]").first();
    await question.click();
    await shot(page, "STU-HOME-04-cau-hoi-thuong-gap");
  });

  test("Trang không tồn tại hiển thị thông báo 404", async ({ page }) => {
    await page.goto("/khong-co-trang-nay");
    await expect(page.locator("body")).toContainText(/không tìm thấy|404/i);
  });
});

test.describe("Đăng nhập bằng Microsoft", () => {
  test("STU-AUTH-01 · Đăng nhập Microsoft (sinh viên)", async ({ page, request }) => {
    const start = await request.get("/api/auth/microsoft/start?portal=student&returnTo=%2Fdashboard", { maxRedirects: 0 });
    expect([302, 303]).toContain(start.status());
    const location = new URL(start.headers().location!);
    expect(location.hostname).toBe("login.microsoftonline.com");
    expect(location.searchParams.get("client_id")).toBe(CLIENT_ID_FOR_TESTS);
    expect(location.searchParams.get("response_type")).toBe("code");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("state")).toBeTruthy();
    expect(location.searchParams.get("redirect_uri")).toContain("/api/auth/microsoft/callback");
    const authorize = await interceptMicrosoft(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Chào mừng đến với EduPath AI!" })).toBeVisible();
    await shot(page, "STU-AUTH-01-dang-nhap");
    await page.getByRole("button", { name: "Đăng nhập bằng Microsoft" }).click();
    await expect.poll(() => authorize()?.hostname ?? null).toBe("login.microsoftonline.com");
    expect(authorize()!.searchParams.get("client_id")).toBe(CLIENT_ID_FOR_TESTS);
  });

  test("AD-AUTH-01 · Đăng nhập quản trị bằng Microsoft", async ({ page }) => {
    const authorize = await interceptMicrosoft(page);
    await page.goto("/quantri");
    await expect(page.getByRole("heading", { name: "Đăng nhập quản trị" })).toBeVisible();
    await shot(page, "AD-AUTH-01-dang-nhap-quan-tri");
    await page.getByRole("button", { name: "Đăng nhập bằng Microsoft" }).click();
    await expect.poll(() => authorize()?.hostname ?? null).toBe("login.microsoftonline.com");
    expect(authorize()!.searchParams.get("client_id")).toBe(CLIENT_ID_FOR_TESTS);
  });

  test("Callback từ chối yêu cầu không có state hợp lệ", async ({ request }) => {
    const response = await request.get("/api/auth/microsoft/callback?code=gia&state=gia", { maxRedirects: 0 });
    expect(response.status()).toBeGreaterThanOrEqual(300);
    const me = await request.get("/api/auth/me");
    if (me.status() === 200) expect(JSON.stringify(await me.json())).not.toContain("\"role\"");
    else expect(me.status()).toBe(401);
  });
});

test.describe("Đăng xuất", () => {
  test.describe("sinh viên", () => {
    test.use({ storageState: join(STATE_DIR, "sv_k31-logout.json") });
    test("STU-AUTH-02 · Đăng xuất (sinh viên)", async ({ page }) => {
      const microsoft = await interceptMicrosoft(page);
      await page.goto("/dashboard");
      await expect(page.getByRole("heading", { name: "Tổng quan", level: 1 })).toBeVisible();
      await page.getByRole("button", { name: /^Tài khoản / }).click();
      await shot(page, "STU-AUTH-02-menu-tai-khoan");
      await page.getByRole("button", { name: "Đăng xuất" }).click();
      // The session ends here, then Microsoft signs the account out and comes back to the site.
      await expect.poll(() => microsoft()?.pathname ?? null).toMatch(/\/oauth2\/v2\.0\/logout$/);
      expect(microsoft()!.searchParams.get("post_logout_redirect_uri")).toContain("127.0.0.1");
      const me = await page.request.get("/api/student/profile");
      expect(me.status()).toBe(401);
    });
  });
  test.describe("quản trị", () => {
    test.use({ storageState: join(STATE_DIR, "admin-logout.json") });
    test("AD-AUTH-02 · Đăng xuất (quản trị)", async ({ page }) => {
      const microsoft = await interceptMicrosoft(page);
      await page.goto("/quantri/tong-quan");
      await expect(page.getByRole("heading", { name: "Thống kê", level: 1 })).toBeVisible();
      await page.getByRole("banner").getByRole("button", { name: "Đăng xuất" }).click();
      await expect.poll(() => microsoft()?.pathname ?? null).toMatch(/\/oauth2\/v2\.0\/logout$/);
      expect(microsoft()!.searchParams.get("post_logout_redirect_uri")).toContain("/quantri");
      const me = await page.request.get("/api/admin/me");
      expect(me.status()).toBe(401);
    });
  });
});

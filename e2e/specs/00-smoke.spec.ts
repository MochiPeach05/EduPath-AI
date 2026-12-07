import { expect, signedInAs, test } from "../support/fixtures.js";

test.describe("Khởi động môi trường kiểm thử", () => {
  test("Máy chủ trả lời /api/health", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).status).toBe("ok");
  });

  test.describe("quản trị viên", () => {
    test.use(signedInAs("admin"));
    test("Phiên đăng nhập của tài khoản quản trị hợp lệ", async ({ request }) => {
      const response = await request.get("/api/admin/me");
      expect(response.status()).toBe(200);
    });
  });

  test.describe("sinh viên", () => {
    test.use(signedInAs("sv_k29"));
    test("Phiên đăng nhập của sinh viên hợp lệ", async ({ request }) => {
      const response = await request.get("/api/student/profile");
      expect(response.status()).toBe(200);
    });
  });
});

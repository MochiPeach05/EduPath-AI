// Kiểm thử bảo mật (phi chức năng): phân quyền theo vai trò trên API, chống giả mạo yêu cầu (Origin), phiên đăng nhập và
// cookie, truy cập dữ liệu của người khác (IDOR), kiểm tra đầu vào (JSON hỏng, quá lớn, PDF giả), chèn SQL, chèn mã (XSS) và
// các header bảo mật. Chạy trên máy chủ thử nghiệm cục bộ với tài khoản tổng hợp; không gửi gì ra ngoài.
import type { APIRequestContext, APIResponse } from "@playwright/test";
import { BASE_URL } from "../support/environment.js";
import { account, apiAs, expect, openStudent, POLICY_VERSION, signedInAs, test, type AccountKey } from "../support/fixtures.js";
import { ADMIN_PAGES, PUBLIC_PAGES, STUDENT_PAGES } from "../support/pages.js";

type Role = "anon" | "student" | "lecturer" | "department_head" | "faculty_board" | "advisor" | "admin";
const ACCOUNTS: Record<Exclude<Role, "anon">, AccountKey> = {
  student: "sv_k31", lecturer: "giangvien", department_head: "truongbm", faculty_board: "bcnk", advisor: "cvht", admin: "admin",
};
const ROLES = ["anon", ...Object.keys(ACCOUNTS)] as Role[];
const STAFF: Role[] = ["lecturer", "department_head", "faculty_board", "advisor", "admin"];

/**
 * One row of the matrix: the request and the status each role must get. Writes carry an invalid body: a role allowed to
 * write gets 400 (the input is checked after the role), so nothing is ever created.
 */
type Row = { name: string; method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; data?: unknown; expect: Partial<Record<Role, number>> & { otherStaff?: number } };
const ROWS: Row[] = [
  { name: "Phiên cổng quản trị", method: "GET", path: "/api/admin/me",
    expect: { anon: 401, student: 403, otherStaff: 200 } },
  { name: "Danh sách tài khoản (AD-AUTH-04)", method: "GET", path: "/api/admin/accounts",
    expect: { anon: 401, student: 403, advisor: 403, otherStaff: 200 } },
  { name: "Tạo tài khoản quản trị (AD-AUTH-03): chỉ Quản trị viên", method: "POST", path: "/api/admin/accounts", data: { email: "khong-phai-email", confirmAdmin: true },
    expect: { anon: 401, student: 403, advisor: 403, admin: 400, otherStaff: 403 } },
  { name: "Thống kê (AD-REPORT-01): cố vấn xem lớp của mình", method: "GET", path: "/api/admin/reports/dashboard",
    expect: { anon: 401, student: 403, otherStaff: 200 } },
  { name: "Nhật ký thao tác (AD-REPORT-12)", method: "GET", path: "/api/admin/audit-log",
    expect: { anon: 401, student: 403, otherStaff: 200 } },
  { name: "Danh mục vị trí nghề nghiệp (AD-CAREER-01)", method: "GET", path: "/api/admin/careers",
    expect: { anon: 401, student: 403, otherStaff: 200 } },
  { name: "Thêm lĩnh vực nghề nghiệp (AD-FIELD-04): cố vấn chỉ được xem", method: "POST", path: "/api/admin/careers/fields", data: {},
    expect: { anon: 401, student: 403, advisor: 403, otherStaff: 400 } },
  { name: "Thêm cố vấn học tập (AD-ADV-02): Quản trị viên và Ban chủ nhiệm khoa", method: "POST", path: "/api/admin/advisors", data: {},
    expect: { anon: 401, student: 403, advisor: 403, lecturer: 403, department_head: 403, faculty_board: 400, admin: 400 } },
  { name: "Hồ sơ sinh viên: chỉ chính sinh viên", method: "GET", path: "/api/student/profile",
    expect: { anon: 401, student: 200, otherStaff: 403 } },
  { name: "Kết quả đánh giá năng lực: chỉ chính sinh viên", method: "GET", path: "/api/student/competency-assessments/latest",
    expect: { anon: 401, student: 200, otherStaff: 403 } },
  { name: "Đánh giá năng lực mới: không nhận phiên quản trị", method: "POST", path: "/api/student/competency-assessments", data: { bad: true },
    expect: { anon: 401, otherStaff: 403 } },
];

const contexts = new Map<Role, APIRequestContext>();
test.beforeAll(async ({ playwright }) => {
  for (const role of ROLES) contexts.set(role, await apiAs(playwright, role === "anon" ? null : ACCOUNTS[role as Exclude<Role, "anon">]));
});
test.afterAll(async () => { for (const context of contexts.values()) await context.dispose(); });
const as = (role: Role) => contexts.get(role)!;
const setCookieOf = (response: APIResponse) => response.headersArray()
  .filter((header) => header.name.toLowerCase() === "set-cookie").map((header) => header.value).join("\n");

test.describe("Phân quyền theo vai trò (ma trận API)", () => {
  for (const row of ROWS) {
    test(`Phân quyền · ${row.name}`, async () => {
      const results: string[] = [];
      for (const role of ROLES) {
        const expected = row.expect[role] ?? (STAFF.includes(role) ? row.expect.otherStaff : undefined);
        if (expected === undefined) continue;
        const response = await as(role).fetch(row.path, { method: row.method, data: row.data });
        results.push(`${role}=${response.status()}`);
        expect.soft(response.status(), `${row.method} ${row.path} (${role})`).toBe(expected);
        expect(response.status(), "never a server error").toBeLessThan(500);
      }
      test.info().annotations.push({ type: "matrix", description: `${row.method} ${row.path}: ${results.join(", ")}` });
    });
  }

  test("Máy AI (worker) phải có khóa riêng, phiên đăng nhập không thay được", async () => {
    for (const role of ["anon", "admin", "student"] as Role[]) {
      const response = await as(role).post("/api/worker/competency-assessments/claim", { data: {} });
      expect(response.status(), role).toBe(401);
    }
  });
});

test.describe("Chống giả mạo yêu cầu (CSRF) bằng Origin", () => {
  test("Yêu cầu ghi từ trang web khác hoặc thiếu Origin bị từ chối", async ({ playwright }) => {
    for (const origin of ["https://trang-gia-mao.example", null]) {
      const headers: Record<string, string> = { cookie: account("sv_k31").cookie, "x-consent-policy-version": POLICY_VERSION };
      if (origin) headers.origin = origin;
      const student = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: headers });
      const assess = await student.post("/api/student/competency-assessments", { data: {} });
      expect(assess.status(), `student, Origin ${origin}`).toBe(403);
      expect((await assess.json()).error).toBe("invalid_origin");
      expect((await student.patch("/api/student/profile", { data: { careerPositionId: null } })).status()).toBe(403);
      await student.dispose();
      const adminHeaders: Record<string, string> = { cookie: account("admin").cookie };
      if (origin) adminHeaders.origin = origin;
      const admin = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: adminHeaders });
      const field = await admin.post("/api/admin/careers/fields", { data: {} });
      expect(field.status(), `admin, Origin ${origin}`).toBe(403);
      expect((await field.json()).error).toBe("invalid_origin");
      await admin.dispose();
    }
  });
});

test.describe("Phiên đăng nhập và cookie", () => {
  test("Cookie phiên bị sửa chữ ký không được chấp nhận", async ({ playwright }) => {
    const cookie = account("sv_k31").cookie;
    // The last character of the signature changed.
    const tampered = cookie.replace(/.$/, (last) => (last === "A" ? "B" : "A"));
    expect(tampered).not.toBe(cookie);
    const context = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { cookie: tampered } });
    expect((await context.get("/api/student/profile")).status()).toBe(401);
    expect((await context.get("/api/admin/me")).status()).toBe(401);
    await context.dispose();
  });

  test("Cookie phiên có HttpOnly, Secure, SameSite=Lax và không gửi qua HTTP thường", async ({ playwright }) => {
    const context = await playwright.request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { cookie: account("sv_k31").cookie } });
    // Behind the HTTPS proxy (as on Render): each answer renews the session cookie (rolling) with its flags.
    const secure = setCookieOf(await context.get("/api/auth/me", { headers: { "x-forwarded-proto": "https" } }));
    expect(secure).toMatch(/edupath\.sid=/);
    expect(secure).toMatch(/HttpOnly/i);
    expect(secure).toMatch(/Secure/i);
    expect(secure).toMatch(/SameSite=Lax/i);
    test.info().annotations.push({ type: "cookie", description: secure.replace(/edupath\.sid=[^;]+/, "edupath.sid=…") });
    // Over plain HTTP the server never sends the session cookie.
    expect(setCookieOf(await context.get("/api/auth/me"))).not.toMatch(/edupath\.sid=/);
    await context.dispose();
  });
});

test.describe("Truy cập dữ liệu của sinh viên khác (IDOR)", () => {
  test("Sinh viên không đọc, sửa hay xóa được cuộc trò chuyện và thông báo của người khác", async ({ playwright }) => {
    const owner = as("student");
    const other = await apiAs(playwright, "sv_k30");
    const started = await owner.post("/api/student/assistant/threads", { data: { content: "Câu hỏi riêng của sinh viên K31 để kiểm thử truy cập." } });
    expect(started.status()).toBe(201);
    const { thread, messages } = await started.json() as { thread: { id: string }; messages: { id: string; role: string }[] };
    const answer = messages.find((message) => message.role === "assistant")!;
    await expect.poll(async () => (await (await owner.get(`/api/student/assistant/messages/${answer.id}`)).json()).message.status, { timeout: 60_000 })
      .toBe("completed");
    expect((await other.get(`/api/student/assistant/threads/${thread.id}`)).status()).toBe(404);
    expect((await other.get(`/api/student/assistant/messages/${answer.id}`)).status()).toBe(404);
    expect((await other.post(`/api/student/assistant/messages/${answer.id}/feedback`, { data: { value: 1 } })).status()).toBe(404);
    expect((await other.delete(`/api/student/assistant/threads/${thread.id}`)).status()).toBe(404);
    // The owner still has it, unrated.
    const kept = await owner.get(`/api/student/assistant/messages/${answer.id}`);
    expect(kept.status()).toBe(200);
    expect((await kept.json()).message.feedback).toBeNull();
    const notification = (await (await owner.get("/api/student/notifications?filter=all&limit=5")).json()).items[0] as { id: string } | undefined;
    expect(notification, "sinh viên K31 có thông báo để thử").toBeTruthy();
    expect((await other.post(`/api/student/notifications/${notification!.id}/read`, { data: {} })).status()).toBe(404);
    expect((await other.delete(`/api/student/notifications/${notification!.id}`)).status()).toBe(404);
    await other.dispose();
  });
});

test.describe("Kiểm tra dữ liệu đầu vào", () => {
  test("Tệp không phải PDF và PDF quá 5 MB bị từ chối", async () => {
    const student = as("student");
    const headers = { "content-type": "application/pdf", "x-confirm-own-transcript": "true", "x-consent-policy-version": POLICY_VERSION, "x-file-name": "bang-diem.pdf" };
    const fake = await student.post("/api/student/transcript", { headers, data: Buffer.from("Đây không phải tệp PDF") });
    expect(fake.status()).toBe(400);
    expect((await fake.json()).error).toBe("invalid_pdf");
    // A PDF header under another extension is refused before it is read.
    const renamed = await student.post("/api/student/transcript", { headers: { ...headers, "x-file-name": "bang-diem.exe" }, data: Buffer.from("%PDF-1.4\n%e2e\n") });
    expect(renamed.status()).toBe(400);
    const large = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5 * 1024 * 1024 + 10, 32)]);
    const tooLarge = await student.post("/api/student/transcript", { headers, data: large });
    expect(tooLarge.status()).toBe(413);
    expect((await tooLarge.json()).error).toBe("pdf_too_large");
  });

  test("Câu hỏi rỗng hoặc quá dài bị từ chối; vai trò không lấy từ dữ liệu gửi lên", async () => {
    const student = as("student");
    const empty = await student.post("/api/student/assistant/threads", { data: { content: "   " } });
    expect(empty.status()).toBe(400);
    const long = await student.post("/api/student/assistant/threads", { data: { content: "a".repeat(5_000) } });
    expect(long.status()).toBe(400);
    // Mass assignment: a field the profile API does not take, such as the role, changes nothing.
    const extra = await student.patch("/api/student/profile", { data: { role: "admin" } });
    expect(extra.status()).toBeLessThan(500);
    test.info().annotations.push({ type: "role-field", description: `PATCH /api/student/profile {role:"admin"} → ${extra.status()}` });
    expect((await student.get("/api/admin/me")).status()).toBe(403);
  });

  test("JSON hỏng được trả lỗi 400, không phải lỗi máy chủ", async () => {
    const response = await as("student").fetch("/api/student/assistant/threads", {
      method: "POST", headers: { "content-type": "application/json" }, data: "{ đây không phải JSON" });
    test.info().annotations.push({ type: "status", description: `JSON hỏng → ${response.status()} ${await response.text()}` });
    expect(response.status()).toBe(400);
  });

  test("Thân yêu cầu JSON quá 100 KB được trả lỗi 413, không phải lỗi máy chủ", async () => {
    const response = await as("student").post("/api/student/assistant/threads", { data: { content: "a".repeat(150_000) } });
    test.info().annotations.push({ type: "status", description: `JSON 150 KB → ${response.status()} ${await response.text()}` });
    expect(response.status()).toBe(413);
  });
});

test.describe("Chèn SQL (SQL injection)", () => {
  const PROBES = ["' OR '1'='1", "'; DROP TABLE users; --", "\" OR 1=1 --", "%' UNION SELECT email FROM users --"];
  test("Ô tìm kiếm nhận chuỗi chèn SQL như văn bản thường", async () => {
    const student = as("student");
    const admin = as("admin");
    const before = await (await admin.get("/api/admin/accounts")).json() as { total: number };
    expect(before.total).toBeGreaterThan(0);
    for (const probe of PROBES) {
      const q = encodeURIComponent(probe);
      // The notification search (STU-NOTI-07, 2026-12-11) finds nothing with a probe either.
      const found = await student.get(`/api/student/notifications?q=${q}`);
      expect(found.status(), "tìm thông báo").toBe(200);
      expect((await found.json()).items, probe).toEqual([]);
      for (const [context, path] of [[student, `/api/student/assistant/search?q=${q}`], [admin, `/api/admin/accounts?q=${q}`],
        [admin, `/api/admin/students?q=${q}`], [admin, `/api/admin/audit-log?q=${q}`]] as const) {
        expect((await context.get(path)).status(), path).toBeLessThan(500);
      }
      // The probe matches no account: it is searched as text, never run.
      expect((await (await admin.get(`/api/admin/accounts?q=${q}`)).json()).total, probe).toBe(0);
    }
    // Nothing was dropped or changed.
    expect((await (await admin.get("/api/admin/accounts")).json()).total).toBe(before.total);
  });
});

test.describe("Chèn mã vào trang (XSS)", () => {
  test.use(signedInAs("sv_k31"));
  test("Nội dung do người dùng nhập được hiển thị như văn bản, không chạy mã", async ({ page }) => {
    const dialogs: string[] = [];
    page.on("dialog", async (dialog) => { dialogs.push(dialog.message()); await dialog.dismiss(); });
    const payload = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script> Kiểm thử XSS`;
    await openStudent(page, "assistant");
    await page.getByRole("region", { name: "Cuộc trò chuyện" }).getByRole("button", { name: "Cuộc trò chuyện mới" }).click();
    // The server takes one question every 3 seconds from a student (the previous tests asked as this student).
    await page.waitForTimeout(3_500);
    const chat = page.getByRole("region", { name: "Trò chuyện với Trợ lý AI" });
    await chat.getByRole("textbox", { name: "Câu hỏi của bạn" }).fill(payload);
    await chat.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(chat.getByRole("list", { name: "Nội dung cuộc trò chuyện" })).toContainText("<img src=x");
    // Stored: the thread's title (the question) after a reload too.
    await page.reload();
    await expect(page.getByRole("region", { name: "Cuộc trò chuyện" })).toContainText("<img src=x");
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss ?? null)).toBeNull();
    expect(await page.locator("img[src='x']").count()).toBe(0);
    expect(dialogs).toEqual([]);
  });
});

test.describe("Header bảo mật", () => {
  test("Trang web và API gửi các header bảo mật (helmet)", async ({ request }) => {
    for (const path of ["/", "/dashboard", "/api/health"]) {
      const headers = (await request.get(path)).headers();
      expect(headers["x-content-type-options"], path).toBe("nosniff");
      expect(headers["x-frame-options"], path).toBe("SAMEORIGIN");
      expect(headers["referrer-policy"], path).toBe("no-referrer");
      expect(headers["strict-transport-security"], path).toMatch(/max-age=\d+/);
      expect(headers["cross-origin-opener-policy"], path).toBe("same-origin");
      expect(headers["x-powered-by"], path).toBeUndefined();
    }
    expect((await request.get("/api/admin/me")).headers()["cache-control"]).toBe("no-store");
  });

  // Since 2026-12-11 (LỖI-04 of the 07/12 run) the policy is written out: scripts only from the site, nothing inline, no
  // plug-ins, the site framed only by itself. Fonts come from Google Fonts; the robot's model is read through blob: URLs.
  test("Trang web có chính sách nội dung (Content-Security-Policy)", async ({ request }) => {
    for (const path of ["/", "/dashboard", "/quantri/tong-quan", "/api/health"]) {
      const header = (await request.get(path)).headers()["content-security-policy"] ?? "";
      if (path === "/dashboard") test.info().annotations.push({ type: "csp", description: header || "không có" });
      const directives = new Map(header.split(";").map((part) => part.trim().split(/\s+/)).filter((words) => words[0]).map(([name, ...values]) => [name!, values]));
      expect(directives.get("default-src"), path).toEqual(["'self'"]);
      expect(directives.get("script-src"), path).toEqual(["'self'"]);
      expect(directives.get("script-src-attr"), path).toEqual(["'none'"]);
      expect(directives.get("object-src"), path).toEqual(["'none'"]);
      expect(directives.get("frame-ancestors"), path).toEqual(["'self'"]);
      expect(directives.get("base-uri"), path).toEqual(["'self'"]);
      expect(directives.get("form-action"), path).toEqual(["'self'"]);
      expect(header, path).not.toMatch(/unsafe-eval/);
    }
  });

  test("Thông báo lỗi không lộ chi tiết máy chủ", async ({ request }) => {
    const missing = await request.get("/api/khong-co-duong-dan-nay");
    expect(missing.status()).toBe(404);
    expect(await missing.text()).not.toMatch(/stack|at .*\.js:\d+|node_modules|SELECT /i);
    const broken = await request.post("/api/student/assistant/threads", { headers: { "content-type": "application/json", origin: BASE_URL }, data: "{" });
    expect(await broken.text()).not.toMatch(/stack|SyntaxError|at .*\.js:\d+|node_modules/i);
  });
});

// The policy must not block the site itself: Google Fonts, the charts, the 3D robot of Trợ lý AI (its model is read through
// blob: URLs once the page is idle). Every violation the browser reports on the page is counted (securitypolicyviolation).
test.describe("Chính sách nội dung không chặn chính trang web", () => {
  for (const site of [PUBLIC_PAGES[0]!, PUBLIC_PAGES[1]!, STUDENT_PAGES[0]!, ADMIN_PAGES[0]!]) {
    test.describe(() => {
      if (site.account) test.use(signedInAs(site.account));
      test(`Không có vi phạm chính sách nội dung · ${site.area} · ${site.name}`, async ({ page }) => {
        const refused: string[] = [];
        page.on("console", (message) => { if (/Content.Security.Policy/i.test(message.text())) refused.push(message.text().slice(0, 200)); });
        await page.addInitScript(() => {
          const seen: string[] = [];
          Object.assign(window, { __cspViolations: seen });
          document.addEventListener("securitypolicyviolation", (event) => { seen.push(`${event.effectiveDirective} ${event.blockedURI}`); });
        });
        await page.goto(site.url);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
        await page.waitForLoadState("networkidle").catch(() => {});
        // A student page: wait for the robot's 3D scene, which loads after the page.
        if (site.area === "Sinh viên") await expect(page.locator("canvas.ar-canvas")).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(1_000);
        const violations = [...await page.evaluate(() => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []), ...refused];
        test.info().annotations.push({ type: "csp-violations", description: JSON.stringify(violations) });
        expect(violations).toEqual([]);
      });
    });
  }
});

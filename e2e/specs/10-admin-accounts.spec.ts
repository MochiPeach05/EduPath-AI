// Tài khoản người dùng (AD-AUTH-03…10): danh sách, tìm kiếm, lọc, chi tiết, tạo tài khoản quản trị, phân quyền, khóa/mở khóa
// và lịch sử đăng nhập. Đổi vai trò hay khóa một tài khoản thu hồi mọi phiên của người đó, nên kịch bản chỉ đổi tài khoản do
// chính nó tạo (kiemthu.quantri.moi@vlu.edu.vn) và sv_khoa (khóa rồi mở lại; sau đó phiên đã lưu của sv_khoa được ghi lại để
// các kịch bản sau vẫn dùng được).
import type { Page } from "@playwright/test";
import { bodyRows, personName, seedLoginEvents } from "../support/admin-people.js";
import { withTestDatabase } from "../support/database.js";
import { account, apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import { WRITE_HEADERS } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const NEW_ADMIN = "kiemthu.quantri.moi@vlu.edu.vn";
type AccountRow = { id: string; name: string; email: string; role: string; isActive: boolean };
type HistoryRow = { id: string; name: string; email: string; outcome: string; reason: string; portal: string };

/** GET /api/admin/accounts với cùng bộ lọc mà trang gửi (tối đa 50 dòng). */
async function listAccounts(page: Page, query: Record<string, string> = {}) {
  const response = await page.request.get(`/api/admin/accounts?${new URLSearchParams({ pageSize: "50", ...query })}`);
  expect(response.status()).toBe(200);
  return response.json() as Promise<{ items: AccountRow[]; total: number }>;
}
async function loginHistory(page: Page, query: Record<string, string> = {}) {
  const response = await page.request.get(`/api/admin/accounts/history?${new URLSearchParams({ pageSize: "50", ...query })}`);
  expect(response.status()).toBe(200);
  return response.json() as Promise<{ items: HistoryRow[]; total: number }>;
}

const accountTable = (page: Page) => page.getByRole("region", { name: "Bảng tài khoản người dùng" });
const accountRows = (page: Page) => bodyRows(accountTable(page));
const resultCount = (page: Page) => page.getByRole("main").getByRole("status").filter({ hasText: /^\d+ kết quả$/ });

/** Gõ từ khóa vào ô tìm kiếm của danh sách tài khoản và chờ bảng còn đúng số dòng API trả về. */
async function searchAccounts(page: Page, keyword: string) {
  await page.getByRole("textbox", { name: "Nhập từ khóa tìm kiếm" }).fill(keyword);
  const { total } = await listAccounts(page, { q: keyword });
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  await expect(accountRows(page)).toHaveCount(Math.min(total, 10));
  return total;
}

test("AD-AUTH-04 · Xem danh sách tài khoản người dùng", async ({ page }) => {
  await openAdmin(page, "tai-khoan");
  await expect(page.getByRole("heading", { name: "Tài khoản", level: 1 })).toBeVisible();
  const { total } = await listAccounts(page);
  // Tiêu đề và dòng "N kết quả" ghi đúng tổng số tài khoản; mỗi trang 10 dòng.
  await expect(page.getByRole("heading", { name: `Tài khoản người dùng ${total}`, level: 2 })).toBeVisible();
  await expect(resultCount(page)).toHaveText(`${total} kết quả`);
  await expect(accountRows(page)).toHaveCount(Math.min(total, 10));
  await expect(accountTable(page).getByRole("row").first()).toHaveText(/STT\s*Người dùng\s*Vai trò\s*Trạng thái\s*Đăng nhập gần nhất\s*Thao tác/);
  // Mỗi dòng có họ tên, email, vai trò, trạng thái và menu Thao tác.
  const first = accountRows(page).first();
  await expect(first.getByRole("cell").nth(1)).toContainText("@");
  await expect(first.getByRole("button", { name: /^Thao tác với / })).toBeVisible();
  const roles = (await listAccounts(page)).items.map((item) => item.role);
  expect(roles).toEqual(expect.arrayContaining(["admin", "advisor", "lecturer", "student"]));
  await shot(page, "AD-AUTH-04-danh-sach-tai-khoan");
});

test("AD-AUTH-09 · Tìm kiếm tài khoản", async ({ page }) => {
  await openAdmin(page, "tai-khoan");
  // Theo email.
  expect(await searchAccounts(page, "kiemthu.giangvien")).toBe(1);
  await expect(accountRows(page).first()).toContainText("Giảng viên Kiểm thử");
  await shot(page, "AD-AUTH-09-tim-kiem-tai-khoan");
  // Theo họ tên: các sinh viên thử nghiệm.
  expect(await searchAccounts(page, "Sinh viên Kiểm thử")).toBeGreaterThanOrEqual(5);
  // Từ khóa không khớp: bảng trống và có thông báo.
  expect(await searchAccounts(page, "khong-co-tai-khoan-nay")).toBe(0);
  await expect(page.getByText("Không tìm thấy tài khoản phù hợp.")).toBeVisible();
});

test("AD-AUTH-10 · Lọc tài khoản", async ({ page }) => {
  await openAdmin(page, "tai-khoan");
  const roleFilter = page.getByRole("combobox", { name: "Vai trò" });
  const statusFilter = page.getByRole("combobox", { name: "Trạng thái" });
  // Theo vai trò: chỉ còn tài khoản sinh viên.
  await roleFilter.selectOption({ label: "Sinh viên" });
  const students = await listAccounts(page, { role: "student" });
  await expect(resultCount(page)).toHaveText(`${students.total} kết quả`);
  const rows = accountRows(page);
  await expect(rows).toHaveCount(Math.min(students.total, 10));
  for (let index = 0; index < await rows.count(); index += 1) await expect(rows.nth(index).getByRole("cell").nth(2)).toHaveText("Sinh viên");
  await shot(page, "AD-AUTH-10-loc-theo-vai-tro");
  // Vai trò + trạng thái.
  await statusFilter.selectOption({ label: "Đang hoạt động" });
  const active = await listAccounts(page, { role: "student", active: "true" });
  await expect(resultCount(page)).toHaveText(`${active.total} kết quả`);
  for (let index = 0; index < await rows.count(); index += 1) await expect(rows.nth(index).getByRole("cell").nth(3)).toHaveText("Đang hoạt động");
  // Cố vấn học tập.
  await statusFilter.selectOption({ label: "Tất cả trạng thái" });
  await roleFilter.selectOption({ label: "Cố vấn học tập" });
  const advisors = await listAccounts(page, { role: "advisor" });
  await expect(resultCount(page)).toHaveText(`${advisors.total} kết quả`);
  await expect(accountTable(page)).toContainText("Cố vấn học tập Kiểm thử");
  // Xóa bộ lọc: trở lại toàn bộ danh sách.
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  const all = await listAccounts(page);
  await expect(resultCount(page)).toHaveText(`${all.total} kết quả`);
  await expect(roleFilter.locator("option:checked")).toHaveText("Tất cả vai trò");
});

test("AD-AUTH-05 · Xem chi tiết tài khoản", async ({ page }) => {
  await openAdmin(page, "tai-khoan");
  await searchAccounts(page, "kiemthu.giangvien");
  await accountTable(page).getByRole("button", { name: "Giảng viên Kiểm thử", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Chi tiết tài khoản — Giảng viên Kiểm thử" });
  await expect(dialog).toBeVisible();
  for (const text of ["kiemthu.giangvien@vlu.edu.vn", "Giảng viên", "Đang hoạt động", "Ngày tạo", "Đăng nhập gần nhất"]) await expect(dialog).toContainText(text);
  await shot(page, "AD-AUTH-05-chi-tiet-tai-khoan");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Menu Thao tác → Xem chi tiết mở cùng hộp thoại; API trả đúng tài khoản.
  await page.getByRole("button", { name: "Thao tác với Giảng viên Kiểm thử" }).click();
  await page.getByRole("menuitem", { name: "Xem chi tiết" }).click();
  await expect(dialog).toBeVisible();
  const detail = await page.request.get(`/api/admin/accounts/${account("giangvien").userId}`);
  expect(detail.status()).toBe(200);
  expect((await detail.json()).user).toMatchObject({ email: "kiemthu.giangvien@vlu.edu.vn", role: "lecturer" });
});

test("AD-AUTH-03 · Tạo tài khoản quản trị", async ({ page }) => {
  await openAdmin(page, "tai-khoan");
  const adminsBefore = (await listAccounts(page, { role: "admin" })).total;
  await page.getByRole("button", { name: "Tạo tài khoản quản trị" }).click();
  const dialog = page.getByRole("dialog", { name: "Tạo tài khoản quản trị" });
  await dialog.getByRole("textbox", { name: /^Email Microsoft/ }).fill(NEW_ADMIN);
  await expect(dialog.getByRole("textbox", { name: "Vai trò được cấp" })).toHaveValue("Quản trị viên");
  await dialog.getByRole("checkbox", { name: "Tôi xác nhận cấp quyền quản trị EduPath AI cho tài khoản trên." }).check();
  await shot(page, "AD-AUTH-03-tao-tai-khoan-quan-tri");
  await dialog.getByRole("button", { name: "Tạo tài khoản quản trị" }).click();
  const done = dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Đã thêm quản trị viên" }) });
  await expect(done).toContainText(NEW_ADMIN);
  await shot(page, "AD-AUTH-03-da-them-quan-tri");
  await done.getByRole("button", { name: "Trở về danh sách" }).click();
  await expect(dialog).toBeHidden();
  // Tài khoản mới có vai trò Quản trị viên, chờ lần đăng nhập Microsoft đầu tiên.
  await searchAccounts(page, NEW_ADMIN);
  await expect(accountRows(page).first().getByRole("cell").nth(2)).toHaveText("Quản trị viên");
  expect((await listAccounts(page, { role: "admin" })).total).toBe(adminsBefore + 1);
  // Thêm lại cùng email: máy chủ từ chối, không tạo tài khoản thứ hai.
  const again = await page.request.post("/api/admin/accounts", { data: { email: NEW_ADMIN, confirmAdmin: true }, headers: WRITE_HEADERS });
  expect(again.status()).toBe(409);
  expect((await listAccounts(page, { q: NEW_ADMIN })).total).toBe(1);
});

test("AD-AUTH-06 · Phân quyền tài khoản", async ({ page }) => {
  await openAdmin(page, "tai-khoan");
  // Không tự đổi vai trò hay tự khóa tài khoản đang dùng.
  await searchAccounts(page, "kiemthu.quantri@vlu.edu.vn");
  await page.getByRole("button", { name: "Thao tác với Quản trị viên Kiểm thử" }).click();
  await expect(page.getByRole("menuitem", { name: "Phân quyền tài khoản" })).toBeDisabled();
  await expect(page.getByRole("menuitem", { name: "Khóa tài khoản" })).toBeDisabled();
  await expect(page.getByText("Bạn không thể tự đổi vai trò hoặc khóa tài khoản đang sử dụng.")).toBeVisible();
  await page.keyboard.press("Escape");
  // Tài khoản quản trị vừa tạo (AD-AUTH-03) đổi sang Giảng viên.
  await searchAccounts(page, NEW_ADMIN);
  const created = (await listAccounts(page, { q: NEW_ADMIN })).items[0]!;
  await page.getByRole("button", { name: `Thao tác với ${created.name}` }).click();
  await page.getByRole("menuitem", { name: "Phân quyền tài khoản" }).click();
  const dialog = page.getByRole("dialog", { name: "Phân quyền theo vai trò" });
  await expect(dialog).toContainText(NEW_ADMIN);
  await expect(dialog.getByRole("button", { name: "Lưu vai trò" })).toBeDisabled();
  await dialog.getByRole("combobox", { name: "Vai trò mới" }).selectOption({ label: "Giảng viên" });
  await dialog.getByRole("checkbox", { name: "Tôi xác nhận phân quyền theo vai trò cho tài khoản này." }).check();
  await shot(page, "AD-AUTH-06-phan-quyen");
  await dialog.getByRole("button", { name: "Lưu vai trò" }).click();
  await expect(dialog).toBeHidden();
  await expect(accountRows(page).first().getByRole("cell").nth(2)).toHaveText("Giảng viên");
  expect((await listAccounts(page, { q: NEW_ADMIN })).items[0]!.role).toBe("lecturer");
});

test("AD-AUTH-07 · Khóa / mở khóa tài khoản", async ({ page, playwright }) => {
  const studentKey = "sv_khoa";
  const name = personName(studentKey);
  const student = await apiAs(playwright, studentKey);
  expect((await student.get("/api/student/profile")).status()).toBe(200);
  // The lock ends the student's sessions; kept here and written back after the unlock (see the end of the test).
  const userId = account(studentKey).userId;
  const saved = await withTestDatabase(async (client) => (await client.query(
    "SELECT sid, sess, expire FROM user_sessions WHERE sess->'user'->>'userId' = $1", [userId])).rows as
    { sid: string; sess: { user: Record<string, unknown> }; expire: Date }[]);
  await openAdmin(page, "tai-khoan");
  await searchAccounts(page, account(studentKey).email);
  const row = accountRows(page).first();
  // Khóa: cần xác nhận; phiên đang mở của sinh viên bị thu hồi ngay.
  await page.getByRole("button", { name: `Thao tác với ${name}` }).click();
  await page.getByRole("menuitem", { name: "Khóa tài khoản" }).click();
  const lock = page.getByRole("dialog", { name: "Khóa tài khoản" });
  await expect(lock).toContainText(account(studentKey).email);
  await lock.getByRole("checkbox", { name: "Tôi xác nhận khóa tài khoản này." }).check();
  await shot(page, "AD-AUTH-07-xac-nhan-khoa");
  await lock.getByRole("button", { name: "Xác nhận khóa" }).click();
  await expect(lock).toBeHidden();
  await expect(row.getByRole("cell").nth(3)).toHaveText("Đã khóa");
  expect((await listAccounts(page, { q: account(studentKey).email })).items[0]!.isActive).toBe(false);
  expect([401, 403]).toContain((await student.get("/api/student/profile")).status());
  await shot(page, "AD-AUTH-07-da-khoa");
  // Mở khóa.
  await page.getByRole("button", { name: `Thao tác với ${name}` }).click();
  await page.getByRole("menuitem", { name: "Mở khóa tài khoản" }).click();
  const unlock = page.getByRole("dialog", { name: "Mở khóa tài khoản" });
  await unlock.getByRole("checkbox", { name: "Tôi xác nhận mở khóa tài khoản này." }).check();
  await unlock.getByRole("button", { name: "Xác nhận mở khóa" }).click();
  await expect(unlock).toBeHidden();
  await expect(row.getByRole("cell").nth(3)).toHaveText("Đang hoạt động");
  expect((await listAccounts(page, { q: account(studentKey).email })).items[0]!.isActive).toBe(true);
  // Test harness, not product behaviour: a real student signs in again after the unlock. Later specs
  // (50-admin-notifications) still use this student's saved session, so the session rows are written back with the
  // account's new auth_version and the saved cookie opens them again.
  await withTestDatabase(async (client) => {
    const version = (await client.query("SELECT auth_version FROM users WHERE id = $1", [userId])).rows[0]!.auth_version as number;
    for (const old of saved) {
      await client.query("INSERT INTO user_sessions (sid, sess, expire) VALUES ($1, $2, $3) ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess",
        [old.sid, JSON.stringify({ ...old.sess, user: { ...old.sess.user, authVersion: version } }), old.expire]);
    }
  });
  expect((await student.get("/api/student/profile")).status()).toBe(200);
  await student.dispose();
});

test("AD-AUTH-08 · Xem lịch sử đăng nhập", async ({ page }) => {
  // Lần chạy thử không có đăng nhập Microsoft thật: ghi sẵn vài lần đăng nhập của tài khoản tổng hợp vào schema thử nghiệm,
  // đúng như máy chủ ghi khi đăng nhập (auth/activity.ts).
  const k29 = account("sv_k29");
  const written = await seedLoginEvents([
    { email: account("giangvien").email, outcome: "success", reason: "signed_in", portal: "admin", minutesAgo: 30 },
    { email: k29.email, outcome: "success", reason: "signed_in", portal: "student", minutesAgo: 20 },
    { email: k29.email, outcome: "denied", reason: "admin_required", portal: "admin", minutesAgo: 10 },
  ]);
  expect(written).toBe(3);
  await openAdmin(page, "tai-khoan");
  await page.getByRole("group", { name: "Chế độ xem" }).getByRole("button", { name: "Lịch sử đăng nhập" }).click();
  const history = page.getByRole("region", { name: "Lịch sử đăng nhập", exact: true });
  const rows = bodyRows(history.getByRole("region", { name: "Bảng lịch sử đăng nhập" }));
  const all = await loginHistory(page);
  await expect(rows).toHaveCount(Math.min(all.total, 10));
  await expect(rows.first()).toContainText(/\d{2}:\d{2} \d{2}\/\d{2}\/\d{4}/);
  await shot(page, "AD-AUTH-08-lich-su-dang-nhap");
  // Tìm theo email, rồi lọc lần bị từ chối.
  await history.getByRole("textbox", { name: "Nhập từ khóa tìm kiếm" }).fill(k29.studentCode!);
  const mine = await loginHistory(page, { q: k29.studentCode! });
  expect(mine.total).toBeGreaterThanOrEqual(2);
  await expect(rows).toHaveCount(Math.min(mine.total, 10));
  await history.getByRole("combobox", { name: "Kết quả" }).selectOption({ label: "Bị từ chối" });
  const denied = await loginHistory(page, { q: k29.studentCode!, outcome: "denied" });
  await expect(rows).toHaveCount(Math.min(denied.total, 10));
  for (let index = 0; index < await rows.count(); index += 1) await expect(rows.nth(index).getByRole("cell").nth(3)).toHaveText("Bị từ chối");
  await expect(rows.first()).toContainText("Chưa được cấp quyền quản trị");
  await shot(page, "AD-AUTH-08-loc-bi-tu-choi");
  // Theo cổng đăng nhập.
  await history.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await history.getByRole("combobox", { name: "Cổng đăng nhập" }).selectOption({ label: "Sinh viên" });
  const studentPortal = await loginHistory(page, { portal: "student" });
  await expect(rows).toHaveCount(Math.min(studentPortal.total, 10));
  for (let index = 0; index < await rows.count(); index += 1) await expect(rows.nth(index).getByRole("cell").nth(2)).toHaveText("Sinh viên");
  // Lịch sử của một tài khoản: menu Thao tác → Xem lịch sử đăng nhập.
  await page.getByRole("group", { name: "Chế độ xem" }).getByRole("button", { name: "Tài khoản", exact: true }).click();
  await searchAccounts(page, "kiemthu.giangvien");
  await page.getByRole("button", { name: "Thao tác với Giảng viên Kiểm thử" }).click();
  await page.getByRole("menuitem", { name: "Xem lịch sử đăng nhập" }).click();
  const dialog = page.getByRole("dialog", { name: "Lịch sử đăng nhập — Giảng viên Kiểm thử" });
  const own = bodyRows(dialog.getByRole("region", { name: "Bảng lịch sử đăng nhập" }));
  const lecturer = await loginHistory(page, { userId: account("giangvien").userId });
  await expect(own).toHaveCount(Math.min(lecturer.total, 10));
  await expect(own.first()).toContainText("Đăng nhập thành công");
  await expect(dialog).not.toContainText(k29.email);
  await shot(page, "AD-AUTH-08-lich-su-mot-tai-khoan");
});

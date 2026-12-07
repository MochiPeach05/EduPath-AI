// Thông báo (AD-NOTI-01…06): gửi thông báo theo khóa và cho từng sinh viên, sinh viên tổng hợp nhận ở chuông, danh sách và chi
// tiết thông báo đã gửi, thu hồi, kết quả gửi email và cài đặt thông báo tự động.
// Máy chủ thử nghiệm KHÔNG có Gmail (e2e/support/servers.ts để trống GOOGLE_MAIL_*), nên không email nào được gửi: phần email
// kiểm tra những gì trang hiện khi chưa bật email và việc API từ chối mọi yêu cầu gửi email. Việc gửi thật qua Gmail API do unit
// test kiểm tra (apps/api/src/mail/*.test.ts, apps/api/src/notifications/admin-router.test.ts) và do quản trị viên tự bấm
// "Gửi email thử cho chính tôi" trên máy chủ thật.
// Thông báo gửi dưới tên EduPath AI nên nằm trong bộ lọc "Hệ thống" (filter=sys) của sinh viên, không phải "Từ Khoa".
import type { Page } from "@playwright/test";
import { account, apiAs, expect, openAdmin, shot, signedInAs, test, type AccountKey } from "../support/fixtures.js";
import { WRITE_HEADERS } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const API = "/api/admin/announcements";
const GROUP = { title: "Lịch sinh hoạt lớp khóa K29", body: "Sinh viên khóa K29 tham gia buổi sinh hoạt lớp trực tuyến lúc 19:00 thứ Năm tuần này.", link: "Tổng quan" };
const PICKED = { title: "Hẹn gặp cố vấn học tập", body: "Bạn vui lòng đặt lịch gặp cố vấn học tập để trao đổi về kế hoạch học kỳ tới.", link: "Lộ trình học tập" };

type Announcement = {
  id: string; title: string; recipients: number; read: number; targetLabel: string; withdrawnAt: string | null;
  target: { cohorts: string[]; majors: string[]; students?: string[] }; email: null | Record<string, unknown>; sender: string;
};
type Setting = { key: string; label: string; enabled: boolean; email: boolean; bellLocked: boolean; updatedAt: string | null };
type Playwright = Parameters<typeof apiAs>[0];

/** A student's own name: the account's display name is "MSSV - Họ tên - Lớp". */
const personName = (key: AccountKey) => account(key).name.split(" - ")[1] ?? account(key).name;
const sent = async (page: Page): Promise<Announcement[]> => (await (await page.request.get(API)).json()).items;
const sentOne = async (page: Page, title: string) => (await sent(page)).find((item) => item.title === title)!;

/** What a synthetic student has in the bell under "Hệ thống" (the student API, with that student's session). */
async function bell(playwright: Playwright, key: AccountKey): Promise<{ id: string; title: string; read: boolean }[]> {
  const request = await apiAs(playwright, key);
  try {
    const response = await request.get("/api/student/notifications?filter=sys&limit=50");
    expect(response.ok()).toBeTruthy();
    return (await response.json()).items;
  } finally {
    await request.dispose();
  }
}
const bellTitles = async (playwright: Playwright, key: AccountKey) => (await bell(playwright, key)).map((item) => item.title);

async function writeContent(page: Page, content: { title: string; body: string; link: string }) {
  const step = page.getByRole("region", { name: "Nội dung", exact: true });
  await step.getByRole("textbox", { name: /^Tiêu đề/ }).fill(content.title);
  await step.getByRole("textbox", { name: /^Nội dung/ }).fill(content.body);
  await step.getByRole("combobox", { name: /^Trang liên quan/ }).selectOption({ label: content.link });
}

/** "Gửi thông báo", the confirmation, then the answer of POST /api/admin/announcements. */
async function confirmSend(page: Page, recipients: number, shotName: string): Promise<Announcement> {
  await page.getByRole("region", { name: "Tóm tắt", exact: true }).getByRole("button", { name: "Gửi thông báo" }).click();
  const dialog = page.getByRole("dialog", { name: "Gửi thông báo" });
  await expect(dialog).toContainText(`Gửi tới ${recipients} sinh viên?`);
  await shot(page, shotName);
  const posted = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === API);
  await dialog.getByRole("button", { name: "Gửi thông báo" }).click();
  const response = await posted;
  expect(response.status()).toBe(201);
  await expect(dialog).toBeHidden();
  return (await response.json()).announcement;
}

test("AD-NOTI-01 · Gửi thông báo", async ({ page, playwright }) => {
  test.setTimeout(120_000);
  await test.step("Theo khóa, ngành: khóa K29", async () => {
    await openAdmin(page, "gui-thong-bao");
    await expect(page.getByRole("heading", { name: "Gửi thông báo", level: 1 })).toBeVisible();
    const recipients = page.getByRole("region", { name: "Người nhận", exact: true });
    await expect(recipients.getByRole("button", { name: "Theo khóa, ngành" })).toHaveAttribute("aria-pressed", "true");
    // The page counts the students of the chosen group again (GET /reach) a moment after each choice.
    const counted = page.waitForResponse((response) => new URL(response.url()).pathname === `${API}/reach` && response.url().includes("cohorts=K29"));
    await recipients.getByRole("group", { name: "Khóa" }).getByRole("button", { name: "K29", exact: true }).click();
    const { count } = await (await counted).json() as { count: number };
    expect(count).toBeGreaterThan(0);
    await expect(recipients).toContainText(`Khoảng ${count} sinh viên nhận được thông báo này.`);
    await writeContent(page, GROUP);
    const summary = page.getByRole("region", { name: "Tóm tắt", exact: true });
    await expect(summary).toContainText("EduPath AI");
    await expect(summary).toContainText(GROUP.title);
    await shot(page, "AD-NOTI-01-soan-theo-khoa");
    const announcement = await confirmSend(page, count, "AD-NOTI-01-xac-nhan-gui");
    expect(announcement).toMatchObject({ title: GROUP.title, recipients: count, sender: "edupath", email: null, target: { cohorts: ["K29"], majors: [] } });
    await expect(page.getByRole("status").filter({ hasText: `Đã gửi “${GROUP.title}”` })).toContainText(`tới ${count} sinh viên (K29)`);
    await shot(page, "AD-NOTI-01-da-gui");
  });

  await test.step("Sinh viên khóa K29 nhận ở chuông, sinh viên khóa khác thì không", async () => {
    // Read with each student's own session (the student API); the bell itself is covered by STU-NOTI-01…06.
    for (const key of ["sv_k29", "sv_khoa"] as const) expect(await bellTitles(playwright, key)).toContain(GROUP.title);
    expect(await bellTitles(playwright, "sv_k30")).not.toContain(GROUP.title);
  });

  await test.step("Chọn từng sinh viên", async () => {
    const chosen = account("sv_k29");
    await openAdmin(page, "gui-thong-bao");
    const recipients = page.getByRole("region", { name: "Người nhận", exact: true });
    await recipients.getByRole("button", { name: "Chọn từng sinh viên" }).click();
    await recipients.getByRole("searchbox", { name: "Tìm sinh viên" }).fill(chosen.studentCode!);
    await recipients.getByRole("list", { name: "Kết quả tìm sinh viên" }).getByRole("checkbox", { name: new RegExp(chosen.studentCode!) }).check();
    await expect(recipients).toContainText("Đã chọn 1 sinh viên");
    await expect(recipients.getByRole("list", { name: "Sinh viên đã chọn" })).toContainText(personName("sv_k29"));
    await writeContent(page, PICKED);
    await shot(page, "AD-NOTI-01-chon-tung-sinh-vien");
    const announcement = await confirmSend(page, 1, "AD-NOTI-01-xac-nhan-chon-tung-sinh-vien");
    expect(announcement).toMatchObject({ title: PICKED.title, recipients: 1, targetLabel: "1 sinh viên được chọn" });
    await expect(page.getByRole("status").filter({ hasText: `Đã gửi “${PICKED.title}”` })).toContainText("tới 1 sinh viên được chọn");
    // Only the picked student gets it, not the other students of the same cohort.
    expect(await bellTitles(playwright, "sv_k29")).toContain(PICKED.title);
    expect(await bellTitles(playwright, "sv_khoa")).not.toContain(PICKED.title);
  });
});

test("AD-NOTI-02 · Gửi thông báo qua email sinh viên", async ({ page }) => {
  // Guard first: this run must have no mailbox, so nothing below can send an email.
  const sender = await (await page.request.get(`${API}/mail-sender`)).json();
  expect(sender).toEqual({ available: false, sender: null });
  await openAdmin(page, "gui-thong-bao");
  const channels = page.getByRole("region", { name: "Kênh gửi", exact: true });
  const email = channels.getByRole("switch", { name: "Gửi kèm email trường của sinh viên" });
  await expect(email).toBeDisabled();
  await expect(email).toHaveAttribute("aria-checked", "false");
  await expect(channels).toContainText("Máy chủ chưa bật chức năng gửi email.");
  await expect(page.getByRole("region", { name: "Tóm tắt", exact: true })).toContainText("Chuông thông báo");
  await channels.scrollIntoViewIfNeeded();
  await shot(page, "AD-NOTI-02-email-chua-bat");
  // The API refuses an announcement with email (and the test email) before writing anything.
  const before = (await sent(page)).length;
  const refused = await page.request.post(API, { headers: WRITE_HEADERS, data: { title: "Thông báo kèm email", body: "Nội dung thử.", cohorts: ["K29"], email: true } });
  expect(refused.status()).toBe(503);
  expect((await refused.json()).error).toBe("mail_unavailable");
  const testMail = await page.request.post(`${API}/mail-sender/test`, { headers: WRITE_HEADERS, data: {} });
  expect(testMail.status()).toBe(503);
  expect((await sent(page)).length).toBe(before);
});

test("AD-NOTI-03 · Xem chi tiết thông báo", async ({ page }) => {
  const chosen = account("sv_k29");
  await openAdmin(page, "thong-bao-da-gui");
  await page.getByRole("button", { name: `Thao tác với thông báo ${PICKED.title}` }).click();
  await page.getByRole("menuitem", { name: "Xem chi tiết" }).click();
  const detail = page.getByRole("dialog", { name: "Chi tiết thông báo" });
  await expect(detail).toContainText(PICKED.title);
  await expect(detail).toContainText(PICKED.body);
  await expect(detail).toContainText(PICKED.link);
  await expect(detail).toContainText("1 sinh viên được chọn");
  // The picked students as they are now: name, MSSV and class.
  const picked = detail.getByRole("table");
  await expect(picked).toContainText(personName("sv_k29"));
  await expect(picked).toContainText(chosen.studentCode!);
  await expect(detail).toContainText("EduPath AI");
  await expect(detail).toContainText(account("admin").name);
  await expect(detail).toContainText("Không gửi email");
  await shot(page, "AD-NOTI-03-chi-tiet");
  await detail.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(detail).toBeHidden();
});

test("AD-NOTI-04 · Xem danh sách thông báo đã gửi", async ({ page, playwright }) => {
  // A student reads the group announcement: the list counts it under "Đã đọc".
  const notification = (await bell(playwright, "sv_k29")).find((item) => item.title === GROUP.title)!;
  const student = await apiAs(playwright, "sv_k29");
  expect((await student.post(`/api/student/notifications/${notification.id}/read`, { data: {} })).ok()).toBeTruthy();
  await student.dispose();
  const items = await sent(page);
  const group = items.find((item) => item.title === GROUP.title)!;
  expect(group.read).toBe(1);

  await openAdmin(page, "thong-bao-da-gui");
  await expect(page.getByRole("heading", { name: `Thông báo đã gửi ${items.length}`, level: 2, exact: true })).toBeVisible();
  const table = page.getByRole("table");
  const groupRow = table.getByRole("row").filter({ hasText: GROUP.title });
  await expect(groupRow).toContainText("K29");
  await expect(groupRow).toContainText(`1/${group.recipients}`);
  const pickedRow = table.getByRole("row").filter({ hasText: PICKED.title });
  await expect(pickedRow).toContainText("1 sinh viên được chọn");
  await expect(pickedRow).toContainText("0/1");
  await shot(page, "AD-NOTI-04-danh-sach");

  // Thu hồi from the list: gone from the student's bell, marked in the list, and cannot be withdrawn twice.
  await page.getByRole("button", { name: `Thao tác với thông báo ${PICKED.title}` }).click();
  await page.getByRole("menuitem", { name: "Thu hồi thông báo" }).click();
  const confirm = page.getByRole("dialog", { name: "Thu hồi thông báo" });
  await expect(confirm).toContainText(PICKED.title);
  await shot(page, "AD-NOTI-04-thu-hoi");
  await confirm.getByRole("button", { name: "Thu hồi thông báo" }).click();
  await expect(confirm).toBeHidden();
  await expect(pickedRow).toContainText("Đã thu hồi");
  const withdrawn = await sentOne(page, PICKED.title);
  expect(withdrawn.withdrawnAt).not.toBeNull();
  await expect.poll(async () => bellTitles(playwright, "sv_k29")).not.toContain(PICKED.title);
  const again = await page.request.post(`${API}/${withdrawn.id}/withdraw`, { headers: WRITE_HEADERS, data: {} });
  expect(again.status()).toBe(409);
  await page.getByRole("button", { name: `Thao tác với thông báo ${PICKED.title}` }).click();
  await expect(page.getByRole("menuitem", { name: "Thu hồi thông báo" })).toBeDisabled();
  await page.keyboard.press("Escape");
});

test("AD-NOTI-05 · Xem kết quả gửi email", async ({ page }) => {
  // Without a mailbox no announcement asks for email: the list says "Không gửi", the detail "Không gửi email", and there is
  // no failed email to list or to send again. With Gmail the same column shows "đã gửi x/y", the failed messages and
  // "Gửi lại thư lỗi" (unit tests: AnnouncementsManagement.test.tsx, notifications/admin-router.test.ts).
  const items = await sent(page);
  expect(items.every((item) => item.email === null)).toBeTruthy();
  const group = items.find((item) => item.title === GROUP.title)!;
  await openAdmin(page, "thong-bao-da-gui");
  await expect(page.getByRole("table").getByRole("row").filter({ hasText: GROUP.title })).toContainText("Không gửi");
  await page.getByRole("button", { name: `Thao tác với thông báo ${GROUP.title}` }).click();
  await page.getByRole("menuitem", { name: "Xem chi tiết" }).click();
  const detail = page.getByRole("dialog", { name: "Chi tiết thông báo" });
  await expect(detail).toContainText("Không gửi email");
  await expect(detail.getByRole("button", { name: "Gửi lại thư lỗi" })).toHaveCount(0);
  await shot(page, "AD-NOTI-05-ket-qua-email");
  const problems = await (await page.request.get(`${API}/${group.id}/emails`)).json();
  expect(problems.items).toEqual([]);
  const retry = await page.request.post(`${API}/${group.id}/emails/retry`, { headers: WRITE_HEADERS, data: {} });
  expect(retry.status()).toBe(503);
  expect((await retry.json()).error).toBe("mail_unavailable");
});

test("AD-NOTI-06 · Cài đặt thông báo", async ({ page }) => {
  const settings = async () => (await (await page.request.get(`${API}/settings`)).json()) as { items: Setting[]; mail: { available: boolean } };
  const roadmap = async () => (await settings()).items.find((item) => item.key === "roadmap")!;
  expect((await settings()).mail.available).toBe(false);
  expect((await roadmap()).enabled).toBe(true);
  await openAdmin(page, "cai-dat-thong-bao");
  const panel = page.getByRole("region", { name: "Thông báo tự động gửi sinh viên" });
  await expect(panel).toContainText("Máy chủ chưa bật chức năng gửi email.");
  // Each kind has a bell switch (Việc làm thay sinh viên is always on) and an email switch, off without a mailbox.
  const { items } = await settings();
  for (const item of items) {
    await expect(panel.getByRole("switch", { name: `${item.label}: gửi kèm email`, exact: true })).toBeDisabled();
    await expect(panel.getByRole("switch", { name: `${item.label}: thông báo trong EduPath AI`, exact: true })).toHaveCount(item.bellLocked ? 0 : 1);
  }
  await shot(page, "AD-NOTI-06-cai-dat");

  const toggle = panel.getByRole("switch", { name: "Lộ trình AI: thông báo trong EduPath AI" });
  try {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect.poll(async () => (await roadmap()).enabled).toBe(false);
    expect((await roadmap()).updatedAt).not.toBeNull();
    await expect(panel.getByRole("status").filter({ hasText: /^Đang tắt \d+ trong \d+ loại thông báo tự động/ })).toBeVisible();
    await expect(panel.getByRole("listitem").filter({ hasText: "Lộ trình AI" })).toContainText(`Cập nhật lúc`);
    await shot(page, "AD-NOTI-06-tat-lo-trinh-ai");
    // The API refuses what the page does not offer: turning off an always-on kind, and email without a mailbox.
    const locked = await page.request.put(`${API}/settings/advisor_action`, { headers: WRITE_HEADERS, data: { enabled: false } });
    expect(locked.status()).toBe(400);
    expect((await locked.json()).error).toBe("bell_locked");
    const email = await page.request.put(`${API}/settings/transcript`, { headers: WRITE_HEADERS, data: { email: true } });
    expect(email.status()).toBe(503);
    expect((await email.json()).error).toBe("mail_unavailable");
    // On again, as it was.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect.poll(async () => (await roadmap()).enabled).toBe(true);
  } finally {
    if (!(await roadmap()).enabled) {
      await page.request.put(`${API}/settings/roadmap`, { headers: WRITE_HEADERS, data: { enabled: true } });
    }
  }
});

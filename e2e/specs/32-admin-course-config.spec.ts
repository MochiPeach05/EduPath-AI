// Cấu hình kỹ năng môn học (AD-CRS-01…12) ở /quantri/cau-hinh-mon-hoc: xem danh sách, xem chi tiết, tìm, lọc; tạo liên
// kết kỹ năng thủ công và bằng AI (mô hình giả lập), chỉnh sửa và xóa liên kết của một môn; chạy AI, lưu đề xuất thành
// bản nháp, áp dụng bản nháp và xóa liên kết cho cả chương trình (bị từ chối khi môn K32 là học phần duy nhất có kỹ năng
// mà vị trí nghề nghiệp yêu cầu, quy tắc 12/12/2026). Sinh viên của các kịch bản khác thuộc K29, K30, K31 nên
// mọi thao tác ghi đều ở K32: hai môn chỉ có ở K32 cho thao tác từng môn, và cả chương trình K32 cho AD-CRS-09…12.
// Đầu tệp chụp lại cấu hình mọi môn của K32 (trạng thái, kỹ năng, trọng số, ghi chú); cuối tệp trả lại như cũ: môn vốn có
// cấu hình được lưu lại đúng cấu hình đó, môn vốn chưa cấu hình được lưu trữ (không đóng góp vào đánh giá, như lúc chưa
// cấu hình; giao diện không có thao tác đưa môn về "Chưa cấu hình").
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { withTestDatabase } from "../support/database.js";
import { apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const API = "/api/admin/competencies";
/** Khóa của các thao tác cho cả chương trình: không sinh viên nào của các kịch bản khác thuộc khóa này. */
const PROGRAM = "K32";
/** Môn chỉ có ở K32: liên kết thủ công (AD-CRS-05, 07, 08). */
const MANUAL = "71AICR30103";
/** Môn chỉ có ở K32: liên kết bằng AI (AD-CRS-06). */
const AI_COURSE = "71AICR30303";
const NOTE = "Kiểm thử tự động: chia lại trọng số 60/30/10.";

type Status = "missing" | "draft" | "active" | "archived";
type Course = { id: string; code: string; name: string; cohorts: string[]; status: Status; version: string | null; skillCount: number; totalWeight: number };
type Link = { skillId: string; skillName: string; weight: number };
type Detail = { courseId: string; status: Status; version: string | null; note: string; links: Link[]; history: unknown[] };
type Batch = { id: string; total: number; queued: number; processing: number; completed: number; failed: number; cancelled: number; ready: number; applied: number };

const courses = async (request: APIRequestContext, query = ""): Promise<Course[]> => (await (await request.get(`${API}/courses${query}`)).json()).items;
const courseByCode = async (request: APIRequestContext, code: string) => (await courses(request, `?q=${code}`)).find((course) => course.code === code)!;
const detail = async (request: APIRequestContext, id: string): Promise<Detail> => (await request.get(`${API}/courses/${id}`)).json();
const latestBatch = async (request: APIRequestContext): Promise<Batch | null> => (await (await request.get(`${API}/ai/batches/latest`)).json()).batch;
const totalOf = (links: { weight: number }[]) => links.reduce((sum, link) => sum + link.weight, 0);

const table = (page: Page) => page.getByRole("region", { name: "Bảng cấu hình kỹ năng môn học" });
const bodyRows = (page: Page) => table(page).getByRole("rowgroup").last().getByRole("row");
const bulk = (page: Page) => page.getByRole("region", { name: "Chạy AI cho các môn chưa có liên kết" });
const weightTotal = (scope: Locator) => scope.getByRole("status").filter({ hasText: "Tổng trọng số" });

/** Tìm đúng môn theo mã rồi chọn một mục trong menu Thao tác của dòng. */
async function courseAction(page: Page, course: Course, item: string) {
  await page.getByRole("textbox", { name: "Tìm môn học" }).fill(course.code);
  await page.getByRole("button", { name: `Thao tác với ${course.code} · ${course.name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/** n phần nguyên cộng lại đúng 100. */
const evenSplit = (n: number) => Array.from({ length: n }, (_, index) => Math.floor(100 / n) + (index < 100 % n ? 1 : 0));

/* ------------------------------------------------------------------ chụp lại và khôi phục cấu hình K32 */

type Saved = { code: string; status: Status; links: { skillId: string; weight: number }[]; note: string };
const saved = new Map<string, Saved>();
/**
 * Hệ thống kiểm thử, không phải thao tác của sản phẩm: AD-CRS-12 tạm ẩn (ghi thẳng vào CSDL) các yêu cầu kỹ năng của vị
 * trí nghề nghiệp đang chặn việc xóa, như khi quản trị viên bỏ kỹ năng khỏi vị trí nghề nghiệp; cuối tệp trả lại đúng các dòng đó.
 */
const lifted: string[] = [];
const sameLinks = (a: { skillId: string; weight: number }[], b: { skillId: string; weight: number }[]) =>
  a.length === b.length && a.every((link) => b.some((other) => other.skillId === link.skillId && Math.abs(other.weight - link.weight) < 1e-9));

test.beforeAll(async ({ playwright }, testInfo) => {
  testInfo.setTimeout(120_000);
  const api = await apiAs(playwright, "admin");
  for (const course of await courses(api, `?cohort=${PROGRAM}`)) {
    const current = course.status === "missing" ? null : await detail(api, course.id);
    saved.set(course.id, { code: course.code, status: course.status, note: current?.note ?? "",
      links: (current?.links ?? []).map(({ skillId, weight }) => ({ skillId, weight })) });
  }
  await api.dispose();
  expect(saved.size).toBeGreaterThan(0);
});

test.afterAll(async ({ playwright }, testInfo) => {
  testInfo.setTimeout(300_000);
  const api = await apiAs(playwright, "admin");
  // Một lần chạy AI còn dở (bước trước thất bại) được hủy trước khi khôi phục.
  const running = await latestBatch(api);
  if (running && running.queued + running.processing > 0) await api.post(`${API}/ai/batches/${running.id}/cancel`, { data: {} });
  const problems: string[] = [];
  for (const [id, before] of saved) {
    const now = await detail(api, id);
    if (before.status === "missing" || before.status === "archived") {
      if (now.status !== "missing" && now.status !== "archived") {
        const response = await api.delete(`${API}/courses/${id}`, { headers: { "x-version": now.version! }, data: { confirmed: true } });
        if (!response.ok()) problems.push(`${before.code}: lưu trữ trả về ${response.status()}`);
      }
      continue;
    }
    if (now.status === before.status && sameLinks(now.links, before.links) && now.note === before.note) continue;
    const response = await api.put(`${API}/courses/${id}`, { headers: { "x-version": now.version ?? "new" },
      data: { status: before.status, links: before.links, note: before.note } });
    if (!response.ok()) problems.push(`${before.code}: khôi phục trả về ${response.status()}`);
  }
  // Đọc lại từng môn: đúng trạng thái, kỹ năng, trọng số và ghi chú như lúc đầu tệp (môn vốn chưa cấu hình: đã lưu trữ).
  for (const [id, before] of saved) {
    const now = await detail(api, id);
    const restored = before.status === "missing" || before.status === "archived"
      ? now.status === "missing" || now.status === "archived"
      : now.status === before.status && sameLinks(now.links, before.links) && now.note === before.note;
    if (!restored) problems.push(`${before.code}: còn khác (${before.status} → ${now.status})`);
  }
  // Trả lại các yêu cầu kỹ năng đã tạm ẩn ở AD-CRS-12 (sau khi các môn K32 đã có lại liên kết).
  if (lifted.length) await withTestDatabase((client) => client.query("UPDATE career_requirements SET deleted_at=NULL WHERE id=ANY($1::uuid[])", [lifted]));
  await api.dispose();
  expect(problems, `cấu hình các môn ${PROGRAM} được trả lại như trước`).toEqual([]);
});

/* ------------------------------------------------------------------ xem, tìm, lọc */

test("AD-CRS-01 · Xem danh sách cấu hình học phần", async ({ page, browser }) => {
  await openAdmin(page, "cau-hinh-mon-hoc");
  await expect(page.getByRole("heading", { name: "Cấu hình kỹ năng môn học", level: 1 })).toBeVisible();
  const header = table(page).getByRole("row").first();
  for (const column of ["STT", "Môn học", "Khóa áp dụng", "Trạng thái", "Kỹ năng / tổng trọng số", "Đề cương chi tiết", "Thao tác"]) {
    await expect(header.getByRole("columnheader", { name: column })).toBeVisible();
  }
  const all = await courses(page.request);
  const summary = await (await page.request.get(`${API}/summary`)).json();
  expect(summary.courseCount).toBe(all.length);
  expect(summary.activeCount + summary.draftCount + summary.archivedCount + summary.missingCount).toBe(all.length);
  // Thống kê đầu trang và mười dòng một trang.
  await expect(page.getByText(`/ ${all.length} môn học`, { exact: true })).toBeVisible();
  await expect(bodyRows(page)).toHaveCount(10);
  // Dòng đầu tiên ghi khóa áp dụng và số kỹ năng như API (tên nút Thao tác của dòng cho biết đó là môn nào).
  const row = bodyRows(page).first();
  const menuName = await row.getByRole("button", { name: /^Thao tác với / }).evaluate((button) => button.getAttribute("aria-label") ?? button.textContent ?? "");
  const first = all.find((course) => menuName.endsWith(`${course.code} · ${course.name}`));
  expect(first, `dòng đầu tiên (${menuName}) là một môn của API`).toBeDefined();
  await expect(row.getByRole("cell").nth(2)).toHaveText(first!.cohorts.join(", "));
  await expect(row.getByRole("cell").nth(4)).toContainText(`${first!.skillCount} kỹ năng`);
  await shot(page, "AD-CRS-01-danh-sach-cau-hinh-hoc-phan");

  // Cố vấn học tập chỉ xem: không có khu chạy AI, không import đề cương; menu Thao tác chỉ có "Xem chi tiết".
  const context = await browser.newContext(signedInAs("cvht"));
  const advisor = await context.newPage();
  await openAdmin(advisor, "cau-hinh-mon-hoc");
  await expect(table(advisor)).toBeVisible();
  await expect(bulk(advisor)).toHaveCount(0);
  await expect(advisor.getByRole("button", { name: "Import đề cương chi tiết" })).toHaveCount(0);
  await bodyRows(advisor).first().getByRole("button", { name: /^Thao tác với / }).click();
  await expect(advisor.getByRole("menuitem")).toHaveText(["Xem chi tiết"]);
  await context.close();
});

test("AD-CRS-03 · Tìm kiếm cấu hình học phần", async ({ page }) => {
  await openAdmin(page, "cau-hinh-mon-hoc");
  const search = page.getByRole("textbox", { name: "Tìm môn học" });
  // Theo tên, không phân biệt dấu tiếng Việt.
  await search.fill("hoc sau");
  const byName = await courses(page.request, `?q=${encodeURIComponent("hoc sau")}`);
  expect(byName.map((course) => course.code)).toContain(AI_COURSE);
  await expect(bodyRows(page)).toHaveCount(Math.min(byName.length, 10));
  await expect(table(page)).toContainText(AI_COURSE);
  await shot(page, "AD-CRS-03-tim-hoc-phan");
  // Theo một phần mã môn.
  await search.fill("71ITSE418");
  const byCode = await courses(page.request, "?q=71ITSE418");
  await expect(bodyRows(page)).toHaveCount(Math.min(byCode.length, 10));
  for (const course of byCode.slice(0, 10)) await expect(table(page)).toContainText(course.name);
  // Không có môn nào khớp.
  await search.fill("không có môn học nào như thế này");
  await expect(page.getByText("Không có môn học phù hợp.")).toBeVisible();
});

test("AD-CRS-04 · Lọc cấu hình học phần", async ({ page }) => {
  await openAdmin(page, "cau-hinh-mon-hoc");
  const cohort = page.getByRole("combobox", { name: "Khóa" });
  const status = page.getByRole("combobox", { name: "Trạng thái" });
  await cohort.selectOption(PROGRAM);
  await status.selectOption({ label: "Chưa cấu hình" });
  const missing = await courses(page.request, `?cohort=${PROGRAM}&status=missing`);
  await expect(bodyRows(page)).toHaveCount(Math.min(missing.length, 10));
  for (const row of await bodyRows(page).all()) {
    await expect(row.getByRole("cell").nth(3)).toContainText("Chưa cấu hình");
    await expect(row.getByRole("cell").nth(2)).toContainText(PROGRAM);
  }
  // Thống kê đầu trang đi theo khóa đã chọn.
  const summary = await (await page.request.get(`${API}/summary?cohort=${PROGRAM}`)).json();
  await expect(page.getByText(`/ ${summary.courseCount} môn học của ${PROGRAM}`, { exact: true })).toBeVisible();
  expect(summary.missingCount).toBe(missing.length);
  await shot(page, "AD-CRS-04-loc-hoc-phan");
  // Đang áp dụng của cả K29.
  await cohort.selectOption("K29");
  await status.selectOption({ label: "Đang áp dụng" });
  const active = await courses(page.request, "?cohort=K29&status=active");
  await expect(bodyRows(page)).toHaveCount(Math.min(active.length, 10));
  for (const row of await bodyRows(page).all()) await expect(row.getByRole("cell").nth(3)).toContainText("Đang áp dụng");
  await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
  await expect(cohort).toHaveValue("");
  await expect(status).toHaveValue("");
});

test("AD-CRS-02 · Xem chi tiết cấu hình học phần", async ({ page }) => {
  const course = (await courses(page.request, "?cohort=K29&status=active")).find((item) => item.skillCount >= 2)!;
  const info = await detail(page.request, course.id);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: `${course.code} · ${course.name}` });
  await expect(dialog).toContainText(`Khóa áp dụng: ${course.cohorts.join(", ")}`);
  await expect(dialog).toContainText("Đang áp dụng");
  for (const link of info.links) await expect(dialog).toContainText(link.skillName);
  // Chế độ xem: trọng số chỉ đọc, tổng 100%; có lịch sử cấu hình và phần đề cương chi tiết.
  const weights = dialog.getByRole("spinbutton", { name: "Trọng số (%)" });
  await expect(weights).toHaveCount(info.links.length);
  for (const weight of await weights.all()) await expect(weight).toBeDisabled();
  await expect(weightTotal(dialog)).toContainText("100% / 100%");
  await expect(dialog.getByRole("heading", { name: "Lịch sử cấu hình" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Đề cương chi tiết" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Chỉnh sửa cấu hình kỹ năng môn học" })).toBeVisible();
  await shot(page, "AD-CRS-02-chi-tiet-hoc-phan");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();
});

/* ------------------------------------------------------------------ liên kết kỹ năng của một môn */

test("AD-CRS-05 · Tạo liên kết kỹ năng với học phần (Thủ công)", async ({ page }) => {
  const course = await courseByCode(page.request, MANUAL);
  const before = course.status === "missing" ? [] : (await detail(page.request, course.id)).links;
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Tạo liên kết kỹ năng (Thủ công)");
  const dialog = page.getByRole("dialog", { name: `Tạo liên kết kỹ năng (Thủ công) · ${MANUAL}` });
  await expect(dialog).toContainText(`Môn học đã có ${before.length} kỹ năng liên kết.`);
  // Chọn kỹ năng bằng ô tìm và bộ lọc nhóm.
  await dialog.getByRole("textbox", { name: "Tìm kỹ năng" }).fill("tối ưu");
  await dialog.getByRole("checkbox", { name: "Giải bài toán tối ưu hóa · Chuyên môn" }).check();
  await dialog.getByRole("textbox", { name: "Tìm kỹ năng" }).fill("");
  await dialog.getByRole("combobox", { name: "Nhóm" }).selectOption({ label: "Kiến thức nền tảng" });
  await dialog.getByRole("checkbox", { name: "Vận dụng toán học · Kiến thức nền tảng" }).check();
  await expect(dialog.getByText("Đã chọn thêm 2 kỹ năng")).toBeVisible();
  // Tổng chưa đủ 100% thì chưa áp dụng được; "Chia đều 100%" chia lại cho mọi kỹ năng của môn.
  await expect(dialog.getByRole("button", { name: "Lưu và áp dụng" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Chia đều 100%" }).click();
  await expect(weightTotal(dialog)).toContainText("100% / 100%");
  await shot(page, "AD-CRS-05-lien-ket-thu-cong");
  await dialog.getByRole("button", { name: "Lưu và áp dụng" }).click();
  await expect(dialog).toBeHidden();

  const after = await detail(page.request, course.id);
  expect(after.status).toBe("active");
  expect(after.links.map((link) => link.skillName).sort()).toEqual([...before.map((link) => link.skillName), "Giải bài toán tối ưu hóa", "Vận dụng toán học"].sort());
  expect(totalOf(after.links)).toBeCloseTo(1, 6);
  await expect(bodyRows(page).first()).toContainText("Đang áp dụng");
});

test("AD-CRS-07 · Chỉnh sửa liên kết kỹ năng với học phần", async ({ page }) => {
  const course = await courseByCode(page.request, MANUAL);
  const before = await detail(page.request, course.id);
  expect(before.links).toHaveLength(2);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Chỉnh sửa liên kết và trọng số");
  const dialog = page.getByRole("dialog", { name: `${MANUAL} · ${course.name}` });
  const weights = dialog.getByRole("spinbutton", { name: "Trọng số (%)" });
  await expect(weights).toHaveCount(2);
  // Thêm một kỹ năng thứ ba rồi chia lại 60/30/10, kèm ghi chú cấu hình.
  await dialog.getByRole("button", { name: "Thêm liên kết kỹ năng" }).click();
  await dialog.getByRole("combobox", { name: /^Kỹ năng 3/ }).selectOption({ label: "Tư duy thuật toán · Chuyên môn" });
  await weights.nth(0).fill("60");
  await weights.nth(1).fill("30");
  await weights.nth(2).fill("10");
  await dialog.getByRole("textbox", { name: /^Ghi chú cấu hình/ }).fill(NOTE);
  await expect(weightTotal(dialog)).toContainText("100% / 100%");
  await shot(page, "AD-CRS-07-chinh-sua-lien-ket");
  await dialog.getByRole("button", { name: "Lưu và áp dụng" }).click();
  await expect(dialog).toBeHidden();

  const after = await detail(page.request, course.id);
  expect(after.status).toBe("active");
  expect(after.note).toBe(NOTE);
  expect(Object.fromEntries(after.links.map((link) => [link.skillName, Math.round(link.weight * 100)]))).toEqual({
    [before.links[0]!.skillName]: 60, [before.links[1]!.skillName]: 30, "Tư duy thuật toán": 10,
  });
  expect(after.history.length).toBeGreaterThan(before.history.length);
});

test("AD-CRS-08 · Xóa liên kết kỹ năng với học phần", async ({ page }) => {
  const course = await courseByCode(page.request, MANUAL);
  const before = await detail(page.request, course.id);
  expect(before.links).toHaveLength(3);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Xóa liên kết và trọng số");
  const dialog = page.getByRole("dialog", { name: `Xóa liên kết và trọng số · ${MANUAL}` });
  // Bỏ một kỹ năng: tổng không còn 100% nên môn sẽ về Bản nháp.
  await dialog.getByRole("checkbox", { name: /^Tư duy thuật toán/ }).check();
  await expect(dialog.getByRole("alert")).toContainText("chuyển về Bản nháp");
  // Chọn tất cả: môn không còn kỹ năng nào.
  await dialog.getByRole("checkbox", { name: `Chọn tất cả ${before.links.length} kỹ năng` }).check();
  await expect(dialog.getByRole("alert")).toContainText("Môn học sẽ không còn kỹ năng nào");
  await expect(dialog.getByRole("button", { name: "Xác nhận xóa" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: `Tôi xác nhận xóa liên kết và trọng số của ${before.links.length} kỹ năng khỏi ${MANUAL}.` }).check();
  await shot(page, "AD-CRS-08-xoa-lien-ket");
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(dialog).toBeHidden();

  const after = await detail(page.request, course.id);
  expect(after.status).toBe("draft");
  expect(after.links).toEqual([]);
  // Lịch sử cấu hình vẫn giữ các lần lưu trước để đối chiếu.
  expect(after.history.length).toBeGreaterThan(before.history.length);
});

test("AD-CRS-06 · Tạo liên kết kỹ năng với học phần (AI)", async ({ page }) => {
  test.setTimeout(150_000);
  const course = await courseByCode(page.request, AI_COURSE);
  const catalog = (await (await page.request.get(`${API}/skills`)).json()).items.length;
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Tạo liên kết kỹ năng (AI)");
  const dialog = page.getByRole("dialog", { name: `Tạo liên kết kỹ năng (AI) · ${AI_COURSE}` });
  // Nút chỉ bật khi máy AI đang trực tuyến (AI worker của phiên kiểm thử, nói chuyện với mô hình giả lập).
  const create = dialog.getByRole("button", { name: /^(Tạo đề xuất|Tạo lại đề xuất)$/ }).first();
  await expect(create).toBeEnabled({ timeout: 30_000 });
  await create.click();
  await expect(dialog.getByRole("heading", { name: new RegExp(`^AI đề xuất thêm \\d+ kỹ năng và trọng số cho ${AI_COURSE}$`) })).toBeVisible({ timeout: 90_000 });
  // Bỏ các "Kỹ năng mới" (mô hình giả lập đặt tên bằng một câu văn) để không đưa tên giả vào danh mục Kỹ năng.
  const fresh = dialog.getByRole("listitem").filter({ hasText: "Kỹ năng mới" });
  while (await fresh.count()) await fresh.first().getByRole("button", { name: /^Bỏ đề xuất/ }).click();
  // Kỹ năng của vị trí nghề nghiệp chưa có cấu hình năng lực cần chọn nhóm.
  for (const select of await dialog.getByRole("combobox", { name: /Nhóm năng lực/ }).all()) {
    if (!(await select.inputValue())) await select.selectOption({ index: 1 });
  }
  const weights = dialog.getByRole("spinbutton", { name: "Trọng số (%)" });
  const count = await weights.count();
  expect(count).toBeGreaterThan(0);
  const split = evenSplit(count);
  for (let index = 0; index < count; index += 1) await weights.nth(index).fill(String(split[index]));
  await expect(weightTotal(dialog)).toContainText("100% / 100%");
  await shot(page, "AD-CRS-06-lien-ket-ai");
  await dialog.getByRole("button", { name: "Lưu và áp dụng" }).click();
  await expect(dialog).toBeHidden();

  const after = await detail(page.request, course.id);
  expect(after.status).toBe("active");
  expect(after.links).toHaveLength(count);
  expect(totalOf(after.links)).toBeCloseTo(1, 6);
  expect((await (await page.request.get(`${API}/skills`)).json()).items).toHaveLength(catalog);
});

/* ------------------------------------------------------------------ cả chương trình K32 */

test("AD-CRS-09 · Chạy AI cho cả chương trình", async ({ page }) => {
  test.setTimeout(300_000);
  const unlinked = (await courses(page.request, `?cohort=${PROGRAM}`)).filter((course) => course.skillCount === 0);
  expect(unlinked.length).toBeGreaterThan(0);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await page.getByRole("combobox", { name: "Khóa" }).selectOption(PROGRAM);
  const panel = bulk(page);
  await expect(panel).toContainText(`của ${PROGRAM}`);
  const run = panel.getByRole("button", { name: `Chạy AI cho ${unlinked.length} môn chưa có liên kết` });
  await expect(run).toBeEnabled({ timeout: 30_000 });
  await run.click();
  await expect(panel.getByRole("status").filter({ hasText: "Đã gửi" })).toHaveText(`Đã gửi ${unlinked.length} môn học cho máy AI.`);
  await expect(panel.getByRole("progressbar", { name: "Tiến độ chạy AI cho các môn học" })).toBeVisible();
  // Máy AI làm lần lượt từng môn; chờ đến khi không còn môn nào đang chờ hay đang xử lý.
  await expect.poll(async () => {
    const batch = await latestBatch(page.request);
    return batch ? batch.queued + batch.processing : -1;
  }, { timeout: 240_000, intervals: [2_000] }).toBe(0);
  const batch = (await latestBatch(page.request))!;
  expect(batch.total).toBe(unlinked.length);
  expect(batch.failed).toBe(0);
  expect(batch.ready).toBeGreaterThan(0);
  await expect(panel.getByText(`${batch.total}/${batch.total} môn đã xong`)).toBeVisible({ timeout: 20_000 });
  await panel.scrollIntoViewIfNeeded();
  await shot(page, "AD-CRS-09-chay-ai-ca-chuong-trinh");
});

test("AD-CRS-10 · Lưu đề xuất AI cho cả chương trình", async ({ page }) => {
  const batch = (await latestBatch(page.request))!;
  expect(batch.ready).toBeGreaterThan(0);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await page.getByRole("combobox", { name: "Khóa" }).selectOption(PROGRAM);
  const panel = bulk(page);
  const save = panel.getByRole("button", { name: `Lưu ${batch.ready} đề xuất thành bản nháp` });
  await expect(save).toBeVisible();
  // "Lưu và áp dụng" cần đánh dấu xác nhận; lưu bản nháp thì không.
  await expect(panel.getByRole("button", { name: `Lưu và áp dụng ${batch.ready} môn` })).toBeDisabled();
  await panel.scrollIntoViewIfNeeded();
  await shot(page, "AD-CRS-10-luu-de-xuat-ai");
  await save.click();
  await expect(panel.getByRole("status").filter({ hasText: "bản nháp và áp dụng" })).toContainText(`Đã lưu ${batch.ready} bản nháp và áp dụng 0 môn học.`);

  // Mỗi môn của lần chạy thành bản nháp có liên kết, tổng trọng số 100% (máy chủ chia lại cho đủ 100%).
  const drafts = await courses(page.request, `?cohort=${PROGRAM}&status=draft`);
  expect(drafts.length).toBeGreaterThanOrEqual(batch.ready);
  for (const draft of drafts) {
    expect(draft.skillCount, draft.code).toBeGreaterThan(0);
    expect(draft.totalWeight, draft.code).toBeCloseTo(1, 6);
  }
  expect((await latestBatch(page.request))!.ready).toBe(0);
});

test("AD-CRS-11 · Áp dụng bản nháp của cả chương trình", async ({ page }) => {
  const drafts = (await courses(page.request, `?cohort=${PROGRAM}&status=draft`)).filter((course) => course.skillCount > 0 && Math.abs(course.totalWeight - 1) <= 1e-6);
  expect(drafts.length).toBeGreaterThan(0);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await page.getByRole("combobox", { name: "Khóa" }).selectOption(PROGRAM);
  const panel = bulk(page);
  const apply = panel.getByRole("button", { name: `Áp dụng ${drafts.length} bản nháp` });
  await expect(apply).toBeDisabled();
  await panel.getByRole("checkbox", { name: `Tôi hiểu rằng khi áp dụng, ${drafts.length} môn đang ở bản nháp được tính ngay vào đánh giá năng lực của sinh viên mọi khóa có các môn đó.` }).check();
  await panel.scrollIntoViewIfNeeded();
  await shot(page, "AD-CRS-11-ap-dung-ban-nhap");
  await apply.click();
  await expect(panel.getByRole("status").filter({ hasText: "Đã áp dụng" })).toContainText(`Đã áp dụng ${drafts.length} môn học.`);
  for (const draft of drafts) expect((await detail(page.request, draft.id)).status, draft.code).toBe("active");
  expect(await courses(page.request, `?cohort=${PROGRAM}&status=draft`)).toHaveLength(0);
});

test("AD-CRS-12 · Xóa liên kết của cả chương trình", async ({ page, playwright }) => {
  const linked = (await courses(page.request, `?cohort=${PROGRAM}`)).filter((course) => course.skillCount > 0);
  expect(linked.length).toBeGreaterThan(0);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await page.getByRole("combobox", { name: "Khóa" }).selectOption(PROGRAM);
  const panel = bulk(page);
  await panel.getByRole("button", { name: `Xóa liên kết của ${linked.length} môn` }).click();
  const dialog = page.getByRole("dialog", { name: "Xóa liên kết của nhiều môn học" });
  const code = dialog.getByRole("textbox", { name: new RegExp(`^Nhập ${PROGRAM} để xác nhận`) });
  // Nhập sai khóa: biểu mẫu báo lỗi, không môn nào bị xóa.
  await code.fill("K31");
  await dialog.getByRole("button", { name: "Xóa liên kết", exact: true }).click();
  await expect(code).toHaveJSProperty("validationMessage", `Chưa đúng: hãy nhập ${PROGRAM}.`);
  await expect(dialog).toBeVisible();
  expect((await courses(page.request, `?cohort=${PROGRAM}`)).filter((course) => course.skillCount > 0)).toHaveLength(linked.length);
  // Nhập đúng khóa nhưng có môn K32 là học phần duy nhất có kỹ năng mà vị trí nghề nghiệp yêu cầu: hệ thống từ chối, nêu
  // tên kỹ năng cùng vị trí nghề nghiệp, không môn nào bị xóa (quy tắc 12/12/2026).
  await code.fill(PROGRAM);
  await dialog.getByRole("button", { name: "Xóa liên kết", exact: true }).click();
  const refusal = dialog.getByRole("alert").filter({ hasText: "học phần duy nhất" });
  await expect(refusal).toContainText("đây là học phần duy nhất có kỹ năng mà vị trí nghề nghiệp yêu cầu");
  const api = await apiAs(playwright, "admin");
  const blocked = await api.post(`${API}/courses/clear`, { data: { cohort: PROGRAM, confirm: PROGRAM } });
  expect(blocked.status()).toBe(409);
  const lines = (await blocked.json() as { error: string; details: string[] });
  expect(lines.error).toBe("career_skill_last_course");
  expect(lines.details.length).toBeGreaterThan(0);
  for (const line of lines.details) await expect(refusal).toContainText(line);
  await api.dispose();
  await shot(page, "AD-CRS-12-tu-choi-xoa-ky-nang-vi-tri-nghe-nghiep");
  expect((await courses(page.request, `?cohort=${PROGRAM}`)).filter((course) => course.skillCount > 0)).toHaveLength(linked.length);
  // Bỏ các kỹ năng đó khỏi vị trí nghề nghiệp (tạm ẩn, cuối tệp trả lại) rồi xóa lại: xóa liên kết và trọng số của mọi môn K32.
  const names = lines.details.map((line) => line.slice(0, line.lastIndexOf(" (")).toLowerCase());
  lifted.push(...await withTestDatabase(async (client) => (await client.query<{ id: string }>(`UPDATE career_requirements SET deleted_at=now()
    WHERE deleted_at IS NULL AND skill_id IN (SELECT id FROM career_skills WHERE lower(name)=ANY($1::text[]) AND deleted_at IS NULL) RETURNING id`,
  [names])).rows.map((row) => row.id)));
  expect(lifted.length).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toBeHidden();
  await panel.getByRole("button", { name: `Xóa liên kết của ${linked.length} môn` }).click();
  await code.fill(PROGRAM);
  await shot(page, "AD-CRS-12-xoa-lien-ket-ca-chuong-trinh");
  await dialog.getByRole("button", { name: "Xóa liên kết", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByRole("status").filter({ hasText: "Đã xóa liên kết" })).toContainText(`Đã xóa liên kết và trọng số của ${linked.length} môn học.`);
  const after = await courses(page.request, `?cohort=${PROGRAM}`);
  expect(after.filter((course) => course.skillCount > 0)).toHaveLength(0);
  for (const course of after.filter((item) => linked.some((other) => other.id === item.id))) expect(course.status, course.code).toBe("draft");
  // Môn không thuộc K32 giữ nguyên liên kết.
  const others = (await courses(page.request, "?cohort=K29")).filter((course) => !course.cohorts.includes(PROGRAM));
  expect(others.some((course) => course.skillCount > 0)).toBeTruthy();
});

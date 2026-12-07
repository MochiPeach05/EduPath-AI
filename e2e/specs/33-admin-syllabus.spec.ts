// Đề cương chi tiết (AD-SYL-01…07) trong trang Cấu hình kỹ năng môn học: import đề cương của một môn và của nhiều môn, xem
// trước trước khi lưu, import lại (cập nhật) và tải xuống; AI (mô hình giả lập, qua hàng đợi và AI worker thật) đọc chuẩn
// đầu ra của đề cương rồi cập nhật ngay kỹ năng và trọng số của môn. Đề cương là file giả lập do kịch bản tạo
// (support/syllabus-files.ts: Word dựng bằng JSZip, PDF in từ Chromium), gắn với ba môn chỉ có ở K32 (không thuộc chương
// trình của sinh viên nào trong các kịch bản khác). Cuối tệp, cấu hình kỹ năng của ba môn trở lại như trước (môn chưa cấu
// hình hoặc đã lưu trữ thì được lưu trữ); file đề cương vẫn gắn với môn vì hệ thống không có chức năng xóa đề cương.
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { apiAs, expect, openAdmin, shot, signedInAs, test } from "../support/fixtures.js";
import { DOCX_TYPE, syllabusDocx, syllabusPdf, textFile, type UploadFile } from "../support/syllabus-files.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("admin"));

const API = "/api/admin/competencies";
/** Ba môn chỉ có ở K32: một môn import riêng (AD-SYL-01, 04, 05) và hai môn import cùng lúc (AD-SYL-02). */
const SINGLE = "71AIEL40103";
const FIRST = "71ITSE41703";
const SECOND = "71ITSE41803";
/** Mã học phần không có trong chương trình đào tạo nào. */
const UNKNOWN = "71TEST99999";
const EXTRA_OUTCOME = "Xây dựng quy trình xử lý dữ liệu lớn với Apache Spark và trực quan hóa kết quả phân tích.";

type Status = "missing" | "draft" | "active" | "archived";
type Course = { id: string; code: string; name: string; cohorts: string[]; status: Status; syllabus: { filename: string; state: string } | null };
type Outcome = { code: string; text: string };
type Syllabus = {
  filename: string; contentType: string; fileSize: number; state: string; errorCode: string | null; detectedCode: string | null; codeSource: string | null;
  outcomes: { knowledge: Outcome[]; skills: Outcome[]; attitudes: Outcome[] } | null;
  applied: { status: "applied" | "empty"; items: { skillName: string; percent: number; reason: string }[] } | null;
};
type Detail = { courseId: string; status: Status; version: string | null; note: string; links: { skillId: string; skillName: string; weight: number }[];
  history: { note?: string | null }[]; syllabus: Syllabus | null };
type Batch = { id: string; phase: string; total: number; done: number; failed: number; addedSkills: string[] };

const courseByCode = async (request: APIRequestContext, code: string): Promise<Course> =>
  ((await (await request.get(`${API}/courses?q=${code}`)).json()).items as Course[]).find((course) => course.code === code)!;
const detail = async (request: APIRequestContext, id: string): Promise<Detail> => (await request.get(`${API}/courses/${id}`)).json();
const latestBatch = async (request: APIRequestContext): Promise<Batch | null> => (await (await request.get(`${API}/syllabi/batches/latest`)).json()).batch;
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const totalOf = (links: { weight: number }[]) => links.reduce((sum, link) => sum + link.weight, 0);

/** Chờ AI xử lý xong đề cương của môn: đọc chuẩn đầu ra → bổ sung danh mục kỹ năng → cập nhật kỹ năng của môn. */
async function settled(request: APIRequestContext, id: string): Promise<Detail> {
  await expect.poll(async () => (await detail(request, id)).syllabus?.state ?? "none", { timeout: 120_000, intervals: [1_000, 2_000] })
    .toMatch(/^(done|failed|unreadable|stored)$/);
  return detail(request, id);
}

const panel = (page: Page) => page.getByRole("region", { name: "Đề cương chi tiết", exact: true });
const preview = (dialog: Locator) => dialog.getByRole("region", { name: "Xem trước đề cương chi tiết" });
/** Dòng xem trước của một file: tìm theo ô tên file (thông báo "Trùng môn …" của dòng khác cũng nhắc tên file này). */
const previewRow = (dialog: Locator, fileName: string) =>
  preview(dialog).getByRole("row").filter({ has: dialog.page().getByText(fileName, { exact: true }) });
const fileInput = (dialog: Locator) => dialog.locator('input[type="file"]');

/** Tìm đúng môn theo mã rồi chọn một mục trong menu Thao tác của dòng. */
async function courseAction(page: Page, course: Course, item: string) {
  await page.getByRole("textbox", { name: "Tìm môn học" }).fill(course.code);
  await page.getByRole("button", { name: `Thao tác với ${course.code} · ${course.name}`, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/** File đã import lần cuối cho môn SINGLE (AD-SYL-04), để so với file tải về (AD-SYL-05). */
let lastImported: UploadFile | null = null;

/* ------------------------------------------------------------------ chụp lại và khôi phục cấu hình ba môn */

type Saved = { code: string; status: Status; links: { skillId: string; weight: number }[]; note: string };
const saved = new Map<string, Saved>();

test.beforeAll(async ({ playwright }) => {
  const api = await apiAs(playwright, "admin");
  for (const code of [SINGLE, FIRST, SECOND]) {
    const course = await courseByCode(api, code);
    expect(course, `môn ${code} có trong chương trình đào tạo`).toBeDefined();
    expect(course.syllabus, `môn ${code} chưa có đề cương trước kịch bản`).toBeNull();
    const current = course.status === "missing" ? null : await detail(api, course.id);
    saved.set(course.id, { code, status: course.status, note: current?.note ?? "", links: (current?.links ?? []).map(({ skillId, weight }) => ({ skillId, weight })) });
  }
  await api.dispose();
});

test.afterAll(async ({ playwright }, testInfo) => {
  testInfo.setTimeout(180_000);
  const api = await apiAs(playwright, "admin");
  // Chờ AI làm xong lượt import cuối (nếu một bước trước thất bại giữa chừng) để không có thay đổi nào đến sau khi khôi phục.
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline && ((await latestBatch(api))?.phase ?? "done") !== "done") await new Promise((resolve) => setTimeout(resolve, 2_000));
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
    const same = now.status === before.status && now.note === before.note && now.links.length === before.links.length
      && now.links.every((link) => before.links.some((other) => other.skillId === link.skillId && Math.abs(other.weight - link.weight) < 1e-9));
    if (same) continue;
    const response = await api.put(`${API}/courses/${id}`, { headers: { "x-version": now.version ?? "new" },
      data: { status: before.status, links: before.links, note: before.note } });
    if (!response.ok()) problems.push(`${before.code}: khôi phục trả về ${response.status()}`);
  }
  await api.dispose();
  expect(problems, "cấu hình kỹ năng của ba môn được trả lại như trước").toEqual([]);
});

/* ------------------------------------------------------------------ import và xem trước */

test("AD-SYL-03 · Xem trước đề cương chi tiết khi import", async ({ page }) => {
  const first = await courseByCode(page.request, FIRST);
  const second = await courseByCode(page.request, SECOND);
  // Năm file một lượt: hai đề cương hợp lệ (một Word ghi mã trong nội dung, một PDF chỉ có mã ở tên file), một đề cương
  // của môn không có trong chương trình, một file không phải Word/PDF và một bản sao trùng môn với file đầu.
  const files = [
    await syllabusDocx(`de-cuong-${FIRST}.docx`, first),
    await syllabusPdf(page, `${SECOND}_de-cuong-kiem-thu.pdf`, second, { withCode: false }),
    await syllabusDocx("de-cuong-mon-ngoai-chuong-trinh.docx", { code: UNKNOWN, name: "Học phần ngoài chương trình" }),
    textFile("ghi-chu-kiem-thu.txt"),
    await syllabusDocx(`${FIRST}-ban-sao.docx`, first),
  ];
  await openAdmin(page, "cau-hinh-mon-hoc");
  await panel(page).getByRole("button", { name: "Import đề cương chi tiết" }).click();
  const dialog = page.getByRole("dialog", { name: "Import đề cương chi tiết", exact: true });
  await fileInput(dialog).setInputFiles(files);
  await expect(dialog.getByRole("status").filter({ hasText: "Lưu được" })).toHaveText("Lưu được 2 đề cương · 3 file không lưu được.", { timeout: 60_000 });

  await expect(previewRow(dialog, files[0]!.name)).toContainText(`Word`);
  await expect(previewRow(dialog, files[0]!.name)).toContainText(`${FIRST} ${first.name}`);
  await expect(previewRow(dialog, files[0]!.name)).toContainText("Sẽ lưu và gắn với môn học.");
  await expect(previewRow(dialog, files[1]!.name)).toContainText("PDF");
  await expect(previewRow(dialog, files[1]!.name)).toContainText("lấy từ tên file");
  await expect(previewRow(dialog, files[1]!.name)).toContainText(`${SECOND} ${second.name}`);
  await expect(previewRow(dialog, files[1]!.name)).toContainText("Mã môn lấy từ tên file.");
  await expect(previewRow(dialog, files[2]!.name)).toContainText(`Không tìm thấy môn học có mã ${UNKNOWN} trong các chương trình đào tạo đang dùng.`);
  await expect(previewRow(dialog, files[3]!.name)).toContainText("Chỉ nhận file Word (.docx) hoặc PDF.");
  await expect(previewRow(dialog, files[4]!.name)).toContainText(`Trùng môn ${FIRST} với file "${files[0]!.name}" (dòng 1); chỉ file đó được lưu.`);
  for (const index of [0, 1]) await expect(previewRow(dialog, files[index]!.name)).toContainText("Sẽ lưu");
  for (const index of [2, 3, 4]) await expect(previewRow(dialog, files[index]!.name)).toContainText("Không lưu");
  await expect(dialog.getByRole("button", { name: "Lưu 2 đề cương" })).toBeEnabled();
  await shot(page, "AD-SYL-03-xem-truoc-de-cuong");

  // Hủy: không lưu gì, bản xem trước bị bỏ.
  const dropped = page.waitForResponse((response) => response.request().method() === "DELETE" && response.url().includes("/syllabi/uploads/"));
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toBeHidden();
  expect((await dropped).status()).toBe(200);
  for (const code of [FIRST, SECOND]) expect((await courseByCode(page.request, code)).syllabus, code).toBeNull();
});

test("AD-SYL-01 · Import đề cương chi tiết từng môn học", async ({ page }) => {
  const course = await courseByCode(page.request, SINGLE);
  const other = await courseByCode(page.request, FIRST);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Import đề cương chi tiết");
  const dialog = page.getByRole("dialog", { name: `Import đề cương chi tiết · ${SINGLE}` });
  await expect(dialog).toContainText(`${SINGLE} · ${course.name}`);
  // Đề cương của một môn khác bị từ chối ngay ở bước xem trước.
  const wrong = await syllabusDocx(`de-cuong-${FIRST}.docx`, other);
  await fileInput(dialog).setInputFiles(wrong);
  await expect(previewRow(dialog, wrong.name)).toContainText(`File ghi mã môn ${FIRST}, không phải môn ${SINGLE}. Hãy chọn đúng đề cương của môn này.`);
  await expect(dialog.getByRole("button", { name: "Lưu 0 đề cương" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Hủy" }).click();
  await expect(dialog).toBeHidden();

  // Đúng đề cương của môn: xem trước, lưu, AI bắt đầu đọc.
  const file = await syllabusDocx(`de-cuong-${SINGLE}.docx`, course);
  await courseAction(page, course, "Import đề cương chi tiết");
  await fileInput(dialog).setInputFiles(file);
  await expect(previewRow(dialog, file.name)).toContainText("Sẽ lưu");
  await dialog.getByRole("button", { name: "Lưu 1 đề cương" }).click();
  const result = dialog.getByRole("status").filter({ hasText: "Đã lưu" });
  await expect(result).toContainText("Đã lưu 1 đề cương chi tiết.");
  await expect(result).toContainText("AI đang đọc 1 đề cương");
  await shot(page, "AD-SYL-01-import-tung-mon");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Cột Đề cương chi tiết của môn có link tải về; lịch sử của môn ghi lần import.
  await expect(page.getByRole("link", { name: `Tải đề cương chi tiết ${SINGLE} · ${course.name} (${file.name})` })).toBeVisible();
  const info = await detail(page.request, course.id);
  expect(info.syllabus).toMatchObject({ filename: file.name, contentType: DOCX_TYPE, fileSize: file.buffer.length, detectedCode: SINGLE, codeSource: "content" });
  expect(info.history.some((entry) => entry.note === `Import đề cương chi tiết: ${file.name}`)).toBeTruthy();
  lastImported = file;
});

test("AD-SYL-02 · Import đề cương chi tiết nhiều môn học", async ({ page }) => {
  const first = await courseByCode(page.request, FIRST);
  const second = await courseByCode(page.request, SECOND);
  const files = [
    await syllabusDocx(`de-cuong-${FIRST}.docx`, first),
    await syllabusPdf(page, `${SECOND}_de-cuong-kiem-thu.pdf`, second, { withCode: false }),
  ];
  await openAdmin(page, "cau-hinh-mon-hoc");
  await panel(page).getByRole("button", { name: "Import đề cương chi tiết" }).click();
  const dialog = page.getByRole("dialog", { name: "Import đề cương chi tiết", exact: true });
  await fileInput(dialog).setInputFiles(files);
  await expect(dialog.getByRole("status").filter({ hasText: "Lưu được" })).toHaveText("Lưu được 2 đề cương · 0 file không lưu được.", { timeout: 60_000 });
  await dialog.getByRole("button", { name: "Lưu 2 đề cương" }).click();
  const result = dialog.getByRole("status").filter({ hasText: "Đã lưu" });
  await expect(result).toContainText("Đã lưu 2 đề cương chi tiết.");
  await expect(result).toContainText("AI đang đọc 2 đề cương");
  await shot(page, "AD-SYL-02-import-nhieu-mon");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Dòng tiến độ của lượt import mới nhất ở khu Đề cương chi tiết.
  await expect(panel(page).getByRole("status")).toContainText("Lượt import lúc");
  for (const [index, course] of [first, second].entries()) {
    const info = await detail(page.request, course.id);
    expect(info.syllabus, course.code).toMatchObject({ filename: files[index]!.name, fileSize: files[index]!.buffer.length, detectedCode: course.code });
  }
  expect((await detail(page.request, second.id)).syllabus).toMatchObject({ contentType: "application/pdf", codeSource: "file_name" });
});

/* ------------------------------------------------------------------ AI đọc đề cương */

test("AD-SYL-06 · Trích xuất chuẩn đầu ra từ đề cương chi tiết", async ({ page }) => {
  test.setTimeout(180_000);
  const course = await courseByCode(page.request, SINGLE);
  const info = await settled(page.request, course.id);
  expect(info.syllabus!.state).toBe("done");
  const outcomes = info.syllabus!.outcomes!;
  // Ba loại chuẩn đầu ra: kiến thức, kỹ năng, mức độ tự chủ và trách nhiệm (thái độ).
  expect(outcomes.knowledge.length).toBeGreaterThan(0);
  expect(outcomes.skills.length).toBeGreaterThan(0);
  expect(outcomes.attitudes.length).toBeGreaterThan(0);

  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: `${SINGLE} · ${course.name}` });
  const section = dialog.getByRole("region", { name: "Đề cương chi tiết" });
  await expect(section.getByRole("heading", { name: "Chuẩn đầu ra kỹ năng (AI trích từ đề cương)" })).toBeVisible();
  await expect(section.getByRole("list").first().getByRole("listitem")).toHaveCount(outcomes.skills.length);
  await expect(section).toContainText(outcomes.skills[0]!.text);
  await expect(section).toContainText(`Chuẩn đầu ra kiến thức (${outcomes.knowledge.length})`);
  await expect(section).toContainText(`Chuẩn đầu ra thái độ (${outcomes.attitudes.length})`);
  await expect(section).toContainText(`mã ${SINGLE}`);
  await section.scrollIntoViewIfNeeded();
  await shot(page, "AD-SYL-06-chuan-dau-ra");
});

test("AD-SYL-07 · Đề xuất kỹ năng cho môn học từ đề cương chi tiết", async ({ page }) => {
  test.setTimeout(240_000);
  for (const code of [SINGLE, FIRST, SECOND]) {
    const course = await courseByCode(page.request, code);
    const info = await settled(page.request, course.id);
    expect(info.syllabus!.state, code).toBe("done");
    expect(info.syllabus!.applied?.status, code).toBe("applied");
    const items = info.syllabus!.applied!.items;
    expect(items.length, code).toBeGreaterThan(0);
    expect(items.reduce((sum, item) => sum + item.percent, 0), code).toBe(100);
    // Áp dụng ngay: cấu hình đang áp dụng của môn gồm đúng các kỹ năng AI chọn, tổng trọng số 100%.
    expect(info.status, code).toBe("active");
    expect(info.links.map((link) => link.skillName).sort(), code).toEqual(items.map((item) => item.skillName).sort());
    expect(totalOf(info.links), code).toBeCloseTo(1, 6);
  }
  // Lượt import nhiều môn đã xong; kỹ năng AI thêm vào Cấu hình năng lực (nếu có) đều đang được môn nào đó dùng.
  const batch = (await latestBatch(page.request))!;
  expect(batch).toMatchObject({ phase: "done", total: 2, done: 2, failed: 0 });
  const profiles = ((await (await page.request.get(`${API}/skills`)).json()).items as { name: string; courseCount: number }[]);
  for (const name of batch.addedSkills) expect(profiles.find((skill) => skill.name === name)?.courseCount ?? 0, name).toBeGreaterThan(0);

  const first = await courseByCode(page.request, FIRST);
  const items = (await detail(page.request, first.id)).syllabus!.applied!.items;
  await openAdmin(page, "cau-hinh-mon-hoc");
  await expect(panel(page).getByRole("status")).toContainText("2 môn đã cập nhật kỹ năng");
  await courseAction(page, first, "Xem chi tiết");
  const dialog = page.getByRole("dialog", { name: `${FIRST} · ${first.name}` });
  await expect(dialog).toContainText("Đang áp dụng");
  const applied = dialog.getByRole("region", { name: "Kỹ năng AI cập nhật từ đề cương" });
  await expect(applied.getByRole("rowgroup").last().getByRole("row")).toHaveCount(items.length);
  for (const item of items) await expect(applied).toContainText(item.skillName);
  await applied.scrollIntoViewIfNeeded();
  await shot(page, "AD-SYL-07-ky-nang-tu-de-cuong");
});

/* ------------------------------------------------------------------ cập nhật và tải xuống */

test("AD-SYL-04 · Cập nhật đề cương chi tiết của môn học", async ({ page }) => {
  test.setTimeout(180_000);
  const course = await courseByCode(page.request, SINGLE);
  const before = await detail(page.request, course.id);
  expect(before.syllabus).not.toBeNull();
  const updated = await syllabusDocx(`de-cuong-${SINGLE}-cap-nhat.docx`, course, { extra: EXTRA_OUTCOME });
  await openAdmin(page, "cau-hinh-mon-hoc");
  await courseAction(page, course, "Import lại đề cương chi tiết");
  const dialog = page.getByRole("dialog", { name: `Import đề cương chi tiết · ${SINGLE}` });
  await fileInput(dialog).setInputFiles(updated);
  await expect(previewRow(dialog, updated.name)).toContainText("Sẽ thay");
  await expect(previewRow(dialog, updated.name)).toContainText(`Sẽ thay đề cương hiện có của môn ("${before.syllabus!.filename}").`);
  await expect(dialog.getByRole("status").filter({ hasText: "Lưu được" })).toHaveText("Lưu được 1 đề cương (1 môn thay đề cương cũ) · 0 file không lưu được.");
  await shot(page, "AD-SYL-04-cap-nhat-de-cuong");
  await dialog.getByRole("button", { name: "Lưu 1 đề cương" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Đã lưu" })).toContainText("Đã lưu 1 đề cương chi tiết.");
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  lastImported = updated;

  // Đề cương mới thay đề cương cũ; AI đọc lại và cập nhật kỹ năng; cấu hình cũ vẫn nằm trong lịch sử của môn.
  const after = await settled(page.request, course.id);
  expect(after.syllabus).toMatchObject({ filename: updated.name, fileSize: updated.buffer.length, state: "done" });
  expect(after.syllabus!.applied?.status).toBe("applied");
  expect(after.history.length).toBeGreaterThan(before.history.length);
  expect(after.history.some((entry) => entry.note === `Import đề cương chi tiết: ${updated.name}`)).toBeTruthy();
  await expect(page.getByRole("link", { name: `Tải đề cương chi tiết ${SINGLE} · ${course.name} (${updated.name})` })).toBeVisible();
});

test("AD-SYL-05 · Tải xuống đề cương chi tiết của môn học", async ({ page, playwright }) => {
  const course = await courseByCode(page.request, SINGLE);
  const info = await detail(page.request, course.id);
  expect(lastImported, "đề cương đã import ở các bước trước").not.toBeNull();
  const expected = lastImported!;
  expect(info.syllabus!.filename).toBe(expected.name);
  await openAdmin(page, "cau-hinh-mon-hoc");
  await page.getByRole("textbox", { name: "Tìm môn học" }).fill(SINGLE);
  const link = page.getByRole("link", { name: `Tải đề cương chi tiết ${SINGLE} · ${course.name} (${expected.name})` });
  await expect(link).toBeVisible();
  await shot(page, "AD-SYL-05-tai-xuong-de-cuong");
  const downloading = page.waitForEvent("download");
  await link.click();
  const download = await downloading;
  // Đúng tên và đúng từng byte của file đã import.
  expect(download.suggestedFilename()).toBe(expected.name);
  expect(sha(await readFile((await download.path())!))).toBe(sha(expected.buffer));

  // Cố vấn học tập cũng tải được qua cùng đường dẫn; môn chưa có đề cương trả về 404.
  const advisor = await apiAs(playwright, "cvht");
  const response = await advisor.get(`${API}/courses/${course.id}/syllabus`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain(DOCX_TYPE);
  expect(sha(await response.body())).toBe(sha(expected.buffer));
  const without = ((await (await advisor.get(`${API}/courses?cohort=K29`)).json()).items as Course[]).find((item) => !item.syllabus)!;
  expect((await advisor.get(`${API}/courses/${without.id}/syllabus`)).status()).toBe(404);
  await advisor.dispose();
});

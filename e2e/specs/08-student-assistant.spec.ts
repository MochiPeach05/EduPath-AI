// Trợ lý AI (STU-CHAT-01…09): cuộc trò chuyện mới, hỏi đáp, lịch sử, tìm và xóa cuộc trò chuyện; câu hỏi về khoảng trống kỹ
// năng, lộ trình, lý do đề xuất môn học và tài nguyên tự học. Câu trả lời do mô hình giả lập viết (lời văn cố định) và trích
// dẫn mọi nguồn máy chủ đưa vào câu hỏi gửi mô hình, nên kịch bản kiểm tra được máy chủ đã chọn đúng dữ liệu của sinh viên
// (hybrid RAG: dữ liệu SQL của sinh viên + tìm kiếm BM25/vector trong kho tri thức) cho từng loại câu hỏi.
import type { Page } from "@playwright/test";
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";
import { ensureRoadmap, ensureTarget } from "../support/student.js";

test.describe.configure({ mode: "serial" });
test.use(signedInAs("sv_k29"));

const TARGET = "Lập trình viên toàn diện";
type Source = { n: number; kind: string; title: string; link: string | null };
type Message = { id: string; role: string; content: string; status: string; sources: Source[]; feedback: number | null };

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(240_000);
  const context = await browser.newContext(signedInAs("sv_k29"));
  await ensureTarget(context.request, TARGET);
  await ensureRoadmap(context.request);
  await context.close();
});

let lastAsked = 0;
/** Asks in the open conversation (or starts one) and waits for the answer; returns it as stored (status, sources). */
async function ask(page: Page, question: string): Promise<Message> {
  // The server takes at most one question every 3 seconds from a student.
  const wait = lastAsked + 3_500 - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  const chat = page.getByRole("region", { name: "Trò chuyện với Trợ lý AI" });
  await chat.getByRole("textbox", { name: "Câu hỏi của bạn" }).fill(question);
  const posted = page.waitForResponse((response) => response.request().method() === "POST"
    && /\/api\/student\/assistant\/threads(\/[^/]+\/messages)?$/.test(new URL(response.url()).pathname));
  await chat.getByRole("button", { name: "Gửi câu hỏi" }).click();
  const response = await posted;
  lastAsked = Date.now();
  expect(response.status()).toBeLessThan(300);
  const answer = ((await response.json()).messages as Message[]).find((message) => message.role === "assistant")!;
  const read = async () => (await (await page.request.get(`/api/student/assistant/messages/${answer.id}`)).json()).message as Message;
  await expect.poll(async () => (await read()).status, { timeout: 60_000 }).toBe("completed");
  // The page reads the answer once a second and shows it under the question.
  await expect(chat.getByRole("list", { name: "Nội dung cuộc trò chuyện" })).toContainText(`Bạn hỏi: ${question}`);
  return read();
}
const titles = (message: Message) => message.sources.map((source) => source.title);
const kinds = (message: Message) => message.sources.map((source) => source.kind);

async function newConversation(page: Page) {
  await openStudent(page, "assistant");
  await page.getByRole("region", { name: "Cuộc trò chuyện" }).getByRole("button", { name: "Cuộc trò chuyện mới" }).click();
}

test("STU-CHAT-01 · Tạo cuộc trò chuyện mới", async ({ page }) => {
  await newConversation(page);
  const answer = await ask(page, "Điểm trung bình tích lũy của mình là bao nhiêu?");
  expect(answer.content.length).toBeGreaterThan(20);
  // A grade question is answered from the student's transcript.
  expect(titles(answer)).toContain("Bảng điểm của bạn");
  const threads = page.getByRole("region", { name: "Cuộc trò chuyện" });
  await expect(threads.getByRole("button", { name: /^Điểm trung bình tích lũy của mình là bao nhiêu\?/ })).toBeVisible();
  await shot(page, "STU-CHAT-01-cuoc-tro-chuyen-moi");
});

test("STU-CHAT-04 · Hỏi đáp với trợ lý AI", async ({ page }) => {
  await openStudent(page, "assistant");
  await page.getByRole("region", { name: "Cuộc trò chuyện" }).getByRole("button", { name: /^Điểm trung bình tích lũy/ }).click();
  const answer = await ask(page, "Còn số tín chỉ tích lũy của mình thì sao?");
  const chat = page.getByRole("region", { name: "Trò chuyện với Trợ lý AI" });
  const items = chat.getByRole("list", { name: "Nội dung cuộc trò chuyện" }).getByRole("listitem");
  await expect.poll(() => items.count()).toBeGreaterThanOrEqual(4);
  // Each answer lists the sources it cites, each a link to the page it comes from.
  await expect(chat.getByRole("link", { name: /Bảng điểm của bạn/ }).last()).toBeVisible();
  // The page shows the second answer's rating once it reads that answer: rate the second one, not the first.
  const helpful = chat.getByRole("button", { name: "Câu trả lời hữu ích" });
  await expect(helpful).toHaveCount(2);
  await helpful.last().click();
  await expect.poll(async () => (await (await page.request.get(`/api/student/assistant/messages/${answer.id}`)).json()).message.feedback).toBe(1);
  await shot(page, "STU-CHAT-04-hoi-dap");
});

test("STU-CHAT-05 · Lưu lịch sử trò chuyện", async ({ page }) => {
  await openStudent(page, "assistant");
  const threads = page.getByRole("region", { name: "Cuộc trò chuyện" });
  await threads.getByRole("button", { name: /^Điểm trung bình tích lũy/ }).click();
  const content = page.getByRole("list", { name: "Nội dung cuộc trò chuyện" });
  await expect(content).toContainText("Bạn hỏi: Điểm trung bình tích lũy của mình là bao nhiêu?");
  await expect(content).toContainText("Bạn hỏi: Còn số tín chỉ tích lũy của mình thì sao?");
  const saved = await (await page.request.get("/api/student/assistant/threads")).json();
  expect(saved.threads.length).toBeGreaterThanOrEqual(1);
  await shot(page, "STU-CHAT-05-lich-su");
});

test("STU-CHAT-06 · Giải thích khoảng trống kỹ năng cho sinh viên", async ({ page }) => {
  await newConversation(page);
  const answer = await ask(page, "Vì sao mình còn thiếu kỹ năng cho vị trí nghề nghiệp mục tiêu?");
  expect(titles(answer)).toContain("Kỹ năng của vị trí nghề nghiệp mục tiêu (kết quả đánh giá năng lực)");
  expect(titles(answer)).toContain("Mức các kỹ năng của bạn");
  await expect(page.getByRole("link", { name: /Kỹ năng của vị trí nghề nghiệp mục tiêu/ }).last()).toHaveAttribute("href", /skill-gap/);
  await shot(page, "STU-CHAT-06-giai-thich-khoang-trong");
});

test("STU-CHAT-07 · Tư vấn lộ trình học tập cá nhân hóa cho sinh viên", async ({ page }) => {
  await newConversation(page);
  const answer = await ask(page, "Học kỳ tới mình nên học những môn nào?");
  expect(titles(answer)).toContain("Lộ trình AI đề xuất cho bạn");
  expect(titles(answer)).toContain("Học phần đang học, cần học, cần học lại và có thể học cải thiện");
  await shot(page, "STU-CHAT-07-tu-van-lo-trinh");
});

test("STU-CHAT-08 · Giải thích lý do đề xuất môn học cho sinh viên", async ({ page }) => {
  await newConversation(page);
  const answer = await ask(page, "Tại sao EduPath AI đề xuất mình học cải thiện môn Lập trình ứng dụng Web?");
  // A "why this course" question is answered from the student's own facts: the AI roadmap that proposed the course and the
  // list of courses that may be retaken for a better grade (học cải thiện), next to the transcript.
  expect(titles(answer)).toContain("Lộ trình AI đề xuất cho bạn");
  expect(titles(answer)).toContain("Học phần đang học, cần học, cần học lại và có thể học cải thiện");
  expect(titles(answer)).toContain("Bảng điểm của bạn");
  await shot(page, "STU-CHAT-08-ly-do-de-xuat");
});

test("STU-CHAT-09 · Gợi ý tài nguyên tự học cho sinh viên", async ({ page }) => {
  await newConversation(page);
  const answer = await ask(page, "Gợi ý tài liệu tự học cho các kỹ năng mình còn thiếu");
  // Self-study resources of the skills still below the threshold (JavaScript/TypeScript, HTML/CSS, SQL) come first.
  expect(kinds(answer)).toContain("resource");
  expect(answer.sources.filter((source) => source.kind === "resource").map((source) => source.title).join(" | "))
    .toMatch(/JavaScript|HTML|SQL/);
  await shot(page, "STU-CHAT-09-tai-nguyen-tu-hoc");
});

test("STU-CHAT-02 · Tìm kiếm cuộc trò chuyện", async ({ page }) => {
  await openStudent(page, "assistant");
  const threads = page.getByRole("region", { name: "Cuộc trò chuyện" });
  await threads.getByRole("searchbox", { name: "Tìm cuộc trò chuyện" }).fill("tài liệu tự học");
  await expect(threads.getByRole("button", { name: /^Gợi ý tài liệu tự học/ }).first()).toBeVisible();
  await expect(threads.getByRole("button", { name: /^Điểm trung bình tích lũy/ })).toHaveCount(0);
  await shot(page, "STU-CHAT-02-tim-cuoc-tro-chuyen");
  const search = await (await page.request.get(`/api/student/assistant/search?q=${encodeURIComponent("tín chỉ tích lũy")}`)).json();
  expect(search.results.length).toBeGreaterThanOrEqual(1);
});

test("STU-CHAT-03 · Xóa cuộc trò chuyện", async ({ page }) => {
  await openStudent(page, "assistant");
  const threads = page.getByRole("region", { name: "Cuộc trò chuyện" });
  const before = (await (await page.request.get("/api/student/assistant/threads")).json()).threads.length;
  await threads.getByRole("button", { name: /^Xóa cuộc trò chuyện: Học kỳ tới mình nên học/ }).click();
  // The question "Xóa cuộc trò chuyện này? [Xóa] [Hủy]" opens under the conversation.
  const confirm = page.getByRole("group", { name: "Xác nhận xóa cuộc trò chuyện" });
  await expect(confirm).toBeVisible();
  await shot(page, "STU-CHAT-03-xac-nhan-xoa");
  await confirm.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(threads.getByRole("button", { name: /^Học kỳ tới mình nên học/ })).toHaveCount(0);
  await expect.poll(async () => (await (await page.request.get("/api/student/assistant/threads")).json()).threads.length).toBe(before - 1);
});

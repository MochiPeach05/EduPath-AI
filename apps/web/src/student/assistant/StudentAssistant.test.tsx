import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import StudentAssistant, { ANSWER_POLL_MS, AssistantView, OFFLINE_NOTICE, fitWelcome, newestFirst, type AssistantViewProps } from "./StudentAssistant";
import { DeleteConfirm, searchResults, type ThreadSearch, threadAuthorTag, threadTimeLabel } from "./AssistantThreadList";
import { FALLBACK_SUGGESTIONS, STARTER_QUESTIONS, offeredQuestions, readSuggestions } from "./assistant-questions";
import { assistantApi, assistantErrorMessage, watchAnswer } from "./assistant-api";
import type { AssistantMessage, AssistantThread } from "./assistant-types";

// Synthetic conversations only (no student data).
const now = new Date("2026-10-28T05:00:00.000Z"); // 12:00 in Vietnam
const thread = (id: string, title: string, updatedAt: string): AssistantThread => ({ id, title, createdAt: updatedAt, updatedAt });
const threads = [
  thread("t1", "Mình còn thiếu những kỹ năng nào cho vị trí nghề nghiệp mục tiêu?", "2026-10-28T02:40:00.000Z"),
  thread("t2", "Học kỳ tới mình nên học những môn nào?", "2026-10-27T03:00:00.000Z"),
];
const message = (id: string, role: AssistantMessage["role"], content: string, extra: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id, threadId: "t1", role, content, status: "completed", errorCode: null, sources: [], feedback: null,
  createdAt: "2026-10-28T02:40:00.000Z", completedAt: role === "assistant" ? "2026-10-28T02:40:30.000Z" : null, ...extra,
});
const question = message("q1", "user", "Mình còn thiếu những kỹ năng nào cho vị trí nghề nghiệp mục tiêu?");
const answer = message("a1", "assistant", "So với vị trí nghề nghiệp mục tiêu, bạn còn thiếu [1]:\n- **Kiểm thử phần mềm** [2]\n- Điện toán đám mây, tự học ở https://example.edu/cloud [3]", {
  sources: [
    { n: 1, kind: "assessment", title: "Kết quả Đánh giá năng lực", link: "#competency" },
    { n: 2, kind: "skill", title: "Khoảng trống kỹ năng", link: "#skill-gap" },
    { n: 3, kind: "resource", title: "Khóa học điện toán đám mây", link: "https://example.edu/cloud" },
    { n: 4, kind: "guide", title: "Quy chế đào tạo", link: null },
  ],
  feedback: 1,
});

const view = (props: Partial<AssistantViewProps> = {}) => renderToStaticMarkup(<AssistantView
  threads={threads} listError="" onReloadList={() => undefined} workerOnline suggestions={null} selectedId={null} messages={null} loadError=""
  onReloadConversation={() => undefined} onSelect={() => undefined} onSend={async () => true} sending={false} sendError=""
  onDelete={async () => null} onRetry={async () => true} retrying={null} onRate={() => undefined} actionError={null}
  announcement={{ text: "", n: 0 }} now={now} {...props} />);
const conversation = (messages: AssistantMessage[], props: Partial<AssistantViewProps> = {}) => view({ selectedId: "t1", messages, ...props });
/** The suggested questions above the box, in order. */
const chipsOf = (html: string) => [...html.matchAll(/<button type="button" class="as-suggestion"(?: disabled="")?>([^<]*)<\/button>/g)].map((match) => match[1]);

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Trợ lý AI page", () => {
  it("opens on a new conversation with the five starter questions, the list loading and the note under the box", () => {
    const html = renderToStaticMarkup(<StudentAssistant />);
    expect(html).toContain("Chào bạn, hôm nay bạn muốn hỏi gì?");
    for (const starter of STARTER_QUESTIONS) expect(html).toContain(`<span>${starter.text}</span>`);
    expect(html.match(/class="as-starter"/g)).toHaveLength(5);
    expect(html).toContain("Đang tải các cuộc trò chuyện…");
    expect(html).toContain("Trợ lý AI có thể nhầm. Hãy kiểm tra lại với cố vấn học tập trước khi đăng ký học phần.");
    // The second note went on 2026-12-01 (user), so the chat keeps more height.
    expect(html).not.toContain("Câu hỏi và câu trả lời được lưu trong tài khoản của bạn");
    expect(html).not.toContain(OFFLINE_NOTICE);
  });

  it("lists the conversations newest first with their time, a delete action each and Cuộc trò chuyện mới", () => {
    const html = view({ threads: newestFirst([...threads].reverse()), selectedId: "t1", messages: [question, answer] });
    const list = html.slice(html.indexOf('class="as-thread-list"'), html.indexOf("</ul>", html.indexOf('class="as-thread-list"')));
    expect(list.indexOf(threads[0].title)).toBeGreaterThan(-1);
    expect(list.indexOf(threads[0].title)).toBeLessThan(list.indexOf(threads[1].title));
    expect(list).toContain('<button type="button" class="as-thread-open" aria-current="true">');
    expect(list).toContain('<time class="as-thread-time" dateTime="2026-10-28T02:40:00.000Z">09:40</time>');
    expect(list).toContain(">Hôm qua</time>");
    expect(list.match(/aria-label="Xóa cuộc trò chuyện: /g)).toHaveLength(2);
    expect(html).toContain("Cuộc trò chuyện mới</button>");
    // Below 900px the same conversations are a selector above the chat.
    expect(html).toContain('<option value="t2">Học kỳ tới mình nên học những môn nào? · Hôm qua</option>');
  });

  it("shows a finished answer with its bullets, citations, source chips and feedback", () => {
    const html = conversation([question, answer]);
    expect(html).toContain('<li class="as-question"><span class="sr-only">Bạn hỏi: </span>Mình còn thiếu những kỹ năng nào cho vị trí nghề nghiệp mục tiêu?</li>');
    expect(html).toContain("<ul><li><strong>Kiểm thử phần mềm</strong> <sup class=\"as-cite\"><button");
    expect(html).toContain('aria-label="Xem nguồn 2: Khoảng trống kỹ năng">2</button>');
    expect(html).toContain('<a href="https://example.edu/cloud" target="_blank" rel="noopener noreferrer">https://example.edu/cloud');
    // A page of the portal opens in place (like the nav), a resource in a new tab, a source without a link is text.
    expect(html).toContain('<a class="as-source" href="#skill-gap"><span class="as-source-n">2</span><span class="as-source-title">Khoảng trống kỹ năng</span></a>');
    expect(html).toMatch(/<a class="as-source" href="https:\/\/example.edu\/cloud" target="_blank" rel="noopener noreferrer"><span class="as-source-n">3<\/span>/);
    expect(html).toContain('<span class="as-source" tabindex="-1"><span class="as-source-n">4</span><span class="as-source-title">Quy chế đào tạo</span></span>');
    expect(html).toContain('aria-pressed="true" aria-label="Câu trả lời hữu ích"');
    expect(html).toContain('aria-pressed="false" aria-label="Câu trả lời chưa hữu ích"');
    expect(html).not.toContain("dangerouslySetInnerHTML");
  });

  it("shows the typing indicator before any text, then the text as it grows, and blocks the next question meanwhile", () => {
    const waiting = conversation([question, message("a1", "assistant", "", { status: "queued", completedAt: null })]);
    expect(waiting).toContain("Trợ lý đang soạn câu trả lời…");
    expect(waiting).toContain('aria-busy="true"');
    expect(waiting).toContain("Bạn có thể gửi câu hỏi tiếp theo khi trợ lý trả lời xong.");
    expect(waiting).toMatch(/<button type="submit" class="sw-primary as-send" disabled="">/);
    const writing = conversation([question, message("a1", "assistant", "Bạn còn thiếu **Kiểm thử** [1]", { status: "processing", completedAt: null })]);
    expect(writing).toContain("Bạn còn thiếu <strong>Kiểm thử</strong> <sup class=\"as-cite\">[1]</sup>");
    expect(writing).toContain('class="as-dots"');
    expect(writing).not.toContain("Trợ lý đang soạn câu trả lời…");
    expect(writing).not.toContain("as-feedback");
  });

  it("offers Thử lại for a failed answer and a short note for a stopped one", () => {
    const failed = conversation([question, message("a1", "assistant", "", { status: "failed", errorCode: "ai_timeout", completedAt: null })]);
    expect(failed).toContain("Chưa trả lời được câu hỏi này.");
    expect(failed).toMatch(/<button type="button" class="sw-outline as-small"><svg[^>]*>.*<\/svg>Thử lại<\/button>/);
    expect(failed).not.toContain("as-feedback");
    expect(conversation([question, message("a1", "assistant", "", { status: "cancelled" })])).toContain("Câu trả lời này đã dừng trước khi hoàn tất.");
    expect(conversation([question, message("a1", "assistant", "", { status: "failed" })], { retrying: "a1" })).toContain("Đang gửi lại…");
  });

  it("says calmly that the AI is paused when the worker is offline, and that a waiting question is kept", () => {
    const html = conversation([question, message("a1", "assistant", "", { status: "queued", completedAt: null })], { workerOnline: false });
    expect(html).toContain(`<div class="as-offline" role="status">`);
    expect(html).toContain(OFFLINE_NOTICE);
    // The notice says why; the answer itself only that the question waits.
    expect(html).toContain("Câu hỏi đã được lưu và đang chờ trả lời.");
    expect(html).not.toContain("Trợ lý đang soạn câu trả lời…");
    expect(view({ workerOnline: false })).toContain(OFFLINE_NOTICE);
  });

  it("shows the errors of sending, of the list and of the conversation in Vietnamese", () => {
    expect(view({ sendError: assistantErrorMessage("too_frequent") })).toContain('<p class="as-send-error" role="alert">Bạn gửi hơi nhanh.');
    const failedList = view({ threads: null, listError: assistantErrorMessage("network") });
    expect(failedList).toContain("Chưa tải được các cuộc trò chuyện. Không kết nối được với máy chủ.");
    const failedThread = view({ selectedId: "t1", messages: null, loadError: assistantErrorMessage("database_required") });
    expect(failedThread).toContain("<strong>Chưa tải được cuộc trò chuyện</strong>");
    expect(view({ selectedId: "t1", messages: null })).toContain("Đang tải cuộc trò chuyện…");
  });

  it("asks in the page before deleting a conversation", () => {
    // Under the conversation in the list (under the selector below 900px), never window.confirm.
    const html = renderToStaticMarkup(<DeleteConfirm onConfirm={async () => null} onCancel={() => undefined} />);
    expect(html).toBe('<div class="as-confirm" role="group" aria-label="Xác nhận xóa cuộc trò chuyện"><p>Xóa cuộc trò chuyện này?</p>'
      + '<div class="as-confirm-actions"><button type="button" class="sw-primary as-small">Xóa</button><button type="button" class="sw-outline as-small">Hủy</button></div></div>');
  });

  it("offers the server's suggested questions above the box, without the question just asked", () => {
    const suggestions = ["Điểm trung bình tích lũy của mình là bao nhiêu?", "Mình còn nợ môn nào không?", question.content, "Học kỳ tới mình nên học những môn nào?"];
    const html = conversation([question, answer], { suggestions });
    expect(html).toContain('<div class="as-suggestions" role="group" aria-labelledby="as-suggestions-label"><span id="as-suggestions-label" class="as-suggestions-label">Gợi ý</span>');
    expect(chipsOf(html)).toEqual([suggestions[0], suggestions[1], suggestions[3]]);
    // In the question form, above the box.
    expect(html.indexOf('<form class="as-composer"')).toBeLessThan(html.indexOf('class="as-suggestions"'));
    expect(html.indexOf('class="as-suggestions"')).toBeLessThan(html.indexOf('<textarea id="as-question"'));
  });

  it("falls back to a few questions when the server sends none, without repeating a new conversation's starters", () => {
    expect(chipsOf(conversation([question, answer], { suggestions: [] }))).toEqual([...FALLBACK_SUGGESTIONS]);
    // The starters already ask about the graduation conditions.
    const fresh = view({ suggestions: [] });
    expect(chipsOf(fresh)).toEqual(["Làm sao để import bảng điểm PDF?", "Làm sao để chạy Đánh giá năng lực?", "Điểm trung bình tích lũy của mình là bao nhiêu?"]);
    expect(fresh.match(/class="as-starter"/g)).toHaveLength(5);
    // None while the list loads.
    expect(view()).not.toContain("as-suggestion");
  });

  it("puts the suggestions aside while a question is sent or answered, and holds them while a conversation loads", () => {
    const suggestions = ["Mình còn nợ môn nào không?"];
    const chip = 'class="as-suggestion">Mình còn nợ môn nào không?</button>';
    expect(conversation([question, message("a1", "assistant", "", { status: "queued", completedAt: null })], { suggestions })).not.toContain("as-suggestion");
    expect(conversation([question, message("a1", "assistant", "Bạn còn", { status: "processing", completedAt: null })], { suggestions })).not.toContain("as-suggestion");
    expect(view({ suggestions, sending: true })).not.toContain("as-suggestion");
    expect(conversation([question, answer], { suggestions, sending: true })).not.toContain("as-suggestion");
    // Back once the answer is finished, failed or stopped.
    expect(conversation([question, answer], { suggestions })).toContain(chip);
    expect(conversation([question, message("a1", "assistant", "", { status: "failed" })], { suggestions })).toContain(chip);
    // Whether a conversation that still loads waits for an answer is not known yet.
    expect(view({ suggestions, selectedId: "t1", messages: null })).toContain('class="as-suggestion" disabled="">Mình còn nợ môn nào không?</button>');
  });

  it("announces a finished answer once, not every piece of it", () => {
    expect(view()).toContain('<p class="sr-only" role="status" aria-live="polite" aria-atomic="true"></p>');
    expect(view({ announcement: { text: "Trợ lý đã trả lời xong câu hỏi của bạn.", n: 1 } }))
      .toContain('<p class="sr-only" role="status" aria-live="polite" aria-atomic="true"><span>Trợ lý đã trả lời xong câu hỏi của bạn.</span></p>');
    // The answer being written is not a live region.
    expect(conversation([question, message("a1", "assistant", "Bạn", { status: "processing" })])).not.toMatch(/aria-live="polite"[^>]*>[^<]*<span>Bạn/);
  });
});

describe("Tìm cuộc trò chuyện", () => {
  const search = (query: string, server?: Parameters<typeof searchResults>[2]): ThreadSearch => {
    const words = query.length >= 2 ? query.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").split(/\s+/).filter(Boolean) : [];
    return { query, onQuery: () => undefined, words, ...searchResults(threads, words, server) };
  };

  it("filters the titles at once, then shows the server's matches in titles and messages with the words marked", () => {
    expect(search("ky nang").results?.map((result) => result.thread.id)).toEqual(["t1"]);
    expect(search("ky nang").scope).toBe("titles");
    const found = search("co so du lieu", [{ thread: threads[1], snippet: "Học kỳ tới bạn nên học: Cơ sở dữ liệu nâng cao" }]);
    expect(found.scope).toBe("all");
    const html = view({ search: found });
    const box = html.slice(html.indexOf('as-threads"'), html.indexOf("</section>"));
    expect(box).toContain('<input id="as-search-wide" type="search" maxLength="100" placeholder="Tìm cuộc trò chuyện…"');
    expect(box).toContain('aria-label="Xóa nội dung tìm kiếm"');
    expect(box).toContain('<span class="as-thread-snippet">Học kỳ tới bạn nên học: <mark class="as-hit">Cơ sở dữ liệu</mark> nâng cao</span>');
    expect(box).toContain("Tìm thấy 1 cuộc trò chuyện.");
    // The list gives way to the results: the other conversation and its delete button are not shown.
    expect(box).not.toContain(threads[0].title);
    expect(box).not.toContain('aria-label="Xóa cuộc trò chuyện: ');
  });

  it("says when nothing matches, when only the titles could be searched, and keeps the list for a search too short", () => {
    const none = view({ search: search("đồ án", []) });
    expect(none).toContain("Không có cuộc trò chuyện nào chứa “đồ án”.");
    const failed = view({ search: search("ky nang", null) });
    expect(failed).toContain("Chưa tìm được trong nội dung các cuộc trò chuyện; kết quả chỉ theo tên.");
    expect(failed).toContain('<mark class="as-hit">kỹ năng</mark>');
    const short = view({ search: search("k") });
    expect(short).toContain('class="as-thread-list"');
    expect(short.match(/aria-label="Xóa cuộc trò chuyện: /g)).toHaveLength(2);
    // A conversation deleted since the server answered is left out; the list's order is kept.
    const kept = searchResults(threads, ["mon"], [{ thread: threads[1], snippet: null }, { thread: { ...threads[0], id: "gone" }, snippet: "x" }]);
    expect(kept.results?.map((result) => result.thread.id)).toEqual(["t2"]);
    // No box without conversations, and none on narrow screens until the search button is pressed.
    expect(view({ threads: [], search: search("") })).not.toContain('type="search"');
    const narrow = view({ search: search("") });
    expect(narrow).toContain('class="sw-outline as-picker-search" aria-label="Tìm cuộc trò chuyện" title="Tìm cuộc trò chuyện" aria-expanded="false"');
    expect(narrow).not.toContain("as-search-narrow");
  });

  it("asks the server with the folded words, encoded", async () => {
    const fetchMock = stubFetch(() => ({ status: 200, body: { results: [] } }));
    await assistantApi.search("co so du lieu");
    expect(fetchMock).toHaveBeenCalledWith("/api/student/assistant/search?q=co%20so%20du%20lieu", expect.objectContaining({ credentials: "include" }));
    stubFetch(() => ({ status: 200, body: { threads: [] } }));
    await expect(assistantApi.search("sql")).rejects.toMatchObject({ code: "unknown" });
  });
});

describe("the welcome in the chat", () => {
  // The chat measures 360px; the welcome needs 400 with the AI icon, 352 without it and 300 without the lead sentence too.
  const fits = (heights: Record<string, number>, clientHeight = 360) => {
    const welcome = { dataset: {} as DOMStringMap } as HTMLElement;
    const scroll = { clientHeight, get scrollHeight() { return heights[welcome.dataset.fit ?? "full"]; } } as unknown as HTMLElement;
    return fitWelcome(welcome, scroll);
  };
  const needs = { full: 400, "no-icon": 352, bare: 300 };
  it("keeps the AI icon whenever the chat holds it, and drops it, then the lead sentence, only to avoid a scrollbar", () => {
    expect(fits(needs, 420)).toBe("full");
    expect(fits(needs, 400)).toBe("full");
    expect(fits(needs, 360)).toBe("no-icon");
    expect(fits(needs, 320)).toBe("bare");
    // Too short even for the questions alone: the chat scrolls, with the questions first.
    expect(fits(needs, 200)).toBe("bare");
  });
});

describe("words", () => {
  it("tags a conversation a staff account started: the advisor's own words, Cán bộ Khoa for anyone else (2026-11-03)", () => {
    expect(threadAuthorTag({ createdByRole: "advisor" })).toBe("Cố vấn học tập tạo");
    expect(threadAuthorTag({ createdByRole: "admin" })).toBe("Cán bộ Khoa tạo");
    expect(threadAuthorTag({ createdByRole: "faculty_board" })).toBe("Cán bộ Khoa tạo");
    expect(threadAuthorTag({ createdByRole: null })).toBe("Cán bộ Khoa tạo");
    expect(threadAuthorTag({})).toBe("Cán bộ Khoa tạo");
  });

  it("names every error of the contract in plain Vietnamese", () => {
    for (const code of ["empty_message", "message_too_long", "answer_pending", "too_frequent", "queue_full", "network", "thread_not_found", "message_not_found", "database_required"]) {
      expect(assistantErrorMessage(code)).not.toBe(assistantErrorMessage("unknown"));
    }
    expect(assistantErrorMessage("message_too_long")).toBe("Câu hỏi dài hơn 1.000 ký tự. Bạn hãy rút gọn rồi gửi lại.");
    expect(assistantErrorMessage("something_new")).toBe("Chưa xử lý được yêu cầu. Vui lòng thử lại.");
  });

  it("reads the server's suggestions as text, each once, short enough to send, at most six", () => {
    expect(readSuggestions(undefined)).toEqual([]);
    expect(readSuggestions("Mình còn nợ môn nào không?")).toEqual([]);
    expect(readSuggestions([" Mình còn nợ môn nào không? ", 42, null, "", "   ", "mình còn  nợ môn nào không?", "Vì sao ".repeat(200),
      "Câu 1?", "Câu 2?", "Câu 3?", "Câu 4?", "Câu 5?", "Câu 6?"])).toEqual(["Mình còn nợ môn nào không?", "Câu 1?", "Câu 2?", "Câu 3?", "Câu 4?", "Câu 5?"]);
  });

  it("offers the fallback when the server sends none and skips a question however it is typed", () => {
    expect(offeredQuestions([], [])).toEqual([...FALLBACK_SUGGESTIONS]);
    // Spacing, case and the decomposed form some Vietnamese keyboards type.
    expect(offeredQuestions(["Mình còn nợ môn nào không?", "Học kỳ tới mình nên học những môn nào?"], [" mình còn nợ  môn nào KHÔNG? ".normalize("NFD")]))
      .toEqual(["Học kỳ tới mình nên học những môn nào?"]);
  });

  it("dates a conversation by the day in Vietnam", () => {
    expect(threadTimeLabel("2026-10-28T02:40:00.000Z", now)).toBe("09:40");
    expect(threadTimeLabel("2026-10-27T18:30:00.000Z", now)).toBe("01:30");
    expect(threadTimeLabel("2026-10-27T03:00:00.000Z", now)).toBe("Hôm qua");
    expect(threadTimeLabel("2026-10-20T03:00:00.000Z", now)).toBe("20/10");
    expect(threadTimeLabel("2025-12-30T03:00:00.000Z", now)).toBe("30/12/2025");
    expect(threadTimeLabel("không phải ngày", now)).toBe("");
  });
});

/** A fetch that answers with JSON bodies (a plain object stands in for Response). */
function stubFetch(answer: (url: string, init?: RequestInit) => { status: number; body?: unknown } | Error) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const result = answer(url, init);
    if (result instanceof Error) throw result;
    return { ok: result.status >= 200 && result.status < 300, status: result.status, json: async () => result.body };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("requests", () => {
  it("sends the question as JSON with the session cookie", async () => {
    const fetchMock = stubFetch(() => ({ status: 201, body: { thread: threads[0], messages: [question] } }));
    await assistantApi.start("Học kỳ tới mình nên học gì?");
    expect(fetchMock).toHaveBeenCalledWith("/api/student/assistant/threads", expect.objectContaining({
      method: "POST", credentials: "include", body: JSON.stringify({ content: "Học kỳ tới mình nên học gì?" }), headers: { "Content-Type": "application/json" },
    }));
  });

  it("turns the server's error codes and a lost connection into messages", async () => {
    stubFetch(() => ({ status: 409, body: { error: "answer_pending" } }));
    await expect(assistantApi.ask("t1", "Câu hỏi")).rejects.toMatchObject({ code: "answer_pending", message: assistantErrorMessage("answer_pending") });
    stubFetch(() => new TypeError("Failed to fetch"));
    await expect(assistantApi.threads()).rejects.toMatchObject({ code: "network", message: assistantErrorMessage("network") });
    stubFetch(() => ({ status: 200, body: "<html>" }));
    await expect(assistantApi.threads()).rejects.toMatchObject({ code: "unknown" });
  });

  it("tells the workspace when the session has expired", async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    stubFetch(() => ({ status: 401, body: { error: "authentication_required" } }));
    await expect(assistantApi.threads()).rejects.toMatchObject({ code: "authentication_required" });
    expect(dispatchEvent.mock.calls[0][0].type).toBe("edupath-session-expired");
  });

  it("accepts 204 for a deleted conversation and posts feedback and retry to the message", async () => {
    const fetchMock = stubFetch((url) => (url.endsWith("/threads/t1") ? { status: 204 } : { status: 200, body: { message: answer } }));
    await expect(assistantApi.remove("t1")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "DELETE" });
    await assistantApi.feedback("a1", null);
    expect(fetchMock.mock.calls[1]).toEqual(["/api/student/assistant/messages/a1/feedback", expect.objectContaining({ method: "POST", body: '{"value":null}' })]);
    await assistantApi.retry("a1");
    expect(fetchMock.mock.calls[2][0]).toBe("/api/student/assistant/messages/a1/retry");
  });
});

describe("waiting for an answer", () => {
  const watch = (signal: AbortSignal, updates: string[], onGone = () => undefined) =>
    watchAnswer("a1", { signal, onUpdate: (next) => updates.push(`${next.status}:${next.content}`), onGone, interval: () => ANSWER_POLL_MS });

  it("reads the answer about every second while it waits or is written, and stops once it is final", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const steps: AssistantMessage[] = [
      message("a1", "assistant", "", { status: "queued" }),
      message("a1", "assistant", "Bạn", { status: "processing" }),
      message("a1", "assistant", "Bạn còn thiếu", { status: "processing" }),
      message("a1", "assistant", "Bạn còn thiếu hai kỹ năng.", { status: "completed" }),
    ];
    let read = 0;
    const fetchMock = stubFetch(() => ({ status: 200, body: { message: steps[Math.min(read++, steps.length - 1)] } }));
    const updates: string[] = [];
    watch(new AbortController().signal, updates);
    await vi.advanceTimersByTimeAsync(ANSWER_POLL_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/student/assistant/messages/a1", expect.objectContaining({ credentials: "include", cache: "no-store" }));
    await vi.advanceTimersByTimeAsync(10 * ANSWER_POLL_MS);
    expect(updates).toEqual(["queued:", "processing:Bạn", "processing:Bạn còn thiếu", "completed:Bạn còn thiếu hai kỹ năng."]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("stops when the conversation changes or the page is left, keeps trying after a lost connection, and reports a deleted answer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let fail = true;
    const fetchMock = stubFetch(() => (fail ? new TypeError("Failed to fetch") : { status: 200, body: { message: message("a1", "assistant", "", { status: "processing" }) } }));
    const controller = new AbortController();
    const updates: string[] = [];
    watch(controller.signal, updates);
    await vi.advanceTimersByTimeAsync(ANSWER_POLL_MS);
    fail = false;
    await vi.advanceTimersByTimeAsync(ANSWER_POLL_MS);
    expect(updates).toEqual(["processing:"]);
    controller.abort();
    await vi.advanceTimersByTimeAsync(5 * ANSWER_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    stubFetch(() => ({ status: 404, body: { error: "message_not_found" } }));
    const gone = vi.fn();
    watch(new AbortController().signal, [], gone);
    await vi.advanceTimersByTimeAsync(3 * ANSWER_POLL_MS);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});

// The requests of Trợ lý AI (/api/student/assistant): error messages, the API and reading an answer until it is final.
import {
  ASSISTANT_API, ASSISTANT_MAX_QUESTION, type AssistantMessage, type AssistantMessageStatus, type AssistantSearchResponse, type AssistantThreadResponse,
  type AssistantThreadsResponse,
} from "./assistant-types";
import { announceSessionExpired } from "../../core/auth-api";

/* ------------------------------------------------------------------ requests */

const ERROR_MESSAGES: Record<string, string> = {
  empty_message: "Bạn hãy nhập câu hỏi trước khi gửi.",
  message_too_long: `Câu hỏi dài hơn ${ASSISTANT_MAX_QUESTION.toLocaleString("vi-VN")} ký tự. Bạn hãy rút gọn rồi gửi lại.`,
  answer_pending: "Trợ lý đang trả lời câu hỏi trước. Bạn đợi trả lời xong rồi gửi câu tiếp theo nhé.",
  too_frequent: "Bạn gửi hơi nhanh. Vui lòng đợi vài giây rồi gửi lại.",
  queue_full: "Trợ lý đang nhận nhiều câu hỏi cùng lúc. Vui lòng thử lại sau ít phút.",
  network: "Không kết nối được với máy chủ. Bạn hãy kiểm tra kết nối mạng rồi thử lại.",
  thread_not_found: "Cuộc trò chuyện này không còn nữa, có thể đã được xóa ở một cửa sổ khác.",
  message_not_found: "Không tìm thấy câu trả lời này, có thể cuộc trò chuyện đã được xóa.",
  not_failed: "Câu hỏi này đã được gửi lại cho trợ lý.",
  database_required: "Chưa kết nối được nơi lưu cuộc trò chuyện. Vui lòng thử lại sau.",
  authentication_required: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  account_unavailable: "Tài khoản hiện không dùng được chức năng này.",
  invalid_origin: "Phiên thao tác không hợp lệ. Vui lòng tải lại trang.",
};
export const assistantErrorMessage = (code: string | undefined) => ERROR_MESSAGES[code ?? ""] ?? "Chưa xử lý được yêu cầu. Vui lòng thử lại.";

/** A request that failed: the server's error code ("network" when the server could not be reached). */
export class AssistantRequestError extends Error {
  constructor(readonly code: string, readonly status: number) { super(assistantErrorMessage(code)); }
}
export const errorText = (error: unknown) => (error instanceof AssistantRequestError ? error.message : assistantErrorMessage(undefined));
export const codeOf = (error: unknown) => (error instanceof AssistantRequestError ? error.code : "");

/** `valid` checks the body of a successful answer; without it any body (or none) is accepted. */
async function call<T>(path: string, init: RequestInit = {}, valid?: (body: T) => boolean): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${ASSISTANT_API}${path}`, { credentials: "include", cache: "no-store", ...init,
      headers: init.body ? { "Content-Type": "application/json" } : undefined });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new AssistantRequestError("network", 0);
  }
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) {
    if (response.status === 401) announceSessionExpired();
    throw new AssistantRequestError(body?.error ?? (response.status === 401 ? "authentication_required" : "unknown"), response.status);
  }
  // A body of another shape is not this API's answer (e.g. an older server): say so instead of breaking the page.
  if (valid && !(body && valid(body))) throw new AssistantRequestError("unknown", response.status);
  return body as T;
}

export const json = (value: unknown) => JSON.stringify(value);
const path = (id: string) => encodeURIComponent(id);
const hasThread = (body: AssistantThreadResponse) => Boolean(body.thread?.id) && Array.isArray(body.messages);
const hasMessage = (body: { message: AssistantMessage }) => Boolean(body.message?.id);

/** The API of /api/student/assistant (assistant-types.ts). */
export const assistantApi = {
  threads: (signal?: AbortSignal) => call<AssistantThreadsResponse>("/threads", { signal }, (body) => Array.isArray(body.threads)),
  thread: (id: string, signal?: AbortSignal) => call<AssistantThreadResponse>(`/threads/${path(id)}`, { signal }, hasThread),
  start: (content: string) => call<AssistantThreadResponse>("/threads", { method: "POST", body: json({ content }) }, hasThread),
  ask: (threadId: string, content: string) => call<{ messages: AssistantMessage[] }>(`/threads/${path(threadId)}/messages`,
    { method: "POST", body: json({ content }) }, (body) => Array.isArray(body.messages)),
  remove: (threadId: string) => call<void>(`/threads/${path(threadId)}`, { method: "DELETE" }),
  message: (id: string, signal?: AbortSignal) => call<{ message: AssistantMessage }>(`/messages/${path(id)}`, { signal }, hasMessage),
  feedback: (id: string, value: 1 | -1 | null) => call<{ message: AssistantMessage }>(`/messages/${path(id)}/feedback`,
    { method: "POST", body: json({ value }) }, hasMessage),
  retry: (id: string) => call<{ message: AssistantMessage }>(`/messages/${path(id)}/retry`, { method: "POST", body: json({}) }, hasMessage),
  search: (words: string, signal?: AbortSignal) => call<AssistantSearchResponse>(`/search?q=${encodeURIComponent(words)}`, { signal },
    (body) => Array.isArray(body.results)),
};

export const isAnswerPending = (status: AssistantMessageStatus) => status === "queued" || status === "processing";

/**
 * Reads answer `id` again and again until its status is final or `signal` aborts, waiting `interval(last read)` ms before
 * each read. A failed read keeps the last state and tries again; an answer that no longer exists calls onGone.
 */
export function watchAnswer(id: string, { signal, onUpdate, onGone, interval }: {
  signal: AbortSignal;
  onUpdate: (message: AssistantMessage) => void;
  onGone: () => void;
  interval: (last: AssistantMessage | null) => number;
}): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: AssistantMessage | null = null;
  const read = async () => {
    try {
      const { message } = await assistantApi.message(id, signal);
      if (signal.aborted) return;
      last = message;
      onUpdate(message);
      if (!isAnswerPending(message.status)) return;
    } catch (error) {
      if (signal.aborted) return;
      const code = codeOf(error);
      if (code === "message_not_found" || code === "thread_not_found") { onGone(); return; }
      // The workspace asks the student to sign in again.
      if (code === "authentication_required") return;
    }
    timer = setTimeout(() => void read(), interval(last));
  };
  timer = setTimeout(() => void read(), interval(last));
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
}

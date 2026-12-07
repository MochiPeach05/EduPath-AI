// The AI advice of the #graduation page: the API's answers read defensively, what the panel shows and its messages.
import { formatVnDateTime } from "../../shared/display-format";
import { plainText } from "../../shared/values";
import type { AdviceOutput, AdviceStatus, GraduationAdviceResponse, GraduationAdviceStatusResponse, StoredAdvice } from "./student-graduation-types";

/* --------------------------------------------------------------------- AI */

const ADVICE_STATUSES: readonly AdviceStatus[] = ["queued", "processing", "completed", "failed", "cancelled", "deferred"];
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const stringOrNull = (value: unknown) => typeof value === "string" && value ? value : null;
const adviceStatus = (value: unknown): AdviceStatus | null => ADVICE_STATUSES.find((status) => status === value) ?? null;

/** The model's output, keeping only items with text; null when nothing readable is left. */
export function normalizeAdviceOutput(value: unknown): AdviceOutput | null {
  if (!value || typeof value !== "object") return null;
  const output = record(value);
  const advice = (Array.isArray(output.advice) ? output.advice : [])
    .map((item) => { const entry = record(item); return { focus: plainText(entry.focus), label: plainText(entry.label), text: plainText(entry.text) }; })
    .filter((item) => item.text);
  const nextSteps = (Array.isArray(output.nextSteps) ? output.nextSteps : []).map(plainText).filter(Boolean);
  const summary = plainText(output.summary);
  return summary || advice.length || nextSteps.length ? { summary, advice, nextSteps } : null;
}

export function normalizeStoredAdvice(value: unknown): StoredAdvice | null {
  const item = record(value);
  const status = adviceStatus(item.status);
  if (!status) return null;
  return {
    id: stringOrNull(item.id),
    status,
    errorCode: stringOrNull(item.errorCode),
    createdAt: stringOrNull(item.createdAt),
    completedAt: stringOrNull(item.completedAt),
    model: stringOrNull(item.model),
    standardVersion: typeof item.standardVersion === "number" ? item.standardVersion : 0,
    output: normalizeAdviceOutput(item.output),
  };
}

const worker = (value: unknown) => { const item = record(value); return { online: item.online === true, supportsAdvice: item.supportsAdvice === true }; };

/** GET /advice, read defensively: a malformed field reads as "nothing" instead of breaking the page. */
export function normalizeAdviceResponse(value: unknown): GraduationAdviceResponse {
  const data = record(value);
  return {
    advice: normalizeStoredAdvice(data.advice),
    stale: data.stale === true,
    needsAdvice: data.needsAdvice === true,
    aiEnabled: data.aiEnabled === true,
    worker: worker(data.worker),
    fingerprint: stringOrNull(data.fingerprint),
  };
}

export function normalizeAdviceStatus(value: unknown): GraduationAdviceStatusResponse {
  const data = record(value);
  return { id: stringOrNull(data.id), status: adviceStatus(data.status), errorCode: stringOrNull(data.errorCode), worker: worker(data.worker) };
}

/**
 * POST /ensure and /retry: the stored advice (since 2026-11-10 also one stored deferred while the queue is full, which the
 * server queues by itself), or `deferred` without an advice from an older API that stored nothing.
 */
export function normalizeAdviceWrite(value: unknown): { advice: StoredAdvice | null; deferred: boolean } {
  const data = record(value);
  const advice = normalizeStoredAdvice(data.advice);
  const deferred = advice?.status === "deferred" || data.status === "deferred";
  return { advice: deferred && !advice?.id ? null : advice, deferred };
}

/** Only these statuses change on their own, so only they are polled (a stored deferred advice is queued by the server). */
export const shouldPollAdvice = (status: AdviceStatus | null | undefined) => status === "queued" || status === "processing" || status === "deferred";

const hasOutput = (advice: StoredAdvice | null | undefined): advice is StoredAdvice & { output: AdviceOutput } =>
  advice?.status === "completed" && advice.output !== null;

/** The page's own POST /ensure for one fingerprint. */
export type EnsureState = { fingerprint: string; state: "sending" | "sent" | "deferred" | "error" } | null;

/** An older completed advice shown dimmed while the advice for the current facts is prepared. */
type Previous = { previous: (StoredAdvice & { output: AdviceOutput }) | null };
export type AdviceView =
  | { kind: "hidden" | "disabled" | "loading" | "unavailable" }
  | ({ kind: "preparing" | "deferred" | "request_failed" | "cancelled" } & Previous)
  | ({ kind: "queued"; worker: "ready" | "outdated" | "offline" } & Previous)
  | ({ kind: "processing"; since: string | null } & Previous)
  | ({ kind: "failed"; errorCode: string | null; since: string | null } & Previous)
  | { kind: "completed"; advice: StoredAdvice & { output: AdviceOutput }; stale: boolean };
export type AdviceKind = AdviceView["kind"];

/**
 * What the AI panel shows. Advice is generated automatically: while the current facts have no
 * advice the page asks for it once (POST /ensure) and shows "preparing"; an older completed advice
 * stays visible, dimmed, until the new one is ready. `remembered` = the last completed advice
 * shown in this page session.
 */
export function adviceView(input: {
  response: GraduationAdviceResponse | null;
  loading: boolean;
  failed: boolean;
  ensure: EnsureState;
  remembered: StoredAdvice | null;
}): AdviceView {
  const { response } = input;
  if (!response) return { kind: input.loading ? "loading" : input.failed ? "unavailable" : "hidden" };
  if (!response.aiEnabled) return { kind: "disabled" };
  const row = response.advice;
  if (!response.fingerprint && !row) return { kind: "hidden" };
  const previous = response.stale && hasOutput(row) ? row
    : hasOutput(input.remembered) && input.remembered.id !== row?.id ? input.remembered : null;
  const ensure = input.ensure?.fingerprint === response.fingerprint ? input.ensure.state : null;
  // A full queue first: a stored deferred advice is queued by the server by itself and polled (2026-11-10); an older API
  // stored nothing, so the page asks again when it opens.
  if (row?.status === "deferred" || (response.needsAdvice && ensure === "deferred")) return { kind: "deferred", previous };
  if (response.needsAdvice) return { kind: ensure === "error" ? "request_failed" : "preparing", previous };
  if (!row) return { kind: "hidden" };
  switch (row.status) {
    case "completed": return hasOutput(row) ? { kind: "completed", advice: row, stale: response.stale } : { kind: "failed", errorCode: row.errorCode ?? "invalid_ai_output", since: row.createdAt, previous };
    case "queued": return { kind: "queued", worker: !response.worker.online ? "offline" : response.worker.supportsAdvice ? "ready" : "outdated", previous };
    case "processing": return { kind: "processing", since: row.createdAt, previous };
    case "failed": return { kind: "failed", errorCode: row.errorCode, since: row.createdAt, previous };
    default: return { kind: "cancelled", previous };
  }
}

const AI_ERRORS: Record<string, string> = {
  ai_timeout: "Máy AI xử lý quá thời gian cho phép.",
  ai_output_truncated: "Lời khuyên bị cắt giữa chừng nên chưa dùng được.",
  invalid_ai_output: "Lời khuyên chưa khớp với số liệu đã tính nên hệ thống không hiển thị.",
  ollama_unavailable: "Máy AI tạm thời không phản hồi.",
  worker_timeout: "Máy AI chưa xử lý xong trong thời gian cho phép.",
  ai_failed: "Máy AI gặp lỗi khi viết lời khuyên.",
};
/** Why an advice failed, in the student's words. */
export const adviceErrorMessage = (code: string | null | undefined): string => AI_ERRORS[code ?? ""] ?? "Máy AI chưa viết được lời khuyên.";

const REQUEST_ERRORS: Record<string, string> = {
  ai_disabled: "Lời khuyên từ EduPath AI hiện chưa được bật.",
  invalid_input: "Yêu cầu chưa hợp lệ. Vui lòng tải lại trang rồi thử lại.",
  advice_not_retryable: "Lời khuyên đang được tạo hoặc đã có. Hãy đợi kết quả hiện tại.",
  advice_too_frequent: "Bạn vừa thử lại. Hãy đợi khoảng 30 giây rồi thử lại.",
  queue_full: "Hàng đợi AI đang đầy. Vui lòng thử lại sau ít phút.",
  invalid_origin: "Phiên thao tác không hợp lệ. Vui lòng tải lại trang.",
  authentication_required: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  account_unavailable: "Tài khoản của bạn hiện không dùng được tính năng này. Vui lòng liên hệ Khoa nếu cần hỗ trợ.",
  database_required: "Chưa kết nối được cơ sở dữ liệu. Vui lòng thử lại sau.",
};
/** The message for a failed POST /ensure or /retry. */
export const requestErrorMessage = (code: string | null | undefined): string => REQUEST_ERRORS[code ?? ""] ?? "Thao tác chưa thành công. Vui lòng thử lại.";

/** Title and explanation of every waiting or error state of the AI panel (completed has none). */
export function adviceStateCopy(view: AdviceView): { title: string; text: string } | null {
  switch (view.kind) {
    case "loading": return { title: "Đang tải lời khuyên…", text: "" };
    case "unavailable": return { title: "Chưa tải được lời khuyên từ EduPath AI", text: "Trang sẽ tự thử lại. Các đề xuất ở trên vẫn đầy đủ." };
    case "preparing": return { title: "Đang chuẩn bị lời khuyên…", text: "EduPath AI sẽ viết lời khuyên từ kết quả ở trên. Các đề xuất ở trên đã đủ để bạn bắt đầu." };
    case "queued":
      return view.worker === "ready" ? { title: "Đang chuẩn bị lời khuyên…", text: "Yêu cầu đang chờ đến lượt; lời khuyên thường có sau khoảng 10–30 giây." }
        : view.worker === "outdated" ? { title: "Máy AI đang chạy phiên bản cũ…", text: "Lời khuyên sẽ được viết khi máy AI được cập nhật. Các đề xuất ở trên vẫn đầy đủ." }
          : { title: "Lời khuyên sẽ có khi máy AI hoạt động trở lại", text: "Yêu cầu đã được giữ trong hàng đợi; bạn không cần làm gì thêm." };
    case "processing": return { title: "EduPath AI đang viết lời khuyên…", text: "Thường mất khoảng 10–30 giây." };
    case "deferred": return { title: "Hàng đợi AI đang đầy", text: "Hệ thống sẽ tự xếp hàng viết lời khuyên khi hàng đợi có chỗ, bạn không cần làm gì thêm. Các đề xuất ở trên đã đủ để bạn bắt đầu." };
    case "request_failed": return { title: "Chưa gửi được yêu cầu tạo lời khuyên", text: "Hãy tải lại trang sau ít phút. Các đề xuất ở trên không bị ảnh hưởng." };
    // With an older advice below, dimmed: when the new one failed, why, and what to do (QA 2026-11-10).
    case "failed": return view.previous
      ? { title: "Chưa tạo được lời khuyên mới", text: `Lần tạo lời khuyên mới lúc ${formatVnDateTime(view.since)} không thành công. ${adviceErrorMessage(view.errorCode)} Lời khuyên bên dưới là bản trước. Bấm “Thử lại” để thử lần nữa.` }
      : { title: "Chưa tạo được lời khuyên", text: `${adviceErrorMessage(view.errorCode)} Các đề xuất ở trên không bị ảnh hưởng.` };
    case "cancelled": return { title: "Yêu cầu tạo lời khuyên đã dừng", text: "Lời khuyên mới sẽ được tạo tự động khi bạn mở lại trang." };
    default: return null;
  }
}

/** Over an older advice kept, dimmed, under the state box; once the new one failed or stopped, no new one is coming by itself. */
export const previousAdviceNote = (kind: AdviceKind) => kind === "failed" || kind === "cancelled" || kind === "request_failed"
  ? "Lời khuyên trước, viết cho dữ liệu cũ — có thể không còn đúng."
  : "Lời khuyên trước, viết cho dữ liệu cũ — có thể không còn đúng. Lời khuyên mới sẽ thay thế khi sẵn sàng.";

/** What the live region says when the AI state changes on screen (nothing for the first load). */
export function adviceAnnouncement(kind: AdviceKind): string {
  switch (kind) {
    case "completed": return "Đã có lời khuyên từ EduPath AI.";
    case "failed": return "Chưa tạo được lời khuyên từ EduPath AI.";
    case "processing": return "EduPath AI đang viết lời khuyên.";
    case "queued":
    case "preparing": return "Đang chuẩn bị lời khuyên từ EduPath AI.";
    case "deferred": return "Hàng đợi AI đang đầy; lời khuyên sẽ tự được tạo khi hàng đợi có chỗ.";
    case "request_failed": return "Chưa gửi được yêu cầu tạo lời khuyên.";
    default: return "";
  }
}

/**
 * The condition an advice item is about, as the student reads it: the server's label; internal keys
 * (G1, GENERAL, CREDITS, GPA) never show, they fall back to the server's own names.
 */
export function adviceFocusLabel(item: { focus: string; label: string }): string {
  const label = item.label.trim();
  if (label && !/^(G\d+|GENERAL|CREDITS|GPA)$/i.test(label)) return label;
  const focus = (item.focus || label).trim().toUpperCase();
  return focus === "CREDITS" ? "Tổng số tín chỉ tích lũy" : focus === "GPA" ? "Điểm trung bình tích lũy"
    : /^G\d+$/.test(focus) ? "Điều kiện xét tốt nghiệp" : "Lời khuyên chung";
}

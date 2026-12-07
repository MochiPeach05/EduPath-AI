// What the admin's AI proposals share ("Tạo liên kết kỹ năng (AI)" of a vị trí nghề nghiệp and of a course of Cấu hình
// môn học): the states of a job, how often it is read again, the line about the AI worker and why a job failed.
// No DOM here — unit tested.

export type AiJobStatus = "queued" | "processing" | "completed" | "failed" | "cancelled";
/** GET …/status: whether the server has AI switched on, and what the AI worker last reported. */
export type AiWorkerStatus = { enabled: boolean; worker: { online: boolean; supportsSuggestions: boolean; seenAt: string | null } };

/** How often a proposal that is queued or being processed is read again. */
export const POLL_SUGGESTION_MS = 3_000;
/** How often the state of the AI worker is read again. */
export const POLL_STATUS_MS = 15_000;

/** Only these statuses change on their own, so only they are polled. */
export const isPending = (status: AiJobStatus | null | undefined) => status === "queued" || status === "processing";

const FAILURE_MESSAGES: Record<string, string> = {
  ai_timeout: "Máy AI xử lý quá thời gian cho phép.",
  ai_output_truncated: "Kết quả của AI bị cắt giữa chừng nên chưa dùng được.",
  invalid_ai_output: "Kết quả của AI không đúng định dạng hoặc không có kỹ năng hợp lệ nên hệ thống không hiển thị.",
  ollama_unavailable: "Máy AI tạm thời không phản hồi.",
  ai_failed: "Máy AI gặp lỗi khi tạo đề xuất.",
  worker_timeout: "Máy AI chưa xử lý xong trong thời gian cho phép. Có thể máy AI đã tắt giữa chừng.",
};
/** Why a proposal failed, in the admin's words. */
export function failureMessage(code: string | null | undefined): string {
  return FAILURE_MESSAGES[code ?? ""] ?? "Chưa tạo được đề xuất.";
}

type WorkerTone = "ok" | "warn" | "off";
/** The worker line under the intro and the waiting state, and whether creating is allowed. */
export function workerLine(status: AiWorkerStatus | null | undefined): { text: string; tone: WorkerTone; canCreate: boolean } {
  if (!status) return { text: "Đang kiểm tra máy AI…", tone: "off", canCreate: false };
  if (!status.enabled) return { text: "Máy chủ chưa bật tính năng AI.", tone: "off", canCreate: false };
  if (status.worker.online && status.worker.supportsSuggestions) return { text: "Máy AI đang hoạt động", tone: "ok", canCreate: true };
  if (status.worker.online) return { text: "Máy AI đang chạy phiên bản cũ. Khởi động lại máy AI để dùng tính năng này.", tone: "warn", canCreate: true };
  return { text: "Máy AI đang tắt. Đề xuất sẽ được xử lý khi máy AI bật lại.", tone: "warn", canCreate: true };
}

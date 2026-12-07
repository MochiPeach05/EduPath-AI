import { describe, expect, it } from "vitest";
import { failureMessage, isPending, workerLine } from "./ai-jobs";

describe("admin AI jobs", () => {
  it("describes the worker and only blocks creating when AI is off", () => {
    expect(workerLine({ enabled: false, worker: { online: true, supportsSuggestions: true, seenAt: null } })).toMatchObject({ text: "Máy chủ chưa bật tính năng AI.", canCreate: false });
    expect(workerLine({ enabled: true, worker: { online: true, supportsSuggestions: true, seenAt: null } })).toMatchObject({ text: "Máy AI đang hoạt động", tone: "ok", canCreate: true });
    expect(workerLine({ enabled: true, worker: { online: true, supportsSuggestions: false, seenAt: null } }).text).toContain("phiên bản cũ");
    expect(workerLine({ enabled: true, worker: { online: false, supportsSuggestions: false, seenAt: null } })).toMatchObject({ text: "Máy AI đang tắt. Đề xuất sẽ được xử lý khi máy AI bật lại.", canCreate: true });
    expect(workerLine(null).canCreate).toBe(false);
  });
  it("explains why a proposal failed in the admin's words", () => {
    expect(failureMessage("ai_timeout")).toBe("Máy AI xử lý quá thời gian cho phép.");
    expect(failureMessage("worker_timeout")).toContain("chưa xử lý xong");
    expect(failureMessage("something_new")).toBe("Chưa tạo được đề xuất.");
    expect(failureMessage(null)).toBe("Chưa tạo được đề xuất.");
  });
  it("reads again only the jobs that still change on their own", () => {
    expect((["queued", "processing", "completed", "failed", "cancelled"] as const).filter((status) => isPending(status))).toEqual(["queued", "processing"]);
    expect(isPending(null)).toBe(false);
  });
});

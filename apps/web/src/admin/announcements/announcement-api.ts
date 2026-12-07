// Requests of the announcement pages: the page's own error texts, AnnouncementRequestError and announcementRequest.

import { ANNOUNCEMENTS_API } from "../../shared/notification-types";
import { adminErrorText } from "../common/admin-errors";
import { announceSessionExpired } from "../../core/auth-api";

/* ------------------------------------------------------------------ requests */

export const failures: Record<string, string> = {
  invalid_input: "Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.",
  title_required: "Vui lòng nhập tiêu đề.",
  body_required: "Vui lòng nhập nội dung.",
  no_recipients: "Không có sinh viên nào thuộc nhóm đã chọn.",
  not_found: "Thông báo này không còn nữa.",
  already_withdrawn: "Thông báo này đã được thu hồi trước đó.",
  database_required: "Hệ thống chưa kết nối cơ sở dữ liệu. Vui lòng thử lại sau.",
  forbidden: "Bạn không có quyền thực hiện thao tác này.",
  insufficient_role: "Bạn không còn quyền thực hiện thao tác này.",
  invalid_origin: "Yêu cầu không hợp lệ. Vui lòng tải lại trang.",
  mail_unavailable: "Máy chủ chưa bật chức năng gửi email.",
  send_failed: "Không gửi được thư. Vui lòng thử lại sau.",
  gmail_required: "Chưa kết nối Gmail gửi email, hoặc Gmail cần kết nối lại. Một quản trị viên vào trang Thông báo tự động và bấm “Kết nối Gmail”.",
  gmail_unavailable: "Máy chủ chưa bật gửi email qua Gmail.",
  no_mailbox: "Tài khoản của bạn chưa có địa chỉ email để nhận thư thử.",
  bell_off: "Hãy bật thông báo này trước khi bật email.",
  bell_locked: "Thông báo việc làm thay sinh viên luôn hiện trong chuông của sinh viên.",
};
/** The mail service's own code when it is a plain one, shown so the team can look it up; null otherwise. */
export const plainCode = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : null);
const withCode = (text: string, code: string | null) => (code ? `${text} Mã lỗi: ${code}.` : text);
export class AnnouncementRequestError extends Error {
  // A code without a text of this page is worded by its status (admin-errors.ts; status 0: no answer).
  constructor(readonly code: string, readonly status: number, readonly detail: string | null = null) {
    super(withCode(adminErrorText(status, { error: code }, failures), detail));
    this.name = "AnnouncementRequestError";
  }
}
export async function announcementRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${ANNOUNCEMENTS_API}${path}`, {
      credentials: "include", cache: "no-store", ...init,
      headers: init.body === undefined ? init.headers : { "Content-Type": "application/json", ...init.headers },
    });
  } catch (error) {
    if ((error as { name?: unknown } | null)?.name === "AbortError") throw error;
    throw new AnnouncementRequestError("network", 0);
  }
  if (response.status === 401) announceSessionExpired();
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string; code?: unknown };
    throw new AnnouncementRequestError(body.error ?? (response.status === 403 ? "forbidden" : "request_failed"), response.status, plainCode(body.code));
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

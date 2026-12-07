// Shared by the parts of the Kế hoạch đào tạo page: the endpoint and the request with this page's error texts.
import { adminRequest } from "../common/admin-errors";

export const endpoint = "/api/admin/plans";

const messages: Record<string, string> = {
  invalid_workbook:
    "Không đọc được Excel. Hãy dùng tệp .xlsx theo mẫu kế hoạch của Khoa.",
  unsupported_plan_template:
    "Không đúng mẫu kế hoạch đào tạo. Cần các cột Phân bổ học kỳ, Năm thứ, Mã học phần và Tên học phần.",
  missing_plan_metadata: "Thiếu ngành hoặc khóa trong tiêu đề kế hoạch.",
  invalid_plan_row:
    "Dòng môn học thiếu dữ liệu hoặc có năm/học kỳ mâu thuẫn. Hãy kiểm tra Excel.",
  invalid_plan_input:
    "Thông tin chưa hợp lệ. Kiểm tra tín chỉ, năm, học kỳ và nhóm môn.",
  plan_exists:
    "Kế hoạch của ngành và khóa này đã tồn tại. Hãy mở kế hoạch đó và chọn Cập nhật KHĐT từ Excel.",
  plan_changed:
    "Kế hoạch đã thay đổi. Đóng hộp thoại và tải lại trước khi sửa tiếp.",
  preview_changed:
    "Dữ liệu liên kết đã thay đổi. Hãy xem trước lại rồi xác nhận lưu.",
  plan_identity_mismatch:
    "Tệp thay thế phải cùng ngành và khóa với kế hoạch đang mở.",
  review_warnings: "Hãy đọc và xác nhận các cảnh báo trước khi lưu.",
  workbook_too_large: "Tệp vượt giới hạn 5 MB hoặc có quá nhiều dữ liệu.",
  no_courses: "Không tìm thấy môn học trong kế hoạch.",
  import_busy: "Hệ thống đang đọc một tệp khác. Vui lòng thử lại sau.",
  import_timeout: "Đọc Excel quá lâu. Hãy thử lại với tệp theo mẫu.",
  insufficient_role: "Chỉ quản trị viên được chỉnh sửa kế hoạch.",
  authentication_required: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  invalid_origin: "Không xác nhận được yêu cầu. Hãy tải lại trang.",
  invalid_filename: "Tên tệp không hợp lệ.",
  not_found: "Không tìm thấy kế hoạch hoặc dòng môn học.",
};
// A failure is worded by admin-errors.ts: this page's texts first, the server's detail lines under them.
export function request<T>(url: string, init: RequestInit): Promise<T> {
  return adminRequest<T>(url, init, messages, { details: true });
}

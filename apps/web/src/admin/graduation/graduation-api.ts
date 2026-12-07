// Requests of the graduation standards page: the endpoint, the import file types and the page's own error texts.

import { adminRequest } from "../common/admin-errors";

export const endpoint = "/api/admin/graduation";
/** The files POST /preview, /import and /:id/replace read (graduation/router.ts: .xls, .xlsx or .zip, at most 5 MB). */
export const importTypes = [".xls", ".xlsx", ".zip"] as const;
const errors: Record<string, string> = {
  invalid_workbook:
    "Tệp không đúng biểu mẫu tiêu chuẩn xét tốt nghiệp. Chọn tệp Excel (.xls, .xlsx) hoặc ZIP chứa các biểu mẫu.",
  workbook_too_large:
    "Tệp vượt giới hạn: tối đa 5 MB, 30 tệp trong ZIP và 50 trang tính tiêu chuẩn.",
  invalid_graduation_metadata:
    "Biểu mẫu thiếu tên tiêu chuẩn, khối lớp hoặc ngành đào tạo.",
  invalid_graduation_columns:
    "Không tìm thấy các cột Mã MH, Tên môn học trong biểu mẫu.",
  invalid_graduation_row:
    "Có dòng môn học thiếu mã hoặc tên. Kiểm tra lại biểu mẫu.",
  invalid_numeric_value: "Có ô tín chỉ hoặc điểm trung bình không phải số.",
  course_without_group: "Có môn học chưa thuộc nhóm điều kiện.",
  no_courses: "Biểu mẫu chưa có môn học.",
  import_busy: "Đang xử lý một lượt import khác. Vui lòng thử lại.",
  import_timeout: "Đọc biểu mẫu quá thời gian cho phép.",
  standard_exists:
    "Tiêu chuẩn đã tồn tại. Mở chi tiết và dùng Cập nhật tiêu chuẩn từ Excel để tạo phiên bản mới.",
  duplicate_selection:
    "Các trang tính được chọn trùng mã tiêu chuẩn và khối lớp. Chỉ chọn một bản cho mỗi tiêu chuẩn.",
  standard_changed:
    "Tiêu chuẩn đã được cập nhật ở nơi khác. Đóng hộp thoại và tải lại trước khi lưu.",
  preview_required: "Tệp đã thay đổi. Vui lòng xem trước lại.",
  identity_mismatch:
    "Bản cập nhật phải có cùng mã tiêu chuẩn, khối lớp và khóa tuyển sinh.",
  invalid_graduation_input:
    "Thông tin chưa hợp lệ. Kiểm tra các ngưỡng, nhóm và môn học.",
  insufficient_role: "Bạn không có quyền thay đổi tiêu chuẩn.",
  authentication_required: "Phiên đăng nhập đã hết hạn.",
  invalid_filename: "Tên hoặc phần mở rộng tệp không hợp lệ.",
  not_found: "Không tìm thấy tiêu chuẩn.",
};
// A failure is worded by admin-errors.ts, with this page's texts first.
export function request<T>(path: string, init?: RequestInit): Promise<T> {
  return adminRequest<T>(path, init, errors);
}

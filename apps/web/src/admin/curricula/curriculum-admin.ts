// Shared by the parts of the Khung CTĐT page: the endpoint, the request with this page's error texts, the date format and the course sort.
import type { CurriculumCourse } from "./curriculum-types";
import type { SortRule } from "../common/table-sort";
import { adminRequest } from "../common/admin-errors";
import { formatVnDateTime } from "../../shared/display-format";

export const endpoint = "/api/admin/curricula";

export const date = (s: string) => formatVnDateTime(s);
// The columns the course tables sort by (table-sort.tsx): BB / TC as text (BB, BBKTL, TC, TC1, TC2…), Năm · HK as
// year then term (Năm 2 · HK 1 → 21); a course without a year comes last.
export const courseSort: Record<string, SortRule<CurriculumCourse>> = {
  code: { value: (c) => c.realCode ?? c.code },
  name: { value: (c) => c.name },
  credits: { value: (c) => c.credits, by: "number" },
  type: { value: (c) => c.type },
  term: { value: (c) => c.studyYear === null ? null : c.studyYear * 10 + (c.semester ?? 0), by: "number" },
};

const errors: Record<string, string> = {
  invalid_workbook:
    "Không đọc được tệp Excel. Hãy chọn tệp .xlsx theo mẫu khung CTĐT của Khoa.",
  unsupported_curriculum_template:
    "Chưa nhận diện được mẫu. Cần một trang tính có các cột Mã học phần, Tên học phần, tín chỉ và kế hoạch học.",
  missing_curriculum_metadata:
    "Thiếu ngành, khóa hoặc tổng tín chỉ ở đầu khung CTĐT. Hãy bổ sung theo mẫu rồi nhập lại.",
  invalid_course_row:
    "Có dòng học phần thiếu tên hoặc sai mã. Hãy kiểm tra dòng được chỉ ra bên dưới.",
  invalid_course_credits:
    "Có học phần mang số tín chỉ không hợp lệ. Hãy sửa trong Excel rồi nhập lại.",
  invalid_course_type:
    "Có học phần chưa xác định BB/TC. Hãy kiểm tra cột loại học phần.",
  duplicate_course:
    "Mã học phần bị trùng trong cùng khung. Hãy kiểm tra trước khi lưu.",
  curriculum_exists:
    "Khung của ngành và khóa này đã tồn tại. Mở chi tiết khung rồi chọn Cập nhật CTĐT từ Excel.",
  curriculum_identity_mismatch:
    "Tệp thay thế phải cùng ngành và khóa với khung đang mở. Với ngành hoặc khóa khác, hãy import khung mới.",
  curriculum_changed:
    "Khung đã được người khác cập nhật. Đóng hộp thoại và tải lại chi tiết trước khi sửa tiếp.",
  review_warnings:
    "Hãy xem và xác nhận các cảnh báo của dữ liệu trước khi nhập.",
  workbook_too_large:
    "Tệp vượt giới hạn 5 MB hoặc có quá nhiều dữ liệu. Hãy dùng khung CTĐT gọn theo mẫu.",
  import_busy: "Hệ thống đang xử lý một tệp Excel khác. Vui lòng thử lại sau.",
  import_timeout: "Đọc Excel quá lâu. Hãy kiểm tra tệp và thử lại.",
  invalid_curriculum_input:
    "Thông tin chưa hợp lệ. Kiểm tra mã học phần, khối kiến thức, tín chỉ và học kỳ (1–3).",
  insufficient_role: "Chỉ quản trị viên được thay đổi khung CTĐT.",
  authentication_required: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  invalid_origin: "Không xác nhận được nguồn yêu cầu. Hãy tải lại trang.",
  database_required: "Chưa kết nối được cơ sở dữ liệu.",
  conflicting_elective_credits:
    "Số tín chỉ phải chọn trong cùng nhóm tự chọn không thống nhất.",
  invalid_course_group: "Hãy chọn một khối kiến thức có trong khung.",
  too_many_courses: "Khung chỉ hỗ trợ tối đa 2.000 học phần.",
  not_found: "Không tìm thấy học phần. Hãy tải lại khung.",
  invalid_filename: "Tên tệp không hợp lệ. Hãy chọn tệp .xlsx.",
};
// A failure is worded by admin-errors.ts: this page's texts first, the server's detail lines under them.
export function request<T>(url: string, init: RequestInit): Promise<T> {
  return adminRequest<T>(url, init, errors, { details: true });
}

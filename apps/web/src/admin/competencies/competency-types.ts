import { useState } from "react";
import { useLiveData } from "../../shared/use-live-data";
import { adminFailureText, adminRequest, readAdminResponse } from "../common/admin-errors";
import { formatVnDateTime } from "../../shared/display-format";

export const COMPETENCY_API = "/api/admin/competencies";
export const WEIGHT_TOLERANCE = 0.000001;
export type Group = { id: string; name: string; description: string; isActive: boolean; version: string; skillCount: number };
export type CatalogSkill = { id: string; name: string; description: string; version: string };
export type SkillGroup = { id: string; name: string; isActive: boolean };
/**
 * groupId/groupName/groupActive: the profile's first group. groups: every group of the skill, the first
 * one first (2026-10-22: one or more groups); read it with skillGroups, an older API sends none.
 */
export type Skill = CatalogSkill & { scope: string; groupId: string; groupName: string; isActive: boolean; groupActive: boolean; groups?: SkillGroup[]; careerCount: number; courseCount: number; legacySkillId: string | null };
export const skillGroups = (skill: Pick<Skill, "groupId" | "groupName" | "groupActive" | "groups">): SkillGroup[] =>
  skill.groups?.length ? skill.groups : [{ id: skill.groupId, name: skill.groupName, isActive: skill.groupActive }];
export const skillGroupNames = (skill: Pick<Skill, "groupId" | "groupName" | "groupActive" | "groups">) => skillGroups(skill).map((group) => group.name).join(", ");
/** `scope`: the cohort and CTĐT version of an entry saved before the courses were shared (2026-10-20). */
export type EventEntry = { id: string; note: string; createdAt: string; actorName?: string | null; kind?: string; snapshot: unknown; scope?: string | null };
/** A shared course that the skill is linked to; `cohorts` have it in their newest CTĐT revision. */
export type Contribution = { courseId: string; courseCode: string; courseName: string; cohorts: string[]; weight: number; status: ConfigurationStatus };
export type SkillDetail = Skill & { contributions: Contribution[]; history?: EventEntry[]; events?: EventEntry[] };
type ConfigurationStatus = "draft" | "active" | "archived";
export type CourseStatus = ConfigurationStatus | "missing";
/** A cohort of the filter of "Cấu hình môn học", with the number of courses of its current CTĐT. */
export type Cohort = { cohortCode: string; courseCount: number };
/**
 * A shared course ("môn học", 2026-10-20): one code, name and number of credits, configured once for
 * every cohort. Only the newest CTĐT revision of each curriculum counts: `cohorts` have the course in
 * it. `mergedFrom` names the cohorts whose own configuration was replaced when the courses were shared.
 */
export type CompetencyCourse = { id: string; code: string; name: string; credits: number; type: string; block: string; specialty: string; cohorts: string[];
  status: CourseStatus; configId: string | null; version: string | null; skillCount: number; totalWeight: number; mergedFrom: string[];
  /** Đề cương chi tiết (AD-SYL-05, 2026-12-03); absent from an older API, null without one. */
  syllabus?: SyllabusSummary | null };

/**
 * Where a course's đề cương chi tiết is (AD-SYL-06, 07): stored (kept, AI off), unreadable (no text: a scan), reading (the
 * AI reads its learning outcomes), waiting (the import's catalog step adds missing skills), linking (the AI sets the
 * course's skills), done, failed.
 */
export type SyllabusState = "stored" | "unreadable" | "reading" | "waiting" | "linking" | "done" | "failed";
export type SyllabusSummary = { filename: string; contentType: string; fileSize: number; importedAt: string; state: SyllabusState; errorCode: string | null };
export type SyllabusOutcome = { code: string; text: string };
export type SyllabusDetail = SyllabusSummary & {
  updatedAt: string; detectedCode: string | null; codeSource: "content" | "file_name" | null; detectedName: string | null; importedBy: string | null;
  outcomes: { knowledge: SyllabusOutcome[]; skills: SyllabusOutcome[]; attitudes: SyllabusOutcome[] } | null;
  /** What the AI gave the course: applied (these skills and weights) or empty (no catalog skill fitted; nothing changed). */
  applied: { status: "applied" | "empty"; items: { skillName: string; percent: number; reason: string }[] } | null;
  /** Skills the import added to Cấu hình năng lực for this course. */
  addedSkills: { name: string; groupName: string | null }[];
};
export type SyllabusUploadStatus = "ready" | "unreadable" | "not_found" | "ambiguous" | "mismatch" | "duplicate" | "unsupported" | "too_large" | "broken";
/** One file of an import preview (AD-SYL-03). */
export type SyllabusUploadItem = { id: string; seq: number; filename: string; size: number; kind: "docx" | "pdf" | null; code: string | null;
  codeSource: "content" | "file_name" | null; detectedName: string | null; status: SyllabusUploadStatus; message: string; saveable: boolean; replaces: boolean;
  course: { id: string; code: string; name: string; cohorts: string[] } | null };
/** The newest import and how far its AI work is. */
export type SyllabusBatch = { id: string; phase: "reading" | "catalog" | "linking" | "done"; createdAt: string; finishedAt: string | null; createdBy: string | null;
  catalogError: string | null; total: number; reading: number; waiting: number; linking: number; done: number; failed: number; unreadable: number; stored: number;
  addedSkills: string[] };
export const SYLLABUS_API = `/api/admin/competencies/syllabi`;
/** AD-SYL-05: the course's file, downloaded from its row. */
export const syllabusFileUrl = (courseId: string) => `/api/admin/competencies/courses/${encodeURIComponent(courseId)}/syllabus`;
/** The largest file the server takes. */
export const SYLLABUS_MAX_BYTES = 10 * 1024 * 1024;
export const syllabusStateLabels: Record<SyllabusState, string> = {
  stored: "Đã lưu, chưa phân tích", unreadable: "Không đọc được nội dung", reading: "AI đang đọc chuẩn đầu ra…",
  waiting: "AI đang thống nhất kỹ năng…", linking: "AI đang cập nhật kỹ năng…", done: "Đã cập nhật kỹ năng", failed: "AI chưa xử lý được",
};
/** Why the AI could not finish a syllabus. */
export const syllabusErrorTexts: Record<string, string> = {
  no_outcomes: "đề cương không có chuẩn đầu ra đọc được",
  invalid_ai_output: "AI trả lời sai định dạng",
  worker_timeout: "AI quá thời gian xử lý",
  no_candidate_skills: "chưa có kỹ năng nào trong Cấu hình năng lực",
  no_active_groups: "chưa có nhóm năng lực đang sử dụng",
  skill_unavailable: "kỹ năng AI chọn đang ngừng sử dụng",
  group_unavailable: "nhóm năng lực AI chọn đang ngừng sử dụng",
  course_not_found: "môn học không còn trong chương trình đào tạo",
};
/** "Word" or "PDF" for a syllabus file. */
export const syllabusKind = (contentType: string) => (contentType === "application/pdf" ? "PDF" : "Word");
/** groupNames: every group of the skill, the first one first (2026-10-22); an older API sends groupName only. */
export type CourseLink = { skillId: string; skillName: string; groupId: string; groupName: string; groupNames?: string[]; isActive: boolean; weight: number };
export const linkGroupNames = (link: Pick<CourseLink, "groupName" | "groupNames">) => link.groupNames?.length ? link.groupNames.join(", ") : link.groupName;
export type CourseDetail = { courseId: string; courseCode: string; courseName: string; credits: number; cohorts: string[]; configId: string | null;
  status: CourseStatus; version: string | null; note: string; mergedFrom: string[]; links: CourseLink[]; history: EventEntry[];
  /** Đề cương chi tiết (2026-12-03); absent from an older API. */
  syllabus?: SyllabusDetail | null };
export type CompetencySummary = { cohort: string; courseCount: number; activeCount: number; draftCount: number; archivedCount: number; missingCount: number; skillCount: number;
  unlinkedSkillCount: number; warnings: { code: string; message: string; courseCode?: string }[] };

export const statusLabels: Record<CourseStatus, string> = { missing: "Chưa cấu hình", draft: "Bản nháp", active: "Đang áp dụng", archived: "Đã lưu trữ" };
export const percentage = (weight: number) => `${Number((weight * 100).toFixed(6)).toLocaleString("vi-VN", { maximumFractionDigits: 6 })}%`;
/** "14:05 03/11/2026" in Vietnam time (display-format.ts). */
export const competencyDate = (date: string) => formatVnDateTime(date);

/**
 * A course that no skill of the catalog fits (the AI picked none, or no skill is left to pick):
 * wording from the function list, 2026-10-19.
 */
export const NO_MATCHING_SKILL_MESSAGE = "Danh sách kỹ năng hiện tại trong kho dữ liệu của bạn chưa đủ đáp ứng môn học này. Vui lòng bổ sung thêm kỹ năng.";
/** Where an admin adds skills (the "Cấu hình năng lực" page). */
export const ADD_SKILLS_PATH = "/quantri/cau-hinh-nang-luc";
/** What the admin types to clear the links of every course (no cohort filter); the server folds case and accents. */
export const ALL_COURSES_CONFIRMATION = "TẤT CẢ";
/** "K29, K30": the cohorts whose newest CTĐT revision has the course. */
export const cohortList = (course: Pick<CompetencyCourse, "cohorts">) => course.cohorts.join(", ");

const failures: Record<string, string> = {
  authentication_required: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  insufficient_role: "Bạn không còn quyền thay đổi dữ liệu đánh giá năng lực.",
  invalid_origin: "Không xác nhận được yêu cầu. Hãy tải lại trang rồi thử lại.",
  database_required: "Chức năng đánh giá năng lực cần kết nối cơ sở dữ liệu.",
  not_found: "Không tìm thấy dữ liệu. Hãy tải lại danh sách.",
  invalid_input: "Thông tin chưa hợp lệ. Hãy kiểm tra các trường đã nhập.",
  invalid_competency_input: "Thông tin chưa hợp lệ. Hãy kiểm tra nhóm, kỹ năng và trọng số đã nhập.",
  invalid_competency_query: "Bộ lọc chưa hợp lệ. Hãy chọn lại khóa và trạng thái.",
  invalid_group: "Thông tin nhóm chưa hợp lệ. Kiểm tra tên và mô tả.",
  invalid_skill: "Thông tin kỹ năng chưa hợp lệ. Kiểm tra tên, nhóm và phạm vi.",
  invalid_configuration: "Cấu hình chưa hợp lệ. Kiểm tra kỹ năng và trọng số.",
  group_exists: "Tên nhóm đã tồn tại. Hãy dùng tên khác.",
  group_changed: "Nhóm đã được thay đổi. Đóng hộp thoại và tải lại trước khi lưu.",
  group_in_use: "Nhóm đang được dùng trong cấu hình kỹ năng môn học đang áp dụng. Hãy điều chỉnh các cấu hình trước.",
  group_not_found: "Không tìm thấy nhóm năng lực.",
  group_inactive: "Nhóm đang ngừng sử dụng. Chọn nhóm đang sử dụng để áp dụng cấu hình.",
  group_unavailable: "Nhóm đang ngừng sử dụng. Chọn nhóm đang sử dụng để áp dụng cấu hình.",
  skill_exists: "Tên kỹ năng này đã có trong danh mục Kỹ năng.",
  skill_profile_exists: "Kỹ năng này đã có cấu hình năng lực. Hãy tìm trong danh sách và dùng “Chỉnh sửa cấu hình năng lực”.",
  canonical_skill_mismatch: "Tên và mô tả phải khớp với kỹ năng chung đã chọn. Hãy tải lại danh mục rồi chọn lại.",
  shared_skill_exists: "Tên này đã có trong danh mục Kỹ năng.",
  skill_changed: "Kỹ năng đã được thay đổi. Đóng hộp thoại và tải lại trước khi lưu.",
  skill_in_use: "Kỹ năng đang được dùng trong cấu hình kỹ năng môn học đang áp dụng. Hãy xóa liên kết của kỹ năng này trước.",
  skill_not_found: "Kỹ năng không còn trong danh mục. Hãy tải lại và chọn lại.",
  skill_unavailable: "Kỹ năng hoặc nhóm của kỹ năng đang ngừng sử dụng.",
  configuration_changed: "Cấu hình đã được thay đổi. Đóng hộp thoại và tải lại trước khi lưu.",
  course_changed: "Cấu hình đã được thay đổi. Đóng hộp thoại và tải lại trước khi lưu.",
  configuration_not_found: "Không tìm thấy cấu hình kỹ năng môn học.",
  configuration_scope_immutable: "Cấu hình phải giữ đúng môn học. Hãy tải lại dữ liệu.",
  invalid_competency_reference: "Nhóm, kỹ năng hoặc môn học đã thay đổi. Hãy tải lại danh sách và chọn lại.",
  competency_input_too_large: "Cấu hình có quá nhiều dữ liệu. Mỗi môn học hỗ trợ tối đa 200 kỹ năng.",
  configuration_exists: "Môn học vừa được tạo cấu hình. Đóng hộp thoại và tải lại trước khi lưu.",
  invalid_weights: "Trọng số phải nằm trong khoảng 0–100%. Cấu hình áp dụng phải có tổng 100%.",
  invalid_weight: "Trọng số phải là số từ 0 đến 100%.",
  weight_total_invalid: "Cấu hình áp dụng phải có ít nhất một kỹ năng và tổng trọng số bằng 100%.",
  duplicate_skill_link: "Một kỹ năng chỉ được xuất hiện một lần trong cấu hình.",
  invalid_weight_total: "Tổng trọng số của cấu hình áp dụng phải bằng 100%.",
  duplicate_skill: "Một kỹ năng chỉ được xuất hiện một lần trong cấu hình.",
  invalid_version: "Thiếu phiên bản dữ liệu. Hãy đóng hộp thoại và tải lại trước khi lưu.",
  version_conflict: "Dữ liệu đã được người khác thay đổi. Hãy tải lại trước khi lưu.",
  course_not_found: "Không tìm thấy môn học. Hãy tải lại danh sách.",
  confirmation_required: "Cần xác nhận thao tác trước khi tiếp tục.",
  group_not_empty: "Nhóm vẫn còn kỹ năng. Hãy chuyển các kỹ năng sang nhóm khác hoặc xóa chúng trước khi xóa nhóm.",
  ai_disabled: "Máy chủ chưa bật tính năng AI.",
  ai_queue_full: "Hàng đợi AI đang đầy. Vui lòng thử lại sau ít phút.",
  suggestion_not_found: "Không tìm thấy đề xuất này. Hãy tạo đề xuất mới.",
  suggestion_not_active: "Đề xuất đã xử lý xong hoặc đã được hủy.",
  suggestion_not_completed: "Đề xuất chưa hoàn tất nên chưa lưu được.",
  suggestion_already_applied: "Đề xuất này đã được lưu trước đó. Đóng hộp thoại để xem cấu hình kỹ năng môn học.",
  suggestion_pending: "Môn học đang có một đề xuất AI chờ xử lý.",
  suggestion_mode_mismatch: "Đề xuất này thuộc lần chạy AI cho nhiều môn. Hãy lưu từ mục “Chạy AI cho các môn chưa có liên kết”.",
  batch_not_found: "Không tìm thấy lần chạy AI này. Hãy tải lại trang.",
  course_has_no_links: "Môn học chưa liên kết kỹ năng nào. Hãy tạo liên kết kỹ năng trước.",
  career_skill_last_course: "Không bỏ được kỹ năng khỏi môn học: đây là học phần duy nhất có kỹ năng mà vị trí nghề nghiệp yêu cầu. Hãy liên kết kỹ năng với học phần khác trước, hoặc bỏ kỹ năng khỏi vị trí nghề nghiệp.",
  course_already_linked: "Môn học đã có liên kết kỹ năng nên không chạy lại AI cho nhiều môn.",
  no_candidate_skills: NO_MATCHING_SKILL_MESSAGE,
  no_active_groups: "Chưa có nhóm năng lực đang sử dụng. Hãy thêm nhóm năng lực trước.",
  links_changed: "Liên kết kỹ năng của môn học vừa thay đổi. Hãy tạo lại đề xuất.",
  skill_already_linked: "Có kỹ năng đã được liên kết với môn học. Hãy kiểm tra lại danh sách.",
  group_required: "Hãy chọn nhóm năng lực cho kỹ năng chưa có cấu hình năng lực.",
  confirmation_mismatch: "Nội dung nhập để xác nhận chưa đúng.",
  syllabus_upload_empty: "Không có file nào lưu được. Hãy chọn lại file đề cương chi tiết.",
  syllabus_not_found: "Môn học chưa có đề cương chi tiết.",
  syllabus_too_large: "File lớn hơn 10 MB. Hãy chọn file nhỏ hơn.",
};

/** The JSON of a competency response; a failure is worded by admin-errors.ts, these pages' texts and the server's detail lines first. */
export function readCompetencyResponse<T>(response: Response): Promise<T> {
  return readAdminResponse<T>(response, failures, { details: true });
}
export function competencyRequest<T>(url: string, init?: RequestInit): Promise<T> {
  return adminRequest<T>(url, init, failures, { details: true });
}
export function useCompetencyData<T>(url: string, revision = 0) {
  const [retry, setRetry] = useState(0);
  const remote = useLiveData<T>(url, `${revision}.${retry}`, readCompetencyResponse, adminFailureText);
  return { ...remote, retry: () => setRetry(value => value + 1) };
}

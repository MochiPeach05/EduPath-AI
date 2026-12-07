// Pure helpers for the #competency page: labels, formatting, AI key mapping and
// the polling decision. No fetch, no DOM — everything here is unit tested.
import type { AssessmentResult, CourseState, SelfStudyItem, StoredAssessment, SupportCourse } from "../../shared/competency-assessment-types";
import { formatVnDateTime, termName } from "../../shared/display-format";
import { ADVISOR_ERRORS } from "../../shared/advisor-types";
import { joinWords, upcomingText } from "./competency-format";
import { countsFromStudyTerm } from "./competency-calc-versions";
export { formatScore } from "./competency-format";
export { careerSummaryText, careerDataText, gapStatusDisplay, sortRequirements, fitMeaning, gradedCourseText, scoreSourcesText } from "./competency-career";
export type { StatusTone } from "./competency-career";

export const COMPETENCY_API = "/api/student/competency-assessments";

/* ----------------------------------------------------------------- errors */

/** Errors of POST / that describe a missing precondition: shown as a calm empty state, not as a failure. */
export const PRECONDITION_ERRORS = ["transcript_required", "career_required", "specialty_required", "cohort_unknown", "curriculum_unavailable", "curriculum_ambiguous", "competency_weights_unavailable"] as const;
export type PreconditionError = typeof PRECONDITION_ERRORS[number];

export function isPreconditionError(code: string | null | undefined): code is PreconditionError {
  return (PRECONDITION_ERRORS as readonly string[]).includes(code ?? "");
}

/** Title, explanation and next step for each precondition. */
export const PRECONDITION_COPY: Record<PreconditionError, { title: string; text: string; action: { label: string; href: string } | null }> = {
  transcript_required: { title: "Cần bảng điểm để bắt đầu", text: "EduPath AI tính năng lực từ kết quả các học phần bạn đã học. Hãy import bảng điểm PDF xuất từ cổng đào tạo, rồi quay lại đây.", action: { label: "Import bảng điểm", href: "#profile" } },
  // An older API only: since the plan "Một bước để bắt đầu" (2026-11-14) the assessment needs no target career.
  career_required: { title: "Cần chọn vị trí nghề nghiệp mục tiêu", text: "Khoảng trống kỹ năng so năng lực của bạn với một vị trí nghề nghiệp mục tiêu. Hãy chọn vị trí nghề nghiệp mục tiêu ở trang Định hướng nghề nghiệp, rồi quay lại đây.", action: { label: "Chọn vị trí nghề nghiệp mục tiêu", href: "#career" } },
  specialty_required: { title: "Cần chọn chuyên ngành", text: "Đánh giá năng lực cần bảng điểm và chuyên ngành. Hãy chọn chuyên ngành ở Hồ sơ và bảng điểm, rồi quay lại đây.", action: { label: "Chọn chuyên ngành", href: "#profile" } },
  cohort_unknown: { title: "Hồ sơ chưa có khóa học", text: "Hệ thống cần biết bạn thuộc khóa nào để chọn đúng chương trình đào tạo. Thông tin khóa được đồng bộ từ tài khoản trường; nếu mục Khóa học trong hồ sơ còn trống, hãy liên hệ Khoa để được cập nhật.", action: { label: "Xem hồ sơ", href: "#profile" } },
  curriculum_unavailable: { title: "Chưa có chương trình đào tạo cho khóa của bạn", text: "Khoa chưa công bố chương trình đào tạo đang áp dụng cho khóa này trên EduPath AI. Bạn có thể quay lại sau khi chương trình được cập nhật.", action: null },
  curriculum_ambiguous: { title: "Khóa của bạn đang có nhiều chương trình đào tạo", text: "Có hơn một chương trình đào tạo đang áp dụng cho khóa này nên hệ thống chưa chọn được bản đúng. Khoa sẽ rà soát lại; bạn chưa cần làm gì thêm.", action: null },
  competency_weights_unavailable: { title: "Khóa của bạn chưa có dữ liệu kỹ năng", text: "Để tính năng lực, mỗi học phần cần được Khoa gắn với các kỹ năng mà học phần đó rèn luyện. Chương trình của khóa bạn chưa có dữ liệu này, nên chưa thể đánh giá. Bảng điểm và hồ sơ của bạn vẫn được giữ nguyên; hãy quay lại khi Khoa cập nhật.", action: null },
};

const ERROR_MESSAGES: Record<string, string> = {
  consent_required: "Hãy đồng ý để EduPath AI dùng bảng điểm cho việc đánh giá năng lực.",
  policy_outdated: "Chính sách bảo mật vừa được cập nhật. Hãy tải lại trang, đọc chính sách mới rồi xác nhận lại.",
  transcript_changed: "Bảng điểm vừa thay đổi trong lúc đánh giá. Hãy bấm đánh giá lại.",
  assessment_too_frequent: "Bạn vừa đánh giá xong. Hãy đợi khoảng một phút rồi thử lại.",
  invalid_origin: "Phiên thao tác không hợp lệ. Vui lòng tải lại trang.",
  authentication_required: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  database_required: "Chưa kết nối được nơi lưu kết quả. Vui lòng thử lại sau.",
  insufficient_role: "Tài khoản hiện không có quyền sinh viên.",
  ai_disabled: "Nhận xét AI hiện chưa được bật.",
  ai_not_regenerable: "Nhận xét đang được tạo hoặc đã có. Hãy đợi kết quả hiện tại.",
  queue_full: "Hàng đợi nhận xét AI đang đầy. Vui lòng thử lại sau ít phút.",
  not_found: "Không tìm thấy kết quả đánh giá này. Hãy tải lại trang.",
  assessment_not_found: "Không tìm thấy kết quả đánh giá này. Hãy tải lại trang.",
  account_unavailable: "Tài khoản của bạn hiện không dùng được tính năng này. Vui lòng liên hệ Khoa nếu cần hỗ trợ.",
  invalid_input: "Yêu cầu chưa hợp lệ. Vui lòng tải lại trang rồi thử lại.",
  // A cố vấn học tập's run after the student deleted their results (advisors/access.ts, 409).
  assessment_withdrawn: ADVISOR_ERRORS.assessment_withdrawn!,
  ...Object.fromEntries(PRECONDITION_ERRORS.map((code) => [code, PRECONDITION_COPY[code].title])),
};

export function errorMessage(code: string | null | undefined, fallback = "Thao tác chưa thành công. Vui lòng thử lại."): string {
  return ERROR_MESSAGES[code ?? ""] ?? fallback;
}

/**
 * The checklist items still missing before an assessment: the transcript and the specialty (plan "Một bước để bắt đầu",
 * 2026-11-14: the target career is chosen on Định hướng nghề nghiệp when the student wants it, and only Khoảng trống kỹ
 * năng needs it; the server checks the same). A value not known yet (loading, or an older API without the specialty) is
 * left to the server.
 */
export function missingRequirements(hasTranscript: boolean | null, profile: { specialty?: string | null } | null): string[] {
  return [
    hasTranscript === false ? "bảng điểm" : null,
    profile && profile.specialty !== undefined && !profile.specialty ? "chuyên ngành" : null,
  ].filter((item): item is string => item !== null);
}
export const missingRequirementsMessage = (missing: readonly string[]) =>
  `Đánh giá năng lực cần bảng điểm và chuyên ngành. Hãy bổ sung ${joinWords(missing)} rồi bấm lại.`;

/* ------------------------------------------------------------ terms ahead */

/**
 * The term being studied (comp-calc-v13): stored with the transcript since comp-calc-v17, else the plan's current term of a
 * v13+ result, else the latest graded term. "Sắp học" and overdue courses count from it.
 */
export function studyTermOf(result: Pick<AssessmentResult, "transcript" | "progress" | "meta">): string | null {
  if (result.transcript.studyTerm !== undefined) return result.transcript.studyTerm;
  if (result.progress && countsFromStudyTerm(result.meta.calcVersion)) return result.progress.currentTerm;
  return result.transcript.latestTerm;
}
/** The term after the one being studied, from the plan (v13+ results), else null ("học kỳ tới"). */
export function nextTermOf(result: Pick<AssessmentResult, "progress" | "meta">): string | null {
  return result.progress && countsFromStudyTerm(result.meta.calcVersion) ? result.progress.nextTerm : null;
}
/**
 * A course whose planned term is the term being studied or earlier and that is not in progress (SupportCourse.overdue,
 * comp-calc-v17; compared here for results stored before).
 */
export function isOverdue(course: { term: string | null; state: CourseState; overdue?: boolean }, studyTerm: string | null): boolean {
  if (course.overdue !== undefined) return course.overdue;
  return course.term !== null && studyTerm !== null && course.state !== "in_progress" && course.term <= studyTerm;
}
/** "Đã qua học kỳ dự kiến HK3 2023–2024 — đăng ký ở HK2 2026–2027" (or "ở học kỳ tới" when the next term is not known). */
export const overdueText = (term: string, nextTerm: string | null) => `Đã qua học kỳ dự kiến ${termName(term)} — đăng ký ở ${nextTerm ? termName(nextTerm) : "học kỳ tới"}`;
/** The "Học kỳ" of a suggested course: "HK1 2026–2027 theo KHĐT", "Chưa xếp lịch", or the overdue wording when its term has passed. */
export function courseTermText(course: Pick<SupportCourse, "term" | "termSource" | "state" | "overdue">, studyTerm: string | null, nextTerm: string | null): string {
  if (!course.term) return "Chưa xếp lịch";
  if (isOverdue(course, studyTerm)) return overdueText(course.term, nextTerm);
  return `${termName(course.term)} theo ${course.termSource === "plan" ? "KHĐT" : "CTĐT"}`;
}
/**
 * What an evidence course not taken yet says (2026-10-25 audit): "Sắp học · HK2 2026–2027" when it is planned after the
 * term being studied (the engine's rule for SkillResult.upcoming), else "Chưa học" (its term has passed or it has none).
 */
export function plannedCourseNote(plannedTerm: string | null, studyTerm: string | null): string {
  return plannedTerm !== null && (studyTerm === null || plannedTerm > studyTerm) ? upcomingText(plannedTerm) : "Chưa học";
}

/**
 * A plan choice label as the student reads it, like the engine's choiceLabel (comp-calc-v17), so results stored before read the
 * same: spaces normalised ("Chọn1 trong 3 môn sau" → "Chọn 1 trong 3 môn sau") and "Chọn k trong n" rebuilt from the options
 * listed when the label's n differs ("Chọn 1 trong 4 môn sau" over 3 courses).
 */
export function choiceLabel(label: string, required?: number, optionCount?: number): string {
  let text = label.normalize("NFC").replace(/\s+/g, " ").trim()
    .replace(/(ch[oọ]n)\s*(\d+)/iu, "$1 $2").replace(/(\d+)\s*(trong)(?![\p{L}])/iu, "$1 $2").replace(/(trong)\s*(\d+)/iu, "$1 $2");
  const rule = /(ch[oọ]n )(\d+)( trong )(\d+)/iu.exec(text);
  if (rule && optionCount && optionCount > 0 && Number(rule[4]) !== optionCount) {
    const k = Math.min(required ?? Number(rule[2]), optionCount);
    text = text.replace(rule[0], `${rule[1]}${k}${rule[3]}${optionCount}`);
  }
  return text;
}

/* ---------------------------------------------------------------- helpers */

export function skillName(result: Pick<AssessmentResult, "skillDirectory">, key: string): string | null {
  return result.skillDirectory.find((skill) => skill.key === key)?.name ?? null;
}

/**
 * "Kỹ năng gần giống đã đo" of a self-study skill: only the similar skills that have a score (comp-calc-v17 stores no other;
 * older results listed skills still to come or outside the student's choices).
 */
export function relatedSkillNames(result: Pick<AssessmentResult, "skills" | "skillDirectory">, item: Pick<SelfStudyItem, "relatedSkillKeys">): string[] {
  const scored = new Set(result.skills.filter((skill) => skill.score !== null).map((skill) => skill.key));
  return item.relatedSkillKeys.filter((key) => scored.has(key)).map((key) => skillName(result, key)).filter((name): name is string => Boolean(name));
}

/** "Cập nhật lúc … · dữ liệu đã dùng …" for the page header. */
export function dataUsedLine(assessment: Pick<StoredAssessment, "createdAt" | "result">): string {
  const { meta, transcript } = assessment.result;
  const parts = [
    `Cập nhật lúc ${formatVnDateTime(assessment.createdAt)}`,
    `khóa ${meta.cohortCode}`,
    `bảng điểm ${transcript.courseCount.toLocaleString("vi-VN")} học phần${transcript.latestTerm ? ` đến ${termName(transcript.latestTerm)}` : ""}`,
  ];
  return parts.join(" · ");
}

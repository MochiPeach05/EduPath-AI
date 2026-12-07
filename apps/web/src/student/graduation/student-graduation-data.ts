// Pure helpers for the #graduation page: number and date formatting, labels, the verdict
// headline, the condition lists, the deterministic suggestions, the course views and the AI
// advice state. The verdict itself comes from the server (GET /api/student/graduation); nothing
// here recomputes it. No fetch, no DOM — everything here is unit tested.
import { searchTerm } from "../../shared/text";
import type { GradCourseState, GraduationCourseRow, GraduationEvaluation, GraduationGroupEvaluation, StudentGraduationResponse } from "./student-graduation-types";
import { COURSE_STATES, formatNumber, groupTitle, isPassedState } from "./student-graduation-format";
import { standardGroupLabels } from "./student-graduation-standard";
export { COURSE_STATES } from "./student-graduation-format";
export type { Tone } from "./student-graduation-format";
export { standardElectiveQuotas, unresolvedCopy } from "./student-graduation-standard";
export type { StandardElectiveQuota } from "./student-graduation-standard";
export { verdictHeadline } from "./student-graduation-conditions";

export const GRADUATION_API = "/api/student/graduation";
export const ADVICE_API = "/api/student/graduation/advice";
/** How often GET /advice/status is asked while an advice is queued or being written. */
export const ADVICE_POLL_MS = 2500;
/** Courses listed inline under a suggestion; the rest sit behind "Xem thêm". */
export const INLINE_COURSES = 8;

/** "gemma4:e4b" → "Gemma 4 E4B", "@cf/google/gemma-4-26b-a4b-it" → "Gemma 4 26B" (ai-model.ts). */
export { modelLabel, modelPlace } from "../../shared/ai-model";

/* ----------------------------------------------------------- course views */

export type CourseView = {
  key: string;
  code: string;
  name: string;
  credits: number | null;
  conditionOnly: boolean;
  groupId: string;
  groupTitle: string;
  /** Null without an evaluation (no transcript yet). */
  row: (GraduationCourseRow & GraduationCourseRowExtras) | null;
  /** A GPA retake candidate: "passed" = học cải thiện, "failed" = học lại. */
  improvement: "passed" | "failed" | null;
  /** In an elective group that is already Đạt: the course is not needed any more ("Chưa hoàn thành" leaves it out). */
  groupMet: boolean;
};

export type GroupView = {
  id: string;
  title: string;
  kind: "mandatory" | "elective";
  /** "40 môn", "6 TC" or "—". */
  required: string;
  /** "38 môn", "4 TC" or "—" (no transcript). */
  achieved: string;
  result: GraduationGroupEvaluation | null;
  courses: CourseView[];
};

/** The standard's groups with their courses, from the evaluation when there is one, else from the standard alone. */
export function groupViews(data: Pick<StudentGraduationResponse, "standard" | "evaluation">): GroupView[] {
  const evaluation = data.evaluation;
  if (evaluation) {
    const retakes = new Map(evaluation.improvementCandidates.map((course) => [course.code, course.state]));
    return evaluation.groups.map((group) => {
      const title = groupTitle(group);
      return {
        id: group.id, title, kind: group.kind, result: group,
        required: group.required === null ? "—" : `${formatNumber(group.required)} ${group.unit}`,
        achieved: group.lower === null ? "—" : `${formatNumber(group.lower)} ${group.unit}`,
        courses: group.courses.map((row, index) => ({
          key: `${group.id}:${index}`, code: row.code, name: row.name, credits: row.credits, conditionOnly: row.conditionOnly,
          groupId: group.id, groupTitle: title, row, improvement: retakes.get(row.code) ?? null,
          groupMet: group.kind === "elective" && group.status === "pass",
        })),
      };
    });
  }
  const standard = data.standard;
  if (!standard) return [];
  const labels = standardGroupLabels(standard);
  return standard.groups.map((group) => {
    const title = labels.get(group.id) ?? group.name;
    const courses = standard.courses.filter((course) => course.groupId === group.id);
    return {
      id: group.id, title, kind: group.kind, result: null, achieved: "—",
      required: group.kind === "mandatory" ? `${formatNumber(courses.length)} môn` : group.minimumCredits === null ? "—" : `${formatNumber(group.minimumCredits)} TC`,
      courses: courses.map((course, index) => ({
        key: `${group.id}:${index}`, code: course.code.trim().toUpperCase(), name: course.name, credits: course.credits,
        conditionOnly: course.conditionOnly, groupId: group.id, groupTitle: title, row: null, improvement: null, groupMet: false,
      })),
    };
  });
}

/** The line above a group's course list: "Tự chọn · Đã đạt: 2 TC · Yêu cầu: 6 TC — chỉ cần đủ số tín chỉ, …". */
export function groupFacts(group: Pick<GroupView, "kind" | "achieved" | "required" | "result">): string {
  const facts = [group.kind === "mandatory" ? "Bắt buộc" : "Tự chọn", ...(group.result ? [`Đã đạt: ${group.achieved}`] : []), `Yêu cầu: ${group.required}`];
  const rule = group.kind === "mandatory" ? "phải đạt tất cả học phần, kể cả môn điều kiện (*)" : "chỉ cần đủ số tín chỉ, không phải học hết các học phần";
  return `${facts.join(" · ")} — ${rule}.`;
}

/** "Còn thiếu" of a group: the shortfall of a failing group, at most the shortfall of an undecided one. */
export function groupShortfall(result: GraduationGroupEvaluation | null): string {
  if (!result || result.status === "pass" || result.remaining === null || result.remaining <= 0) return "—";
  return `${result.status === "unknown" ? "tối đa " : ""}${formatNumber(result.remaining)} ${result.unit}`;
}

/** "" = every course, "open" = still to do (not Đã đạt / MT, outside an elective group already Đạt), else one state. */
export type CourseFilter = "" | "open" | GradCourseState;
export const COURSE_FILTERS: readonly { value: CourseFilter; label: string }[] = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "open", label: "Chưa hoàn thành" },
  ...(Object.keys(COURSE_STATES) as GradCourseState[]).map((state) => ({ value: state, label: COURSE_STATES[state].label })),
];

export function filterCourses(courses: readonly CourseView[], query: string, filter: CourseFilter): CourseView[] {
  const needle = searchTerm(query);
  return courses.filter((course) => (!needle || searchTerm(`${course.code} ${course.name}`).includes(needle))
    && (!filter || (course.row !== null && (filter === "open" ? !isPassedState(course.row.state) && !course.groupMet : course.row.state === filter))));
}

/* ------------------------------------------- fields newer than student-graduation-types.ts */

/** A passed transcript course that maps to no standard course (GraduationOutsideCourse in apps/api/src/graduation/evaluation.ts). */
export type GraduationOutsideCourse = {
  code: string;
  name: string;
  credits: number | null;
  state: "passed" | "exempt";
  score10: number | null;
  score4: number | null;
  letter: string | null;
  term: string | null;
};
/**
 * Evaluation fields of GET /api/student/graduation newer than student-graduation-types.ts (audit 2026-10-25), all
 * optional: an older server sends none of them.
 */
export type GraduationEvaluationExtras = {
  /** Other codes a standard course was counted through (transfer = a retake with a later cohort, needs "chuyển điểm"). */
  codeAliases?: { code: string; viaCode: string; transfer: boolean }[];
  /** Passed transcript courses that map to no standard course. */
  outsideStandard?: GraduationOutsideCourse[];
};
/** A row of the student's own programme that fills a 71PE elective of the group (a GDTC (1)/(2) course of K27/K28). */
export type GraduationCourseRowExtras = { inPlaceOf?: string };

/** The note under a GDTC course that fills a 71PE elective of its group. */
export const IN_PLACE_OF_NOTE = "Được tính vào nhóm này thay cho một học phần giáo dục thể chất tự chọn";
export const OUTSIDE_STANDARD_TITLE = "Học phần đã đạt nhưng không thuộc tiêu chuẩn";
export const OUTSIDE_STANDARD_NOTE = "Các học phần này không được tính vào nhóm nào; hãy hỏi cố vấn học tập.";

/** The passed courses outside the standard as course views (no group; visibility only). */
export function outsideStandardViews(evaluation: (GraduationEvaluation & GraduationEvaluationExtras) | null): CourseView[] {
  return (evaluation?.outsideStandard ?? []).map((course, index) => ({
    key: `outside:${index}`, code: course.code, name: course.name, credits: course.credits, conditionOnly: false, groupId: "",
    groupTitle: OUTSIDE_STANDARD_TITLE, improvement: null, groupMet: false,
    row: {
      code: course.code, name: course.name, credits: course.credits, conditionOnly: false, groupId: "", state: course.state,
      inferred: false, attempts: 1, score10: course.score10, score4: course.score4, letter: course.letter, term: course.term,
    },
  }));
}

/** The score of a course on the GPA scale first, then the other scale and the letter. */
export function scoreParts(row: Pick<GraduationCourseRow, "state" | "score10" | "score4" | "letter">, scale: 4 | 10): { main: string; detail: string | null } | null {
  if (row.state === "exempt" || row.letter?.trim().toUpperCase() === "MT") return { main: "MT", detail: "Miễn thi" };
  const four = row.score4 === null ? null : `${formatNumber(row.score4)} / 4`;
  const ten = row.score10 === null ? null : `${formatNumber(row.score10)} / 10`;
  const [first, second] = scale === 4 ? [four, ten] : [ten, four];
  const main = first ?? second ?? row.letter;
  if (!main) return null;
  const detail = [first ? second : null, row.letter && main !== row.letter ? row.letter : null].filter(Boolean).join(" · ");
  return { main, detail: detail || null };
}

/* --------------------------------------------------------------- loading */

const LOAD_ERRORS: Record<string, string> = {
  account_unavailable: "Tài khoản của bạn hiện không dùng được tính năng này. Vui lòng liên hệ Khoa nếu cần hỗ trợ.",
  database_required: "Chưa kết nối được cơ sở dữ liệu. Vui lòng thử lại sau.",
};
/** The message for a failed GET /api/student/graduation. */
export function loadErrorMessage(status: number, code: string | null | undefined): string {
  if (status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  return LOAD_ERRORS[code ?? ""] ?? "Không thể tải kết quả xét tốt nghiệp. Vui lòng thử lại.";
}

// What a result stored by an older calculation version (comp-calc-vN) counts differently.
import type { AssessmentResult, PlanProgressResult } from "../../shared/competency-assessment-types";
import { physicalEducationNumber } from "../curriculum/student-plan-results";

/** comp-calc-v12 (2026-10-23): the overall pools every skill like a group score; earlier results averaged the groups. */
export function overallIsPooled(calcVersion: string | null | undefined): boolean {
  const version = Number(/^comp-calc-v(\d+)$/.exec(calcVersion ?? "")?.[1]);
  return !Number.isFinite(version) || version >= 12;
}

/**
 * comp-calc-v18 (2026-11-03): the thesis group follows one way, the one the system recommends (an internal rule, never
 * explained to the student since 2026-11-10); earlier results suggested the thesis first.
 */
export function thesisWayAdvised(calcVersion: string | null | undefined): boolean {
  const version = Number(/^comp-calc-v(\d+)$/.exec(calcVersion ?? "")?.[1]);
  return !Number.isFinite(version) || version >= 18;
}

/**
 * comp-calc-v23 (user 2026-11-10: the way the student chose for the thesis group wins): the note when the student placed a
 * course of the thesis group in Kế hoạch học kỳ that the stored result leaves out (API GET /latest thesisPlanOutdated), or
 * null. "Kế hoạch học kỳ của bạn có Đồ án Tốt nghiệp, nhưng kết quả này được tính trước lựa chọn đó. …"
 */
export function thesisPlanOutdatedText(result: Pick<AssessmentResult, "courses">, codes: readonly string[] | null | undefined): string | null {
  if (!codes?.length) return null;
  const names = new Map((result.courses ?? []).map((course) => [course.code.toUpperCase(), course.name]));
  const listed = [...new Set(codes.map((code) => names.get(code.toUpperCase()) ?? code))];
  const joined = listed.length > 1 ? `${listed.slice(0, -1).join(", ")} và ${listed.at(-1)}` : listed[0];
  return `Kế hoạch học kỳ của bạn có ${joined}, nhưng kết quả này được tính trước lựa chọn đó. Bấm “Đánh giá lại” để gợi ý học phần theo phương án bạn chọn.`;
}

/**
 * comp-calc-v19 (user 2026-11-04): "Chậm so với kế hoạch" counts only the terms before the one being studied (its own courses not
 * registered are its plan), never the credits of GDTC/GDQP, and an elective group's shortfall is in credits ("còn thiếu 6 TC";
 * a result stored before read its course count as "còn thiếu 1 TC"). Earlier results ask for Đánh giá lại.
 */
export function lateBeforeStudyTerm(calcVersion: string | null | undefined): boolean {
  const version = Number(/^comp-calc-v(\d+)$/.exec(calcVersion ?? "")?.[1]);
  return !Number.isFinite(version) || version >= 19;
}

/**
 * comp-calc-v21 (user 2026-11-10): a PE elective the CTĐT does not list fills its numbered GDTC course ("Giáo dục thể chất (1)",
 * ngành HTTT K29). A result stored before that has such a course not passed and PE electives outside the CTĐT, not failed, asks
 * for Đánh giá lại: the names of those electives, else null.
 */
export function physicalEducationOutdated(result: Pick<AssessmentResult, "meta" | "courses" | "transcript">): string[] | null {
  const version = Number(/^comp-calc-v(\d+)$/.exec(result.meta?.calcVersion ?? "")?.[1]);
  if (!Number.isFinite(version) || version >= 21) return null;
  const open = (result.courses ?? []).some((course) => physicalEducationNumber(course.name) !== null && course.state !== "passed" && course.state !== "exempt");
  const electives = (result.transcript?.notInCurriculum ?? []).filter((course) => /^71PE/i.test(course.code) && course.state !== "failed")
    .map((course) => course.name?.trim() || course.code);
  return open && electives.length ? electives : null;
}

/** comp-calc-v13 (2026-10-24): the plan progress counts from the term being studied; earlier results from the latest graded term. */
export function countsFromStudyTerm(calcVersion: string | null | undefined): boolean {
  const version = Number(/^comp-calc-v(\d+)$/.exec(calcVersion ?? "")?.[1]);
  return !Number.isFinite(version) || version >= 13;
}

/**
 * "Học kỳ tới: n học phần": the engine's count of courses since comp-calc-v17; a result stored before counted entries ("3 courses +
 * Chọn 2 trong 4" read 4), so it is counted here the same way: a course or GDTC slot 1, a choice the courses still to choose, a
 * credit choice its credits over its largest option.
 */
export function nextCourseCount(progress: Pick<PlanProgressResult, "next" | "nextCount">, calcVersion: string | null | undefined): number {
  const version = Number(/^comp-calc-v(\d+)$/.exec(calcVersion ?? "")?.[1]);
  if (!Number.isFinite(version) || version >= 17) return progress.nextCount;
  return progress.next.reduce((sum, entry) => sum + (entry.kind !== "choice" ? 1 : entry.unit === "course" ? entry.remaining
    : Math.max(1, Math.ceil(entry.remaining / Math.max(1, ...entry.options.map((option) => option.credits ?? 0))))), 0);
}

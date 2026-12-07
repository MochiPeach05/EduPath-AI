// "Lộ trình học tập" after Stellic (user 2026-10-24): the data of "Theo dõi tiến độ" (the requirements with every course's
// state, official or with the plan) and "Lên kế hoạch (thủ công)" (terms, the courses still needed, the checks while
// planning). Mirrors apps/api/src/study-plan. Pure. This file holds the requirements audit and the course list; the types
// are in study-plan-types.ts, the terms and the checks while planning in study-plan-courses.ts, the thesis group in
// study-plan-thesis.ts and the AI proposal in study-plan-proposal.ts.
import { formatVnDateTime } from "../../shared/display-format";
import { joinVi } from "../../shared/text";
import { courseList, formatNumber, isDone, needsPlanning, plannedTerms, termIndex, termLabel } from "./study-plan-courses";
import { followedThesisWay, thesisLeftOut, wayCodes } from "./study-plan-thesis";
import type { AiAdded, AiSuggestion, StudyPlanChoice, StudyPlanContext, StudyPlanCourse, StudyPlanData, StudyPlanUnmatched } from "./study-plan-types";

/**
 * The line under a GDTC course filled by a PE elective, what the student took (user 2026-11-10: the row simply shows the
 * course taken): "Đã học: Bóng chuyền (71PEVB10022)", "Đang học: Cờ vua (71PEKC10062)". Null for any other course.
 */
export function filledByText(course: Pick<StudyPlanCourse, "filledBy" | "state">): string | null {
  const taken = course.filledBy;
  if (!taken) return null;
  const name = taken.name.trim() && taken.name.trim() !== taken.code ? `${taken.name.trim()} (${taken.code})` : taken.code;
  return `${course.state === "in_progress" ? "Đang học" : "Đã học"}: ${name}`;
}

export const STUDY_PLAN_API = "/api/student/study-plan";

/* --------------------------------------------------------- requirements */

export type AuditView = "official" | "planned";
/** done: completed (✓ green); running: being studied (✓✓ yellow); planned: in the plan (✓ yellow); needed: still needed. */
export type AuditMark = "done" | "running" | "planned" | "needed";
/**
 * The mark of a whole group: done when met by results (passed or exempt courses: ✓ green); running when the courses
 * being studied make up the rest (✓✓); planned when the plan does (✓ yellow, Theo kế hoạch only); open while still
 * short (red count); unknown when the required amount is not known (?).
 */
export type GroupMark = "done" | "running" | "planned" | "open" | "unknown";
export type AuditRow = { course: StudyPlanCourse; mark: AuditMark; plannedTerm: string | null };
export type AuditGroup = {
  id: string; label: string; unit: "môn" | "TC"; required: number | null; kind: "mandatory" | "elective";
  /** Passed (done), being studied (running), and counted with running (and planned) courses in the view, in the group's unit. */
  done: number; running: number; counted: number;
  /** Still needed in the view (red number): courses, or credits for an elective group. */
  remaining: number | null;
  /** Met by results alone: a course being studied or planned never completes a group. */
  complete: boolean;
  mark: GroupMark;
  /** The training plan's "Chọn k trong n" sections the required courses come from (a CTĐT group without "(n TC)"). */
  planChoice: StudyPlanChoice | null;
  rows: AuditRow[];
};

const MARK_ORDER: Record<AuditMark, number> = { done: 0, running: 1, planned: 2, needed: 3 };

/**
 * What a CTĐT elective group asks for without a graduation standard: its "(n TC)"; else the courses the cohort's training
 * plan has the student choose in it ("Chọn 2 trong 6 HP…", the rule the AI roadmap counts by); else nothing known.
 */
export function electiveRequirement(group: StudyPlanContext["electiveGroups"][number]): { unit: "môn" | "TC"; required: number | null; planChoice: StudyPlanChoice | null } {
  if (group.requiredCredits !== null) return { unit: "TC", required: group.requiredCredits, planChoice: null };
  if (group.planChoice?.courses) return { unit: "môn", required: group.planChoice.courses, planChoice: group.planChoice };
  return { unit: "TC", required: null, planChoice: null };
}

/**
 * The requirements as Stellic's audit shows them: the graduation standard's groups (without one, the CTĐT's mandatory
 * courses and elective groups), each course with its mark. "official" counts what is done or registered; "planned" also
 * the courses of the plan, as Stellic's Planned view does. A group is complete only by results (✓ green); one the
 * courses being studied or planned would complete shows ✓✓ or a yellow ✓.
 */
export function auditGroups(context: StudyPlanContext, plan: StudyPlanData, view: AuditView): AuditGroup[] {
  const byCode = new Map(context.courses.map((course) => [course.code, course]));
  const placed = plannedTerms(plan);
  const markOf = (course: StudyPlanCourse): AuditMark => isDone(course.state) ? "done" : course.state === "in_progress" ? "running"
    : view === "planned" && placed.has(course.code) ? "planned" : "needed";
  const groups = context.graduation
    ? context.graduation.groups.map((group, index) => ({
      id: `g${index}`, label: group.label, unit: group.unit, required: group.required, kind: group.kind, codes: group.courseCodes, planChoice: null,
    }))
    : [
      { id: "mandatory", label: "Học phần bắt buộc", unit: "môn" as const, required: null, kind: "mandatory" as const, planChoice: null,
        codes: context.courses.filter((course) => course.applicable && course.kind === "mandatory").map((course) => course.code) },
      ...context.electiveGroups.map((group) => ({ id: group.code, label: `Nhóm tự chọn ${group.code}`, ...electiveRequirement(group),
        kind: "elective" as const, codes: group.courseCodes.filter((code) => byCode.get(code)?.applicable) })),
    ];
  return groups.map((group) => {
    const rows = group.codes.map((code) => byCode.get(code)).filter((course): course is StudyPlanCourse => Boolean(course))
      .map((course) => ({ course, mark: markOf(course), plannedTerm: placed.get(course.code) ?? null }))
      .sort((a, b) => MARK_ORDER[a.mark] - MARK_ORDER[b.mark] || a.course.code.localeCompare(b.course.code));
    const amount = (row: AuditRow) => (group.unit === "TC" ? row.course.credits : 1);
    const total = (marks: readonly AuditMark[]) => rows.filter((row) => marks.includes(row.mark)).reduce((sum, row) => sum + amount(row), 0);
    const done = total(["done"]), running = total(["running"]), counted = total(["done", "running", "planned"]);
    const required = group.required ?? (group.unit === "môn" ? rows.length : null);
    const remaining = required === null ? null : Math.max(0, required - counted);
    const complete = required !== null && done >= required;
    const mark: GroupMark = required === null ? "unknown" : complete ? "done" : done + running >= required ? "running" : counted >= required ? "planned" : "open";
    return {
      id: group.id, label: group.label, unit: group.unit, required, kind: group.kind, done, running, counted, remaining, complete, mark,
      planChoice: group.planChoice, rows,
    };
  });
}

/**
 * What a group's summary says next to its mark: "Đã đủ 6 TC", "Đã đạt 0/6 TC · phần còn lại đang học", "Đã đạt 3/6 TC ·
 * phần còn lại đã có trong kế hoạch", "2/4 môn · còn thiếu 2 môn", "Chưa rõ số tín chỉ yêu cầu · đã có 9 TC".
 */
export function groupCountText(group: Pick<AuditGroup, "unit" | "required" | "done" | "counted" | "remaining" | "mark">): string {
  const unit = group.unit === "TC" ? "TC" : "môn";
  const amount = (value: number) => `${formatNumber(value)} ${unit}`;
  if (group.mark === "unknown" || group.required === null) {
    return `Chưa rõ số ${group.unit === "TC" ? "tín chỉ" : "môn"} yêu cầu${group.counted ? ` · đã có ${amount(group.counted)}` : ""}`;
  }
  const required = group.required;
  if (group.mark === "done") return `Đã đủ ${amount(required)}${group.done > required ? ` (đã có ${amount(group.done)})` : ""}`;
  if (group.mark === "running") return `Đã đạt ${formatNumber(group.done)}/${amount(required)} · phần còn lại đang học`;
  if (group.mark === "planned") return `Đã đạt ${formatNumber(group.done)}/${amount(required)} · phần còn lại đã có trong kế hoạch`;
  return `${formatNumber(group.counted)}/${amount(required)} · còn thiếu ${amount(group.remaining ?? 0)}`;
}

/** "Số môn cần chọn theo kế hoạch đào tạo của khóa: Chọn 2 trong 6 HP… (HK2 · 2025–2026) và Chọn 1 trong 3 HP… (HK3 · 2025–2026)." */
export const planChoiceText = (choice: StudyPlanChoice) =>
  `Số môn cần chọn theo kế hoạch đào tạo của khóa: ${joinVi(choice.sections.map((section) => `${section.label} (${termLabel(section.termCode)})`))}.`;

/* ---------------------------------------------------------- course list */

export type PoolSection = { id: string; title: string; note: string | null; courses: StudyPlanCourse[] };
/**
 * Stellic's "Tentative list" (Danh sách chờ): applicable courses not done, not being studied and not planned. With a
 * graduation standard, its groups (mandatory first, then each elective group that still needs courses or credits), then
 * the CTĐT's other courses; without one, the CTĐT's mandatory courses and elective groups; then the improvements the AI
 * roadmap suggests (passed courses, never added for the student). Another specialty's courses are not listed (user
 * 2026-11-03: "không có đề xuất môn khác chuyên ngành nữa"): search still finds them, marked. An elective group already
 * satisfied is left out: its courses are no longer needed (search still finds them).
 */
export function poolSections(context: StudyPlanContext, plan: StudyPlanData, suggestions: readonly AiSuggestion[] = []): PoolSection[] {
  const placed = plannedTerms(plan);
  const open = (course: StudyPlanCourse) => needsPlanning(course) && !placed.has(course.code);
  // The thesis group (user 2026-11-03, 2026-11-10): its other courses are not offered, nor, once the student chose a way, the
  // other way; before that both ways are, the recommended one first. Search still finds every course, marked (thesisHint).
  const leftOut = thesisLeftOut(context, plan);
  const followed = context.thesis ? followedThesisWay(context, plan) : null;
  const first = new Set(context.thesis && followed ? wayCodes(context.thesis, followed) : []);
  const own = context.courses.filter((course) => course.applicable && open(course) && !leftOut.has(course.code))
    .sort((a, b) => Number(!first.has(a.code)) - Number(!first.has(b.code)));
  const used = new Set<string>();
  const sections: PoolSection[] = [];
  const credits = (codes: Iterable<string>, filter: (course: StudyPlanCourse) => boolean) => [...codes]
    .map((code) => context.courses.find((course) => course.code === code)).filter((course): course is StudyPlanCourse => Boolean(course && filter(course)))
    .reduce((sum, course) => sum + course.credits, 0);
  const standardMandatory = context.graduation?.groups.filter((group) => group.kind === "mandatory").flatMap((group) => group.courseCodes);
  const mandatory = own.filter((course) => (standardMandatory ? standardMandatory.includes(course.code) : course.kind === "mandatory"));
  mandatory.forEach((course) => used.add(course.code));
  sections.push({ id: "mandatory", title: "Bắt buộc", note: mandatory.length ? `Còn ${mandatory.length} môn` : null, courses: mandatory });
  const groups = context.graduation
    ? context.graduation.groups.filter((group) => group.kind === "elective").map((group) => ({ id: group.label, title: group.label, required: group.required, unit: group.unit, codes: group.courseCodes }))
    : context.electiveGroups.map((group) => {
      const { required, unit } = electiveRequirement(group);
      return { id: group.code, title: `Tự chọn ${group.code}`, required, unit, codes: group.courseCodes };
    });
  for (const group of groups) {
    const courses = own.filter((course) => group.codes.includes(course.code) && !used.has(course.code));
    courses.forEach((course) => used.add(course.code));
    const covered = (course: StudyPlanCourse) => !needsPlanning(course) || placed.has(course.code);
    const counted = group.unit === "TC" ? credits(group.codes, covered)
      : group.codes.filter((code) => { const item = context.courses.find((entry) => entry.code === code); return Boolean(item && covered(item)); }).length;
    if (!courses.length || (group.required !== null && counted >= group.required)) continue;
    const note = group.required === null ? null : `Cần thêm ${group.required - counted} ${group.unit === "TC" ? "TC" : "môn"}`;
    sections.push({ id: `group-${group.id}`, title: group.title, note, courses });
  }
  const rest = own.filter((course) => !used.has(course.code));
  if (rest.length) sections.push(context.graduation
    ? { id: "other-ctdt", title: "Học phần khác trong CTĐT", note: "Tiêu chuẩn xét tốt nghiệp không yêu cầu", courses: rest }
    : { id: "electives", title: "Tự chọn khác", note: null, courses: rest });
  const improve = suggestions.map((item) => context.courses.find((course) => course.code === item.code.toUpperCase()))
    .filter((course): course is StudyPlanCourse => Boolean(course && course.applicable && course.state === "passed" && !placed.has(course.code)));
  if (improve.length) sections.push({ id: "improve", title: "Gợi ý học cải thiện", note: "Lộ trình AI gợi ý, không bắt buộc", courses: improve });
  return sections.filter((section) => section.courses.length);
}

/** Courses of the CTĐT matching a search ("lập trình", "71ITSE"), accents ignored, not done and not being studied. */
export function searchCourses(context: Pick<StudyPlanContext, "courses">, query: string): StudyPlanCourse[] {
  const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return context.courses.filter((course) => needsPlanning(course) && words.every((word) => fold(`${course.code} ${course.name}`).includes(word))).slice(0, 30);
}

/* ---------------------------------------------------------------- labels */

/**
 * The colour of a course still needed (user 2026-10-30: "“Chưa học” tô đỏ cho cả những môn chưa tới kỳ. Màu đỏ nên để
 * dành cho Chưa đạt (F, VT)"): failed (F, VT, CT) is red; a mandatory course whose training-plan term (else CTĐT term)
 * is the current term or earlier is overdue (amber); anything else is not due yet (grey).
 */
export type NeededTone = "failed" | "overdue" | "upcoming";
export function neededTone(course: Pick<StudyPlanCourse, "state" | "kind" | "planTerm" | "standardTerm">, currentTerm: string): NeededTone {
  if (course.state === "failed") return "failed";
  const due = course.planTerm ?? course.standardTerm;
  return course.kind === "mandatory" && due !== null && termIndex(due) <= termIndex(currentTerm) ? "overdue" : "upcoming";
}

/**
 * What a row says next to its mark: the grade and term, "Đang học …", "Kế hoạch …", or why it is still needed and, with
 * the current term, whether its training-plan term has passed ("Trễ kế hoạch đào tạo") or is still ahead ("dự kiến …").
 */
export function auditNote(row: AuditRow, currentTerm?: string): string {
  const { course } = row;
  if (row.mark === "done") return [course.state === "exempt" ? "Miễn (MT)" : course.grade, course.takenTerm && termLabel(course.takenTerm)].filter(Boolean).join(" · ");
  if (row.mark === "running") return `Đang học${course.inProgressTerm ? ` · ${termLabel(course.inProgressTerm)}` : ""}`;
  if (row.mark === "planned") return `Kế hoạch${row.plannedTerm ? ` · ${termLabel(row.plannedTerm)}` : ""}`;
  const planned = row.plannedTerm ? ` · kế hoạch ${termLabel(row.plannedTerm)}` : "";
  if (course.state === "failed") return `Chưa đạt${course.grade ? ` (${course.grade})` : ""}${planned}`;
  const due = course.planTerm ?? course.standardTerm;
  if (currentTerm && due && neededTone(course, currentTerm) === "overdue") return `Trễ kế hoạch đào tạo (dự kiến ${termLabel(due)})${planned}`;
  return planned ? `Chưa học${planned}` : currentTerm && due ? `Chưa học · dự kiến ${termLabel(due)}` : "Chưa học";
}

/**
 * The note on a course of another specialty a requirement group lists: the specialty electives group counts it (API
 * crossSpecialtyCourses, user 2026-11-14). Only such courses are rows of a standard's group without applying to the student.
 */
export const otherSpecialtyRowNote = (specialtyName: string) => `Môn chuyên ngành ${specialtyName}: được tính vào nhóm này`;

export const unmatchedNote = (course: StudyPlanUnmatched) =>
  course.state === "in_progress" ? `Đang học${course.term ? ` · ${termLabel(course.term)}` : ""}`
    : [course.grade, course.term && termLabel(course.term)].filter(Boolean).join(" · ");

/** The note on what cleanAiAdded took out of the plan, naming each course; proposed: what it would take out ("Bỏ khỏi …"). */
export function aiCleanedText(context: Pick<StudyPlanContext, "courses">, codes: readonly string[], proposed = false): string {
  return `${proposed ? "Bỏ" : "Đã bỏ"} khỏi kế hoạch ${codes.length} học phần lộ trình AI thêm trước đây vì không phải môn còn thiếu của chuyên ngành bạn (môn khác chuyên ngành, hoặc môn đã đạt chỉ nên gợi ý học cải thiện): ${courseList(context, codes)}.`;
}

/** The note of "Kế hoạch học kỳ" on what the AI roadmap's proposal added, naming each course. */
export function aiAddedText(context: Pick<StudyPlanContext, "courses">, added: AiAdded): string {
  if (!added.codes.length) return `Các học phần lộ trình AI đề xuất (lộ trình soạn lúc ${formatVnDateTime(added.completedAt)}) đã có sẵn trong kế hoạch.`;
  return `Đã thêm ${added.codes.length} học phần do lộ trình AI đề xuất (lộ trình soạn lúc ${formatVnDateTime(added.completedAt)}): ${courseList(context, added.codes)}. `
    + `Các học phần được xếp từ ${termLabel(added.term)} trở đi, vào học kỳ mà kế hoạch đào tạo mở môn đó; bạn điều chỉnh tiếp bên dưới.`;
}

const ERROR_MESSAGES: Record<string, string> = {
  plan_changed: "Kế hoạch vừa được sửa ở một phiên khác. Hãy tải lại trang để xem bản mới nhất.",
  invalid_plan: "Kế hoạch chưa hợp lệ nên chưa được lưu. Hãy tải lại trang.",
  plan_too_large: "Kế hoạch quá lớn để lưu.",
  account_unavailable: "Tài khoản hiện không dùng được chức năng này.",
  authentication_required: "Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.",
  database_required: "Chưa kết nối được nơi lưu kế hoạch. Vui lòng thử lại sau.",
  invalid_origin: "Phiên thao tác không hợp lệ. Vui lòng tải lại trang.",
};
export const planErrorMessage = (code: string | undefined) => ERROR_MESSAGES[code ?? ""] ?? "Không xử lý được yêu cầu. Vui lòng thử lại.";

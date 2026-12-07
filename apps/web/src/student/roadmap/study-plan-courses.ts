// Terms and courses of Kế hoạch học kỳ: term arithmetic, where the plan puts each course, a term's credits, the checks while planning and moving a course.
import { termName } from "../../shared/display-format";
import { joinVi } from "../../shared/text";
import type { CourseState, StudyPlanClass, StudyPlanContext, StudyPlanCourse, StudyPlanData } from "./study-plan-types";

export const MAX_TERMS = 15;

/* ------------------------------------------------------------------ terms */

export const termIndex = (code: string) => Number(code.slice(2, 4)) * 3 + Number(code.slice(4)) - 1;
export function nextTerm(code: string): string {
  const year = Number(code.slice(2, 4)), semester = Number(code.slice(4));
  return semester < 3 ? `HK${code.slice(2, 4)}${semester + 1}` : `HK${String((year + 1) % 100).padStart(2, "0")}1`;
}
/** "HK262" → "HK2 2026–2027", as every student page writes a term (user 2026-10-30). */
export const termLabel = (code: string): string => termName(code);

/** The terms the planner shows when nothing is saved: the running term to the end of the CTĐT, at least three. */
export function defaultTerms(context: Pick<StudyPlanContext, "currentTerm" | "standardTerms">): string[] {
  const last = context.standardTerms.at(-1);
  const terms = [context.currentTerm];
  while (terms.length < MAX_TERMS && (terms.length < 3 || (last && termIndex(terms.at(-1)!) < termIndex(last)))) terms.push(nextTerm(terms.at(-1)!));
  return terms;
}

/** The saved plan with the default terms the planner always shows (empty ones), oldest first. */
export function withTerms(context: Pick<StudyPlanContext, "currentTerm" | "standardTerms">, data: StudyPlanData | null): StudyPlanData {
  const terms = new Map((data?.terms ?? []).map((term) => [term.code, term]));
  for (const code of defaultTerms(context)) if (!terms.has(code)) terms.set(code, { code, courses: [] });
  return {
    schemaVersion: 1, roadmapId: data?.roadmapId ?? null, aiAdded: data?.aiAdded ?? null, ...(data?.kept?.length ? { kept: data.kept } : {}),
    terms: [...terms.values()].sort((a, b) => termIndex(a.code) - termIndex(b.code)),
  };
}

/** The courses the student kept when the page proposed to take them out (upper-case codes). */
export const keptCodes = (plan: StudyPlanData) => new Set((plan.kept ?? []).map((code) => code.toUpperCase()));

/* ---------------------------------------------------------------- courses */

export const isDone = (state: CourseState) => state === "passed" || state === "exempt";
/** Still to plan: not done and not being studied. */
export const needsPlanning = (course: Pick<StudyPlanCourse, "state">) => !isDone(course.state) && course.state !== "in_progress";
/** Term of each planned course (upper-case code). */
export const plannedTerms = (plan: StudyPlanData) =>
  new Map(plan.terms.flatMap((term) => term.courses.map((course) => [course.code.toUpperCase(), term.code] as const)));

/** Courses being studied in a term according to the transcript (shown locked in that column). */
export const runningIn = (context: Pick<StudyPlanContext, "courses">, term: string) =>
  context.courses.filter((course) => course.state === "in_progress" && course.inProgressTerm === term);

/** conditional: the part of credits from GDTC/GDQP (môn điều kiện). */
export type TermLoad = { credits: number; conditional: number };
/**
 * Credits of a term (planned + being studied). GDTC/GDQP count too (user 2026-10-24: a Futsal course of TC102 must raise
 * the term's total): they stay out of accumulated credits but are registered and studied that term. The page says the
 * credits only (user 2026-11-10: "xóa mấy cái thông báo này luôn nha chỉ cần ghi số tín chỉ đăng ký ở kì đó thôi"): no
 * minimum or maximum per term is shown any more; the API keeps the limits (context.limits) for the AI roadmap.
 */
export function termLoad(context: Pick<StudyPlanContext, "courses">, plan: StudyPlanData, term: string): TermLoad {
  const byCode = new Map(context.courses.map((course) => [course.code, course]));
  const placed = plannedTerms(plan);
  const courses = [...(plan.terms.find((item) => item.code === term)?.courses.map((course) => byCode.get(course.code.toUpperCase()))
    .filter((course): course is StudyPlanCourse => Boolean(course)) ?? []),
    ...runningIn(context, term).filter((course) => !placed.has(course.code))];
  const credits = courses.reduce((sum, course) => sum + course.credits, 0);
  const conditional = courses.reduce((sum, course) => sum + (course.conditional ? course.credits : 0), 0);
  return { credits, conditional };
}

/** "12 TC", "0 TC": the credits of a term, nothing more (user 2026-11-10). */
export const termLoadText = (load: Pick<TermLoad, "credits">) => `${formatNumber(load.credits)} TC`;

/**
 * The codes of a course's relation (tiên quyết, học trước) that apply: for a course of the student's program, never
 * another specialty's course (the CTĐT can list every specialty's, "SV chuyên ngành CNPM … SV chuyên ngành CNDL …"; the
 * API leaves them out too, study-plan/context.ts). Another specialty's course keeps all of its own.
 */
export function ownRelations(course: Pick<StudyPlanCourse, "applicable">, codes: readonly string[], byCode: ReadonlyMap<string, Pick<StudyPlanCourse, "applicable">>): string[] {
  return course.applicable ? codes.filter((code) => byCode.get(code)?.applicable !== false) : [...codes];
}

/** notOffered: "semester" when no training plan opens the course in that semester, "term" when none opens it in that very term. */
export type PlanIssue = { prerequisites: string[]; prior: string[]; notOffered: "semester" | "term" | null };
/**
 * Checks of each planned course (Stellic flags missing prerequisites and courses not offered that term):
 * - tiên quyết: passed (or being studied) before the course's term, or planned in an earlier term;
 * - học trước: studied at least once (any result) before the course's term, or planned in an earlier term (Cờ vua
 *   nâng cao after Cờ vua, user 2026-11-04: "phải học xong cờ vua mới cho đk"; one being studied counts from the next term);
 * - not offered: no training plan opens the course in that semester ("semester"), or, up to the last term the plans
 *   cover, none opens it in that very term although some open it in that semester of other years ("term").
 * Codes outside the CTĐT are not checked, nor another specialty's courses for a course of the student's program (ownRelations).
 */
export function planIssues(context: Pick<StudyPlanContext, "courses" | "offeringUntil">, plan: StudyPlanData): Map<string, PlanIssue> {
  const byCode = new Map(context.courses.map((course) => [course.code, course]));
  const placed = plannedTerms(plan);
  const issues = new Map<string, PlanIssue>();
  for (const term of plan.terms) for (const item of term.courses) {
    const course = byCode.get(item.code.toUpperCase());
    if (!course) continue;
    const earlier = (code: string) => { const at = placed.get(code); return at !== undefined && termIndex(at) < termIndex(term.code); };
    const running = (code: string) => { const other = byCode.get(code); return other?.state === "in_progress" && (!other.inProgressTerm || termIndex(other.inProgressTerm) < termIndex(term.code)); };
    const prerequisites = ownRelations(course, course.prerequisites, byCode)
      .filter((code) => byCode.has(code) && !isDone(byCode.get(code)!.state) && !running(code) && !earlier(code));
    const studied = (code: string) => { const state = byCode.get(code)!.state; return state === "in_progress" ? running(code) : state !== "not_taken"; };
    const prior = ownRelations(course, course.prior, byCode).filter((code) => byCode.has(code) && !studied(code) && !earlier(code));
    const offer = offering(course, term.code, context.offeringUntil);
    const notOffered = offer === "ok" ? null : offer;
    if (prerequisites.length || prior.length || notOffered) issues.set(course.code, { prerequisites, prior, notOffered });
  }
  return issues;
}

/**
 * Whether the training plans open a course in a term: "ok" when one opens it then, or nothing is known about its terms;
 * "semester" when none opens it in that semester of any year; "term" when, up to the last term the plans cover, none
 * opens it in that very term. Past that term the semester decides (a course of HK2 is opened in HK2).
 */
export function offering(course: Pick<StudyPlanCourse, "offeredTerms" | "everyTerm">, term: string, offeringUntil: string | null): "ok" | "semester" | "term" {
  // English opens every term (user 2026-11-04: "môn anh văn kì nào cũng mở nhé"; the API's opensEveryTerm).
  if (course.everyTerm || !course.offeredTerms.length || course.offeredTerms.includes(term)) return "ok";
  if (!course.offeredTerms.some((offered) => offered.endsWith(term.slice(4)))) return "semester";
  return offeringUntil && termIndex(term) <= termIndex(offeringUntil) ? "term" : "ok";
}

/** "HK1, HK2": the semesters the training plans open a course in. */
export const offeredSemesters = (course: Pick<StudyPlanCourse, "offeredTerms" | "everyTerm">) =>
  course.everyTerm ? "mọi học kỳ" : [...new Set(course.offeredTerms.map((term) => `HK${term.slice(4)}`))].sort().join(", ");

/**
 * The other cohorts' classes of a course in a term (user 2026-11-08: "những môn học rớt, học lại, cải thiện, trễ kế hoạch
 * đều là học lại chung với các khóa sau ghi rõ lớp học đấy thuộc khóa nào trong ctdt hoặc file kế hoạch"): "lớp khóa K30,
 * K31 (theo kế hoạch đào tạo)", "lớp khóa K32 (theo CTĐT)". Null when the student's own cohort studies it then (the
 * student's own class) or no cohort does. The student's major's classes, else another major's ("K30 HTTT").
 */
export function classesText(course: Pick<StudyPlanCourse, "classes">, term: string, ownCohort: string | null | undefined): string | null {
  const all = (course.classes ?? []).filter((item) => item.term === term);
  if (!all.length || all.some((item) => item.cohort === ownCohort && !item.major)) return null;
  const own = all.filter((item) => !item.major);
  const shown = own.length ? own : all;
  const names = (source: StudyPlanClass["source"]) =>
    [...new Set(shown.filter((item) => item.source === source).map((item) => (item.major ? `${item.cohort} ${item.major}` : item.cohort)))];
  const parts = ([["plan", "theo kế hoạch đào tạo"], ["curriculum", "theo CTĐT"]] as const)
    .map(([source, label]) => [names(source), label] as const).filter(([list]) => list.length).map(([list, label]) => `${list.join(", ")} (${label})`);
  return `lớp khóa ${parts.join(", ")}`;
}

/**
 * Whether the training plans open a course in the term after the current one, and in which semester they usually do
 * (user 2026-11-03: "ghi rõ kì sau mở hay không và thường mở ở học kì nào"): "Kỳ sau (HK2 2026–2027): có mở · thường mở
 * HK2". Every cohort's plan counts (a course one cohort studies next term is opened then); past the last term the plans
 * cover, the semester decides ("có thể mở").
 */
export function nextTermOffer(course: Pick<StudyPlanCourse, "offeredTerms" | "everyTerm" | "classes">,
  context: Pick<StudyPlanContext, "currentTerm" | "offeringUntil"> & Partial<Pick<StudyPlanContext, "cohortCode">>,
  options: { classes?: boolean } = {}): { tone: "ok" | "warn" | "unknown"; text: string } {
  const next = nextTerm(context.currentTerm);
  // The other cohorts' class it would be studied in (classesText, user 2026-11-08), unless the caller names it apart.
  const joined = options.classes === false ? null : classesText(course, next, context.cohortCode);
  const open = (word: string) => `${word}${joined ? `, học cùng ${joined}` : ""}`;
  if (course.everyTerm) return { tone: "ok", text: `Kỳ sau (${termLabel(next)}): ${open("có mở")} · mở mọi học kỳ` };
  if (!course.offeredTerms.length) return { tone: "unknown", text: "Chưa có kế hoạch đào tạo nào xếp lịch mở môn này" };
  const lead = `Kỳ sau (${termLabel(next)})`, usual = `thường mở ${offeredSemesters(course)}`;
  if (course.offeredTerms.includes(next)) return { tone: "ok", text: `${lead}: ${open("có mở")} · ${usual}` };
  if (offering(course, next, context.offeringUntil) === "ok") return { tone: "ok", text: `${lead}: có thể mở · ${usual}` };
  return { tone: "warn", text: `${lead}: không mở theo kế hoạch đào tạo · ${usual}` };
}

/**
 * A copy of the plan with a course moved to a term (null: back to the list), creating the term when needed. A course
 * taken out is no longer kept (kept): planned again later, it is like any other.
 */
export function moveCourse(plan: StudyPlanData, code: string, to: string | null): StudyPlanData {
  const key = code.toUpperCase();
  const terms = plan.terms.map((term) => ({ ...term, courses: term.courses.filter((course) => course.code.toUpperCase() !== key) }));
  if (to) {
    const target = terms.find((term) => term.code === to);
    if (target) target.courses.push({ code: key });
    else terms.push({ code: to, courses: [{ code: key }] });
  }
  const kept = !to && plan.kept ? { kept: plan.kept.filter((item) => item.toUpperCase() !== key) } : {};
  return { ...plan, ...kept, terms: terms.sort((a, b) => termIndex(a.code) - termIndex(b.code)) };
}

/**
 * Credits done, being studied and planned, against the required total (accumulated credits: GDTC/GDQP left out). Planned
 * counts only courses of the student's program; plannedOther, the planned courses of another specialty (they count
 * toward nothing, as Học phần không được tính).
 */
export function creditProgress(context: Pick<StudyPlanContext, "courses" | "curriculum" | "graduation">, plan: StudyPlanData) {
  const placed = plannedTerms(plan);
  const sum = (filter: (course: StudyPlanCourse) => boolean) => context.courses.filter((course) => !course.conditional && filter(course))
    .reduce((total, course) => total + course.credits, 0);
  const inPlan = (course: StudyPlanCourse) => placed.has(course.code) && needsPlanning(course);
  const done = context.graduation?.credits?.completed ?? sum((course) => isDone(course.state));
  return {
    done,
    running: sum((course) => course.state === "in_progress"),
    planned: sum((course) => course.applicable && inPlan(course)),
    plannedOther: sum((course) => !course.applicable && inPlan(course)),
    total: context.graduation?.credits?.required ?? context.curriculum?.totalCredits ?? null,
  };
}

export const formatNumber = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** "Đồ án thực tập (71ITIN40304), Chuyên đề Tốt nghiệp 1 (71ITGR40203) và …": the courses by name and code. */
export function courseList(context: Pick<StudyPlanContext, "courses">, codes: readonly string[]): string {
  const names = new Map(context.courses.map((course) => [course.code, course.name]));
  return joinVi(codes.map((code) => (names.has(code.toUpperCase()) ? `${names.get(code.toUpperCase())} (${code})` : code)));
}

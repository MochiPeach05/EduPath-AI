// The progress block of Tổng quan: the training plan term by term against the student's courses, and the credit totals.
import { passedCurriculumElectives } from "../competency-assessment/graduation.js";
import { courseKey, isConditionOnly } from "../competency-assessment/course-state.js";
import { choiceCreditRange, choiceLabel, choiceRule, physicalEducationSlot } from "../competency-assessment/plan-progress.js";
import type { AssessmentResult, CourseFact, PlanProgressResult } from "../competency-assessment/types.js";
import type { PlanData } from "../plans/model.js";
import { termName } from "../term-name.js";
import { termRef } from "./overview-terms.js";
import type { OverviewCourseState, OverviewProgress, OverviewProgressTerm, OverviewRunningCourse, OverviewTermCourse } from "./types.js";

export type Engine = Omit<AssessmentResult, "history">;

/* ------------------------------------------------------------------------ */
/* Progress against the training plan */

const scoreText = (value: number) => value.toFixed(1).replace(".", ",");

/**
 * One course of a plan term as the page prints it; a failed option of a choice says what is left instead of "cần học lại".
 * A failed course says only what to do (user 2026-10-30: "Không cần ghi rõ ✗ VT (vắng thi), cần học lại ghi cần học lại
 * được rồi"); its grade stays on the transcript page. A course not taken is late only in a term before the one being studied
 * (comp-calc-v19, user 2026-11-04); in the term being studied it is that term's plan, "chưa đăng ký".
 */
export function courseRow(course: CourseFact, term: string, studyTerm: string | null, failedNote = "cần học lại"): OverviewTermCourse {
  const base = { code: course.code, name: course.name, credits: course.credits };
  const letter = course.letter?.trim().toUpperCase() || null;
  switch (course.state) {
    case "passed": return { ...base, state: "passed", detail: letter ?? (course.score10 !== null ? scoreText(course.score10) : "Đạt") };
    case "exempt": return { ...base, state: "passed", detail: "MT (miễn)" };
    case "graded_unknown": return { ...base, state: "passed", detail: "chưa rõ kết quả, đối chiếu bảng điểm" };
    case "in_progress": return { ...base, state: "running", detail: course.attempts > 1 ? "đang học lại" : "đang học" };
    case "failed": return { ...base, state: "failed", detail: failedNote };
    default:
      if (studyTerm !== null && term < studyTerm) return { ...base, state: "late", detail: "chưa học, trễ so với kế hoạch" };
      return { ...base, state: "planned", detail: term === studyTerm ? "chưa đăng ký" : "dự kiến" };
  }
}

type PlanView = { terms: OverviewProgressTerm[]; late: { code: string; name: string; term: string; credits: number }[] };

/** A plan row of a condition-only (*) course: a GDTC/GDQP code (K26–K28 DGT/DQP too), a BBKTL type or "(*)" in its name. */
export const CONDITION_PLAN_CODE = /^(?:71NAD|71PE|DQP|DGT)/i;
const conditionPlanRow = (row: { code: string; name: string; type: string }) =>
  CONDITION_PLAN_CODE.test(row.code.trim()) || row.type.trim().toUpperCase() === "BBKTL" || /\(\s*\*\s*\)/.test(row.name);

/**
 * "Tín chỉ học kỳ theo kế hoạch" exactly as Kế hoạch đào tạo prints it (apps/web/src/student/curriculum/StudentPlans.tsx termCreditsText and
 * student-plan-results.ts planTermCredits): the plan's own figure of the term, else the credits of the rows every student
 * takes (outside the term's choice, specialty and note sections, condition-only rows left out). null when the plan has no
 * figure and the term also offers rows to choose (the plan page then says the sum leaves them out) or a row has no credits.
 */
export function planTermCredits(plan: Pick<PlanData, "items" | "sections" | "terms">, termCode: string): number | null {
  const own = plan.terms.find((term) => term.code === termCode)?.sourceCredits;
  if (own !== null && own !== undefined && Number.isFinite(own)) return own;
  const sectionIds = new Set(plan.sections.map((section) => section.id));
  const counted = plan.items.filter((item) => item.termCode === termCode && !conditionPlanRow(item));
  const optional = (item: PlanData["items"][number]) => Boolean(item.sectionId) && sectionIds.has(item.sectionId);
  const core = counted.filter((item) => !optional(item));
  if (!core.length || core.some((item) => item.credits === null) || counted.some(optional)) return null;
  return core.reduce((sum, item) => sum + item.credits!, 0);
}

/**
 * What the plan view adds to the terms: the engine's progress (its credit groups), the courses registered this term, the
 * thesis group's courses off the advised way (excludedThesisReplacements) and the elective groups Xét tốt nghiệp passes.
 */
export type PlanViewExtras = {
  progress?: Pick<PlanProgressResult, "late" | "current" | "next" | "nextTerm"> | null;
  running?: readonly Omit<OverviewRunningCourse, "skills">[];
  excluded?: ReadonlySet<string>;
  doneGroups?: ReadonlySet<string>;
};
const GROUP_LABEL = /^Nhóm tự chọn (\S+):/;

/**
 * The training plan term by term for the student's specialty, with the rules of the plan progress (plan-progress.ts):
 * courses outside the curriculum, of another specialty, GDTC slots and condition-only courses are left out; a "Chọn k
 * trong n" section lists the options taken, plus what is still to choose; an elective outside such a section is listed once
 * taken, and its group, while short, as the engine's credit choice ("Nhóm tự chọn TC406: chọn 6 tín chỉ") in the term the
 * engine puts it; sections that never count ("Không tính vào tích lũy") are skipped. Since comp-calc-v19 (user 2026-11-04):
 * - plannedCredits is the term's figure on Kế hoạch đào tạo (planTermCredits; Tổng quan said 14, 17 and 0 where that page
 *   said 17, 11 and 6), else, when that page has none, the student's own: the term's courses, the options chosen in its
 *   choices (the cheapest still open for the rest) and the engine's credit groups of the term;
 * - a course is late only in a term before the one being studied; the term being studied lists, besides its plan ("chưa đăng
 *   ký"), every course registered in it (condition-only ones left out), so its runningCredits are "Đang học";
 * - lateCredits of a term: what of it is late or failed, the "còn nợ" of its chip.
 */
export function planTermsView(plan: Pick<PlanData, "items" | "sections" | "terms">, courses: readonly CourseFact[], studyTerm: string | null, extras: PlanViewExtras = {}): PlanView {
  const byCode = new Map(courses.map((course) => [courseKey(course.code), course]));
  const sections = new Map(plan.sections.map((section) => [section.id, section]));
  const items = [...plan.items].sort((a, b) => (a.termCode < b.termCode ? -1 : a.termCode > b.termCode ? 1 : a.position - b.position));
  type Slot = { label: string; need: number; options: CourseFact[] };
  const plain = new Map<string, CourseFact[]>();
  const slots = new Map<string, Map<string, Slot>>();
  // Electives outside a "Chọn k" section not taken yet (TC406's courses): their group is the engine's credit choice; a term
  // the engine says nothing of (after the next one) lists them as the plan does, the thesis way not advised left out.
  const alternatives = new Map<string, CourseFact[]>();
  const seen = new Set<string>();
  for (const item of items) {
    if (physicalEducationSlot(item.name) !== null) continue;
    const course = byCode.get(courseKey(item.code));
    if (!course || !course.applicable || course.conditionOnly) continue;
    const section = item.sectionId ? sections.get(item.sectionId) : undefined;
    const rule = section ? choiceRule(section.label) : null;
    if (section && rule?.choice && rule.informational) continue;
    if (section && rule?.choice && rule.k !== null) {
      const termSlots = slots.get(item.termCode) ?? new Map<string, Slot>();
      const slot = termSlots.get(section.id) ?? { label: section.label, need: rule.k, options: [] };
      if (!slot.options.some((option) => option.code === course.code)) slot.options.push(course);
      termSlots.set(section.id, slot);
      slots.set(item.termCode, termSlots);
      continue;
    }
    if (course.electiveGroup !== null && course.state === "not_taken") {
      if (!extras.excluded?.has(course.code) && !extras.doneGroups?.has(course.electiveGroup)
        && !(alternatives.get(item.termCode) ?? []).some((option) => option.code === course.code)) {
        alternatives.set(item.termCode, [...(alternatives.get(item.termCode) ?? []), course]);
      }
      continue;
    }
    if (seen.has(course.code)) continue;
    seen.add(course.code);
    plain.set(item.termCode, [...(plain.get(item.termCode) ?? []), course]);
  }

  const termCodes = [...new Set([...plan.terms.map((term) => term.code), ...items.map((item) => item.termCode)])].sort();
  const late: PlanView["late"] = [];
  const passedLike = (course: CourseFact) => course.state === "passed" || course.state === "exempt" || course.state === "graded_unknown";
  const before = (term: string) => studyTerm !== null && term < studyTerm;

  // The engine's credit groups still short ("Nhóm tự chọn TC406: chọn 6 tín chỉ"), in the term it puts them: late, the term
  // being studied (its plan, comp-calc-v19) and the next term. A group of condition-only courses is left out like them.
  const progress = extras.progress ?? null;
  const conditionGroup = (options: readonly { code: string }[]) => options.length > 0 && options.every((option) => byCode.get(courseKey(option.code))?.conditionOnly === true);
  const groupRows = new Map<string, OverviewTermCourse[]>();
  /** Terms whose groups the engine covers: their courses not taken are not listed one by one. */
  const coveredGroups = new Map<string, Set<string>>();
  const addGroup = (term: string | null, label: string, credits: number, state: OverviewCourseState, detail: string) => {
    if (!term || credits <= 0) return;
    groupRows.set(term, [...(groupRows.get(term) ?? []), { code: "", name: label, credits, state, detail }]);
    const code = GROUP_LABEL.exec(label)?.[1];
    if (code) coveredGroups.set(term, new Set([...(coveredGroups.get(term) ?? []), code]));
  };
  for (const entry of progress?.late ?? []) {
    if (entry.kind === "choice" && entry.unit === "credit" && !conditionGroup(entry.options)) addGroup(entry.termCode, entry.label, entry.missingCredits, "late", "chưa chọn đủ, trễ so với kế hoạch");
  }
  for (const entry of progress?.current ?? []) {
    if (entry.kind === "choice" && entry.unit === "credit" && !conditionGroup(entry.options)) addGroup(entry.termCode, entry.label, entry.missingCredits, "planned", "chưa đăng ký");
  }
  for (const entry of progress?.next ?? []) {
    if (entry.kind === "choice" && entry.unit === "credit" && !conditionGroup(entry.options)) addGroup(progress?.nextTerm ?? null, entry.label, entry.remaining, "planned", "chọn trong các môn của nhóm");
  }
  // Every course registered in the term being studied, condition-only ones left out like everywhere in this view.
  const registered = (extras.running ?? []).filter((course) => !course.conditionOnly);

  // As the plan progress allocates them (plan-progress.ts): one course fills one choice only, earliest first; a course the
  // plan also lists on its own still fills a choice, but is not listed or counted twice. A failed option is listed in its
  // first choice only. Then, as the engine does (comp-calc-v20, user 2026-11-05: "người ta học đúng kế hoạch mà"), a choice
  // still short takes the passed or running courses of its CTĐT elective group that no choice used (taken in another term),
  // earliest choice first; and a choice of a group Xét tốt nghiệp already passes is met.
  const allocated = new Set<string>();
  const failedListed = new Set<string>();
  type Fill = { need: number; passed: CourseFact[]; running: CourseFact[]; failedOwn: CourseFact[]; others: CourseFact[]; groups: Set<string> };
  const fills = new Map<Slot, Fill>();
  for (const term of termCodes) for (const slot of slots.get(term)?.values() ?? []) {
    const usable = slot.options.filter((option) => option.state !== "not_taken" && !allocated.has(option.code));
    const elsewhere = usable.filter((option) => seen.has(option.code) && (passedLike(option) || option.state === "in_progress"))
      .slice(0, Math.min(slot.need, Math.max(slot.options.length, 1)));
    for (const option of elsewhere) allocated.add(option.code);
    const need = Math.max(0, Math.min(slot.need, Math.max(slot.options.length, 1)) - elsewhere.length);
    const own = usable.filter((option) => !seen.has(option.code));
    const passed = own.filter(passedLike).slice(0, need);
    const running = own.filter((option) => option.state === "in_progress").slice(0, need - passed.length);
    for (const option of [...passed, ...running]) allocated.add(option.code);
    const failedOwn = own.filter((option) => option.state === "failed" && !failedListed.has(option.code));
    for (const option of failedOwn) failedListed.add(option.code);
    const groups = new Set(slot.options.map((option) => option.electiveGroup).filter((group): group is string => Boolean(group)));
    fills.set(slot, { need, passed, running, failedOwn, others: [], groups });
  }
  for (const term of termCodes) for (const slot of slots.get(term)?.values() ?? []) {
    const fill = fills.get(slot)!;
    let short = fill.need - fill.passed.length - fill.running.length;
    if (short <= 0 || !fill.groups.size) continue;
    const candidates = [...byCode.values()].filter((course) => course.applicable && !course.conditionOnly && course.electiveGroup !== null
      && fill.groups.has(course.electiveGroup) && !allocated.has(course.code) && !seen.has(course.code))
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    for (const course of [...candidates.filter(passedLike), ...candidates.filter((course) => course.state === "in_progress")]) {
      if (short <= 0) break;
      allocated.add(course.code);
      fill.others.push(course);
      short--;
    }
  }
  const terms = termCodes.map((term): OverviewProgressTerm => {
    const rows = (plain.get(term) ?? []).map((course) => courseRow(course, term, studyTerm));
    let ownCredits = rows.reduce((sum, row) => sum + row.credits, 0);
    let passedCredits = rows.filter((row) => row.state === "passed").reduce((sum, row) => sum + row.credits, 0);
    let lateCredits = before(term) ? rows.filter((row) => row.state === "late" || row.state === "failed").reduce((sum, row) => sum + row.credits, 0) : 0;
    let complete = rows.every((row) => row.state === "passed");
    for (const row of rows) if (row.state === "late") late.push({ code: row.code, name: row.name, term, credits: row.credits });
    for (const slot of slots.get(term)?.values() ?? []) {
      const { need, passed: ownPassed, running: ownRunning, failedOwn, others, groups } = fills.get(slot)!;
      const passed = [...ownPassed, ...others.filter(passedLike)];
      const running = [...ownRunning, ...others.filter((option) => option.state === "in_progress")];
      const short = need - passed.length - running.length;
      // A group Xét tốt nghiệp already passes needs no more of its courses (comp-calc-v20).
      const met = short > 0 && groups.size > 0 && [...groups].every((group) => extras.doneGroups?.has(group) === true);
      const missing = met ? 0 : short;
      // Any option fills the choice, so a failed one need not be retaken.
      const failedNote = missing > 0 ? "học lại hoặc chọn môn khác" : "đã chọn môn khác";
      // A course of the group taken in another term says where.
      const otherRow = (course: CourseFact) => {
        const row = courseRow(course, term, studyTerm);
        return course.term && course.term !== term ? { ...row, detail: `${row.detail} · học ở ${termName(course.term)}` } : row;
      };
      rows.push(...[...ownPassed, ...ownRunning].map((option) => courseRow(option, term, studyTerm)), ...others.map(otherRow),
        ...failedOwn.map((option) => courseRow(option, term, studyTerm, failedNote)));
      // The courses chosen, and for the ones still to choose the cheapest options still open, as the engine counts them.
      const missingCredits = missing > 0 ? choiceCreditRange(slot.options.filter((option) => !allocated.has(option.code)), missing).low : 0;
      ownCredits += [...passed, ...running].reduce((sum, option) => sum + option.credits, 0) + missingCredits;
      passedCredits += passed.reduce((sum, option) => sum + option.credits, 0);
      if (passed.length < need && !met) complete = false;
      if (missing > 0) {
        const credits = missingCredits;
        rows.push({
          code: "", name: choiceLabel(slot.label, slot.need, slot.options.length), credits,
          ...(before(term) ? { state: "late" as const, detail: "chưa chọn, trễ so với kế hoạch" }
            : term === studyTerm ? { state: "planned" as const, detail: "chưa chọn" } : { state: "planned" as const, detail: "chọn trong các môn của nhóm" }),
        });
        if (before(term)) lateCredits += credits;
      }
    }
    for (const row of groupRows.get(term) ?? []) {
      rows.push(row);
      ownCredits += row.credits;
      complete = false;
      if (row.state === "late") lateCredits += row.credits;
    }
    // A term after the one being studied: the group's courses the plan puts there, when the engine says nothing of it.
    if (studyTerm !== null && term > studyTerm) {
      for (const course of alternatives.get(term) ?? []) {
        if (course.electiveGroup && coveredGroups.get(term)?.has(course.electiveGroup)) continue;
        rows.push({ code: course.code, name: course.name, credits: course.credits, state: "planned", detail: `dự kiến · tự chọn ${course.electiveGroup}` });
      }
    }
    if (term === studyTerm) {
      for (const course of registered) {
        if (rows.some((row) => row.code && courseKey(row.code) === courseKey(course.code))) continue;
        const planned = byCode.get(courseKey(course.code))?.plannedTerm ?? null;
        rows.push({
          code: course.code, name: course.name, credits: course.credits, state: "running",
          detail: `${course.retake ? "đang học lại" : "đang học"}${planned && planned !== term ? ` · kế hoạch ${termName(planned)}` : ""}`,
        });
      }
    }
    const runningCredits = rows.filter((row) => row.state === "running").reduce((sum, row) => sum + row.credits, 0);
    const state = studyTerm === null ? "planned" : term < studyTerm ? (complete ? "done" : "late") : term === studyTerm ? "running" : "planned";
    return { term: termRef(term), state, passedCredits, plannedCredits: planTermCredits(plan, term) ?? ownCredits, lateCredits, runningCredits, courses: rows };
  });
  return { terms, late };
}

/**
 * The courses registered without grades, in the term being studied (in the CTĐT or not); conditionOnly: a GDTC/GDQP course
 * (the engine's flag, else the condition codes or a GDTC/GDQP code), listed but counted in no credit total (comp-calc-v19).
 */
export function registeredCourses(engine: Engine, conditionCodes: ReadonlySet<string> = new Set()): Omit<OverviewRunningCourse, "skills">[] {
  const condition = (code: string) => isConditionOnly(code, conditionCodes) || CONDITION_PLAN_CODE.test(code.trim());
  // A GDTC course filled by a PE elective being studied (comp-calc-v21) is listed as that elective, the course registered.
  const inCurriculum = engine.courses.filter((course) => course.state === "in_progress")
    .map((course) => ({ code: course.filledBy?.code ?? course.code, name: course.filledBy?.name ?? course.name, credits: course.credits, retake: course.attempts > 1,
      conditionOnly: course.conditionOnly || condition(course.code) }));
  const outside = engine.transcript.notInCurriculum.filter((course) => course.state === "in_progress")
    .map((course) => ({ code: course.code, name: course.name ?? course.code, credits: course.credits, retake: false, conditionOnly: condition(course.code) }));
  return [...inCurriculum, ...outside].sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

/** Credits of the courses that count (condition-only ones left out). */
export const countedCredits = (courses: readonly { credits: number; conditionOnly: boolean }[]) =>
  courses.filter((course) => !course.conditionOnly).reduce((sum, course) => sum + course.credits, 0);

type ProgressArgs = {
  engine: Engine;
  plan: Pick<PlanData, "items" | "sections" | "terms"> | null;
  studyTerm: string | null;
  /** Required by the graduation standard, else the training plan. */
  totalCredits: number | null;
  /** The transcript's printed accumulated credits. */
  printedCredits: number | null;
  /** The courses registered in the term being studied ("Học kỳ này"); from the engine when not given. */
  running?: readonly Omit<OverviewRunningCourse, "skills">[];
};

/**
 * The progress block: the credit totals and the plan terms (empty, blocked "plan_unavailable", without a plan). The bar adds
 * up to the program (user 2026-11-04: 109 + 5 + 20 = 134 on a bar of 126, "Còn lại 0 TC" under "Còn lại sau kỳ này 12 TC"):
 * passed + running + late + rest = total. remaining (everything after this term) = total − passed − running; late = the
 * engine's late credits (comp-calc-v19: terms before the one being studied, no condition-only credits), never more than
 * remaining (passed credits outside the plan's courses leave less to do than the plan lists); rest = remaining − late.
 */
export function progressOverview({ engine, plan, studyTerm, totalCredits, printedCredits, running = registeredCourses(engine) }: ProgressArgs): { progress: OverviewProgress; late: PlanView["late"] } {
  // The same groups the engine's plan progress meets (comp-calc-v26/v27).
  const doneGroups = passedCurriculumElectives(engine.graduation?.groups ?? []);
  const view = plan ? planTermsView(plan, engine.courses, studyTerm, {
    progress: engine.progress, running, excluded: new Set(engine.excludedThesisReplacements ?? []), doneGroups,
  }) : { terms: [], late: [] };
  const passedCredits = printedCredits ?? engine.transcript.creditCheck.computed;
  // "Đang học" is "Học kỳ này": every course registered, condition-only ones left out.
  const runningCredits = countedCredits(running);
  const remainingCredits = totalCredits === null ? null : Math.max(0, totalCredits - passedCredits - runningCredits);
  const engineLate = engine.progress?.lateCredits ?? view.late.reduce((sum, course) => sum + course.credits, 0);
  const lateCredits = remainingCredits === null ? engineLate : Math.min(engineLate, remainingCredits);
  const restCredits = remainingCredits === null ? null : remainingCredits - lateCredits;
  const ahead = view.terms.filter((term) => studyTerm !== null && term.term.code > studyTerm && term.plannedCredits > 0);
  const termsLeft = plan ? ahead.length : null;
  // No plan term left: no pace ("0 kỳ · ~12 TC/kỳ" before); the page says the plan's terms are over and what is left.
  const creditsPerTerm = remainingCredits === null || termsLeft === null || termsLeft === 0 ? null : Math.ceil(remainingCredits / termsLeft);
  return {
    progress: {
      blocked: plan ? null : "plan_unavailable",
      totalCredits, passedCredits, runningCredits, lateCredits, restCredits, remainingCredits, termsLeft, creditsPerTerm,
      planMaxPerTerm: ahead.length ? Math.max(...ahead.map((term) => term.plannedCredits)) : null,
      terms: view.terms,
    },
    late: view.late,
  };
}

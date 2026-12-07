// Tổng quan (STU-PROG-01…03, 2026-10-30; user: "Ok triển khai đi" on the preview): the whole student dashboard in one
// read, apps/web/src/student/overview/overview-types.ts. Each part reuses what its own page computes:
// - the transcript's printed figures (never recomputed), as Trợ lý AI reads them (withoutSettledReviews);
// - the progress against the cohort's training plan from the competency engine's course states, run live on the current
//   transcript without the course–skill weights (no competency score is shown from it);
// - the graduation check of Điều kiện xét tốt nghiệp (readStudentGraduation);
// - the latest stored competency assessment, never computed here (it needs the student's consent; none once withdrawn);
// - the latest AI roadmap as Lộ trình học tập shows it (presentRoadmap) and the saved Kế hoạch học kỳ;
// - the "Cần chú ý" warnings (warnings.ts) and Trợ lý AI's suggested questions (assistant/readiness.ts).
// The builders are pure; readOverview does the reading, inside the caller's REPEATABLE READ READ ONLY transaction.
import type { PoolClient } from "pg";
import { readReadiness, suggestedQuestions } from "../assistant/readiness.js";
import { assessWithoutHistory } from "../competency-assessment/calculate.js";
import { FIT_LABELS } from "../competency-assessment/constants.js";
import {
  academicSections, conditionOnlyCodes, courseKey, hasScore, latestResultSection, printedCumulativeCredits, printedSummaryNumber,
  studyTermCode, termCode,
} from "../competency-assessment/course-state.js";
import { AssessmentError, readAssessmentInputs } from "../competency-assessment/inputs.js";
import { shortfallText } from "../competency-assessment/plan-progress.js";
import { fold, specialtyLabel } from "../competency-assessment/specialty.js";
import type { AssessmentInputs, AssessmentResult, CareerRequirementResult, CourseFact } from "../competency-assessment/types.js";
import { MAJORS } from "../curricula/majors.js";
import { studyPlanWithRealCodes } from "../curricula/real-codes.js";
import { normalizeCohortCode, profileSpecialty } from "../graduation/resolve.js";
import { readStudentGraduation, type StudentGraduation } from "../graduation/student-graduation.js";
import { newestAssessment, newestAssessmentInfo, readNewestRoadmap, readPreviousCompletedRoadmap, type RoadmapRow } from "../roadmap/jobs.js";
import { presentRoadmap } from "../roadmap/present.js";
import { vietnamToday } from "../roadmap/window.js";
import { consentWithdrawn } from "../student/consent.js";
import { withoutSettledReviews, type TranscriptData, type TranscriptSection } from "../student/transcript-parser.js";
import { readStudyPlanFacts, type StudyPlanContext } from "../study-plan/context.js";
import type { StudyPlanData } from "../study-plan/model.js";
import { termName } from "../term-name.js";
import type {
  OverviewCompetency, OverviewGapStatus, OverviewGraduation, OverviewProgress, OverviewResponse, OverviewRoadmap,
  OverviewRunningCourse, OverviewTermLoad, OverviewTranscript, PreviousRoadmapCard,
} from "./types.js";
import { gpaText, overviewWarnings, type WarningInput } from "./warnings.js";
import { CONDITION_PLAN_CODE, countedCredits, progressOverview, registeredCourses, type Engine } from "./overview-progress.js";
import { nextTermOverview, termRef } from "./overview-terms.js";

/** Strengths and missing career skills shown. */
const MAX_STRENGTHS = 3;
const MAX_GAPS = 4;
/** Courses of the AI roadmap shown, and missing courses named in one graduation condition. */
const MAX_ROADMAP_COURSES = 6;
const MAX_NAMED_COURSES = 3;

/* ------------------------------------------------------------------------ */
/* Transcript */

/**
 * Folded summary labels of the VLU transcript. Each term prints three averages on the 4-point scale (user 2026-10-31: "hãy
 * xem cách tính của bảng điểm thật và học theo"): "Điểm TB học kỳ" (that term, failed courses included), "Điểm TB học tập"
 * (every registered credit so far, failed courses included; printed next to "Tổng số tín chỉ đăng ký") and "Điểm TB tích
 * lũy" (passed courses only; next to "Tổng số tín chỉ tích lũy"). All three are copied as printed, never recomputed.
 */
const TERM_GPA4 = /diem\s*(?:tb|trung\s*binh)\s*hoc\s*ky\b.*he\s*4(?!\d)/;
const STUDY_GPA4 = /diem\s*(?:tb|trung\s*binh)\s*hoc\s*tap.*he\s*4(?!\d)/;
const CUMULATIVE_GPA4 = /diem\s*(?:tb|trung\s*binh)\s*tich\s*luy.*he\s*4(?!\d)/;
const CUMULATIVE_GPA10 = /diem\s*(?:tb|trung\s*binh)\s*tich\s*luy.*he\s*10/;
const CUMULATIVE_RANK = /xep\s*loai.*tich\s*luy/;

/** A printed number, null when missing, unreadable or conflicting. */
const printed = (section: TranscriptSection | undefined, label: RegExp, max: number) => {
  const value = printedSummaryNumber(section, (text) => label.test(text), max);
  return value === null || Number.isNaN(value) ? null : value;
};
const printedText = (section: TranscriptSection | undefined, label: RegExp) =>
  section?.summaries.find((summary) => summary.value?.trim() && label.test(fold(summary.label ?? "")))?.value?.trim() ?? null;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** The printed figures of the latest graded term and the GPA of every graded term (transfer section left out). */
export function transcriptOverview(data: TranscriptData, updatedAt: Date | string): OverviewTranscript {
  const series = academicSections(data).filter(hasScore).flatMap((section) => {
    const code = termCode(section);
    return code ? [{ term: termRef(code), termGpa4: printed(section, TERM_GPA4, 4), studyGpa4: printed(section, STUDY_GPA4, 4), cumulativeGpa4: printed(section, CUMULATIVE_GPA4, 4) }] : [];
  });
  const latest = latestResultSection(data);
  const last = series.at(-1)?.cumulativeGpa4 ?? null;
  const before = series.at(-2)?.cumulativeGpa4 ?? null;
  const credits = printedCumulativeCredits(data);
  return {
    updatedAt: new Date(updatedAt).toISOString(),
    gpa4: printed(latest, CUMULATIVE_GPA4, 4),
    studyGpa4: printed(latest, STUDY_GPA4, 4),
    gpa10: printed(latest, CUMULATIVE_GPA10, 10),
    rank: printedText(latest, CUMULATIVE_RANK),
    credits: credits === null || Number.isNaN(credits) ? null : credits,
    gpaChange: last !== null && before !== null ? round2(last - before) : null,
    series,
  };
}

/**
 * Courses registered without grades in the studying term, from the transcript alone (when the engine cannot run). A course
 * starred in the transcript ("(*)") or with a GDTC/GDQP code is a condition (comp-calc-v19): listed, its credits not counted.
 */
export function transcriptRunning(data: TranscriptData, studyTerm: string | null): OverviewRunningCourse[] {
  if (!studyTerm) return [];
  const graded = new Set(data.sections.flatMap((section) => section.courses
    .filter((course) => course.score10 !== null || course.score4 !== null || course.letter?.trim() || course.result?.trim()).map((course) => courseKey(course.code))));
  const starred = /\(\s*\*\s*\)/;
  return academicSections(data).filter((section) => termCode(section) === studyTerm).flatMap((section) => section.courses)
    .filter((course) => course.score10 === null && course.score4 === null && !course.letter?.trim() && !course.result?.trim())
    .map((course) => ({
      code: courseKey(course.code), name: course.name.replace(/\s*\(\s*\*\s*\)\s*$/, "").trim(), credits: course.credits, retake: graded.has(courseKey(course.code)),
      conditionOnly: starred.test(course.name) || CONDITION_PLAN_CODE.test(course.code.trim()), skills: [],
    }));
}

/* ------------------------------------------------------------------------ */
/* Graduation */

const courseName = (name: string) => name.replace(/\s*\(\s*\*\s*\)\s*/g, " ").replace(/\s+/g, " ").trim();
const named = (names: readonly string[]) => `${names.slice(0, MAX_NAMED_COURSES).join(", ")}${names.length > MAX_NAMED_COURSES ? ", …" : ""}`;

/** The conditions of Điều kiện xét tốt nghiệp: accumulated credits, every group of the standard, the GPA minimum. */
export function graduationOverview({ standard, evaluation }: Pick<StudentGraduation, "standard" | "evaluation">): OverviewGraduation | null {
  if (!standard || !evaluation) return null;
  const conditions: OverviewGraduation["conditions"] = [];
  if (evaluation.credits) {
    conditions.push({
      label: "Tín chỉ tích lũy", done: evaluation.credits.lower ?? 0, need: evaluation.credits.required, unit: "TC",
      met: evaluation.credits.status === "pass", note: null,
    });
  }
  for (const group of evaluation.groups) {
    const met = group.status === "pass";
    const missing = group.courses.filter((course) => course.state !== "passed" && course.state !== "exempt").map((course) => courseName(course.name));
    const note = met ? null
      : group.kind === "mandatory" && missing.length ? `Còn: ${named(missing)}`
        : group.remaining !== null ? `Còn thiếu ${group.remaining} ${group.unit}` : null;
    // A code two groups share (the GDTC electives) keeps the evaluation's own label, which tells them apart.
    const ownCode = group.kind === "elective" && group.code && evaluation.groups.filter((other) => other.code === group.code).length === 1;
    conditions.push({
      label: ownCode ? `Nhóm tự chọn ${group.code}` : group.label,
      done: group.lower ?? 0, need: group.required, unit: group.unit, met, note,
    });
  }
  const gpa = evaluation.gpa;
  if (gpa.required !== null) {
    conditions.push({
      label: `GPA tích lũy từ ${gpaText(gpa.required)}`, done: gpa.actual === null ? "Chưa có" : gpaText(gpa.actual), need: null, unit: "",
      met: gpa.status === "pass", note: gpa.status === "unknown" ? gpa.reason || null : null,
    });
  }
  return {
    standardName: standard.data.name,
    eligible: evaluation.status === "pass",
    missing: conditions.filter((condition) => !condition.met).length,
    conditions,
  };
}

/* ------------------------------------------------------------------------ */
/* Competency */

const STATUS_ORDER: Record<CareerRequirementResult["status"], number> = { below: 0, not_studied: 1, upcoming: 2, no_data: 3, met: 4 };
const pointsText = (value: number) => (Math.round(value * 10) / 10).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** A 0–100 score as every page shows it (apps/web/src/shared/display-format.ts scoreText): rounded down to the tenth. */
const shownScore = (value: number) => Math.floor(value * 10 + 1e-9) / 10;

/** The shortfall as the pages show it: the threshold minus the score as shown, so the two add up (62,5 − 59,8 = 2,7). */
function shortfall(requirement: CareerRequirementResult): number | null {
  if (requirement.score === null || !Number.isFinite(requirement.threshold)) return requirement.deficit;
  return Math.round((requirement.threshold - shownScore(requirement.score)) * 10) / 10;
}

function gapOf(requirement: CareerRequirementResult): { name: string; status: OverviewGapStatus; label: string } {
  const name = requirement.skillName ?? requirement.title;
  switch (requirement.status) {
    case "below": {
      const deficit = shortfall(requirement);
      return { name, status: "below", label: deficit === null || deficit <= 0 ? "Dưới ngưỡng" : `Dưới ngưỡng · thiếu ${pointsText(deficit)} điểm` };
    }
    case "not_studied": return { name, status: "not_studied", label: "Chưa học" };
    case "upcoming": return { name, status: "upcoming", label: requirement.upcomingTerm ? `Sắp học · ${termName(requirement.upcomingTerm)}` : "Sắp học" };
    default:
      return requirement.noDataReason === "other_specialty" || requirement.noDataReason === "elective_not_chosen"
        ? { name, status: "self_study", label: "Cần tự học" }
        : { name, status: "no_data", label: "Chưa đủ dữ liệu" };
  }
}

/**
 * The courses a skill's score comes from (evidence rows counted in the score, largest contribution first), named as the
 * CTĐT names them with the letter of the attempt that counts. Shown beside each score (user 2026-10-30: "Nhiều kỹ năng
 * cùng đúng 68 điểm … trông như số giả. Nên ghi môn làm minh chứng cạnh từng điểm").
 */
function scoreCourses(skill: AssessmentResult["skills"][number], courses: ReadonlyMap<string, CourseFact>): { name: string; letter: string | null }[] {
  const named = new Set<string>();
  return [...(skill.evidenceCourses ?? [])].filter((row) => row.role === "score").sort((a, b) => b.contribution - a.contribution).flatMap((row) => {
    const course = courses.get(row.code);
    if (!course || named.has(course.name)) return [];
    named.add(course.name);
    return [{ name: course.name, letter: course.letter?.trim() || null }];
  });
}

/**
 * The latest stored assessment: overall level, the best scored skills (GDTC/GDQP left out) with the courses their scores
 * come from, and the target career's fit with its missing skills in the order of Khoảng trống kỹ năng (Bắt buộc first,
 * then the status, then the shortfall). The fit label is read from the fit code when the result has one, so an older
 * result reads the current scale. stale: the assessment was made from another transcript, specialty or target career.
 */
export function competencyOverview(
  row: { createdAt: Date | string; computed: AssessmentResult } | null,
  current: { transcriptVersion: string | null; specialty: string | null; careerId: string | null },
): OverviewCompetency | null {
  if (!row) return null;
  const { computed } = row;
  const career = computed.career;
  const gaps = career ? [...career.requirements].filter((requirement) => requirement.status !== "met")
    .sort((a, b) => Number(b.isRequired) - Number(a.isRequired) || STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
      || (b.deficit ?? 0) - (a.deficit ?? 0) || a.title.localeCompare(b.title, "vi"))
    .slice(0, MAX_GAPS).map(gapOf) : [];
  const meta = computed.meta;
  const courses = new Map((computed.courses ?? []).map((course) => [course.code, course]));
  return {
    assessedAt: new Date(row.createdAt).toISOString(),
    overallScore: computed.overall?.score ?? null,
    overallLevel: computed.overall?.score === null || computed.overall?.score === undefined ? null : computed.overall.levelLabel,
    strengths: computed.skills.filter((skill) => skill.score !== null && !skill.conditionOnly).slice(0, MAX_STRENGTHS)
      .map((skill) => ({ name: skill.name, score: skill.score!, courses: scoreCourses(skill, courses) })),
    career: career && {
      name: career.nameVi, fitScore: career.fitScore ?? null, fitLabel: (career.fitCode && FIT_LABELS[career.fitCode]) || career.fitLabel,
      met: career.counts.met, total: career.counts.total, gaps,
    },
    stale: (current.transcriptVersion !== null && meta.transcriptVersion !== current.transcriptVersion)
      || (meta.specialty ?? null) !== (current.specialty ?? null) || (meta.career?.id ?? null) !== (current.careerId ?? null),
  };
}

/* ------------------------------------------------------------------------ */
/* AI roadmap */

// A deferred roadmap (asked for while the queue was full) is queued by the server by itself (2026-11-10): "Đang soạn".
const ROADMAP_STATUS: Record<RoadmapRow["status"], OverviewRoadmap["status"]> = {
  completed: "completed", deferred: "pending", queued: "pending", processing: "pending", failed: "failed", cancelled: "failed",
};
const tcCode = (label: string | null) => /\bTC\d{3}\b/.exec(label ?? "")?.[0] ?? null;

/** What the planner knows of the student's courses and credit limits (study-plan/context.ts). */
export type PlannerFacts = Pick<StudyPlanContext, "courses" | "limits">;

/**
 * A term of the saved Kế hoạch học kỳ checked exactly as the planner checks it (apps/web/src/student/roadmap/study-plan-courses.ts
 * termLoad): its planned courses plus the courses being studied that term and planned nowhere, GDTC/GDQP included,
 * against the limits per term; below the minimum only in HK1/HK2 and not in the last term with courses. Tổng quan said
 * "20/16 TC" in green while the planner said "vượt mức tối đa 18 TC" (user 2026-10-30).
 */
export function plannedTermLoad(planner: PlannerFacts, plan: StudyPlanData, term: string): OverviewTermLoad {
  const byCode = new Map(planner.courses.map((course) => [courseKey(course.code), course]));
  const placed = new Set(plan.terms.flatMap((entry) => entry.courses.map((course) => courseKey(course.code))));
  const courses = [
    ...(plan.terms.find((entry) => entry.code === term)?.courses ?? []).flatMap((course) => byCode.get(courseKey(course.code)) ?? []),
    ...planner.courses.filter((course) => course.state === "in_progress" && course.inProgressTerm === term && !placed.has(courseKey(course.code))),
  ];
  const credits = courses.reduce((sum, course) => sum + course.credits, 0);
  if (!courses.length) return { credits, status: "empty" };
  const limits = planner.limits;
  const lastWithCourses = [...plan.terms].sort((a, b) => a.code.localeCompare(b.code)).reverse().find((entry) => entry.courses.length)?.code === term;
  const status = limits && credits > limits.max ? "over" : limits && credits < limits.min && !term.endsWith("3") && !lastWithCourses ? "under" : "ok";
  return { credits, status };
}

/** What the roadmap block reads beside the roadmap itself. */
export type RoadmapContext = {
  /** The student's newest competency assessment (newestAssessmentInfo), what Lộ trình AI compares the roadmap with; null: none. */
  newestAssessmentId?: string | null;
  /** The term being studied: a course the roadmap calls late but planned for this term or later is not late (comp-calc-v19). */
  studyTerm?: string | null;
};

/**
 * The newest AI roadmap: the courses it recommends (retakes and the AI's picks first, as Lộ trình AI đề xuất lists them;
 * none while it is being written), the skills it picked, the first month of its plan that has a text, the saved Kế hoạch
 * học kỳ of its term checked as the planner checks it, and the planner's credit limits per term. Without the planner's
 * facts the saved term's credits are counted from the curriculum and not checked. stale and ended are the two notes of the
 * Lộ trình AI tab (user review 2026-11-04: the card said "Đã có" while the tab warned): made from an assessment other than the
 * newest one (roadmap/router.ts), and its window over.
 */
/** The card's part of an earlier roadmap, when it was completed (shown dimmed while a new one is written). */
export function previousRoadmapCard(card: OverviewRoadmap | null): PreviousRoadmapCard | null {
  if (!card || card.status !== "completed") return null;
  return { createdAt: card.createdAt, term: card.term, courses: card.courses, skills: card.skills, firstMonth: card.firstMonth };
}

export function roadmapOverview(
  row: RoadmapRow | null, saved: StudyPlanData | null, credits: ReadonlyMap<string, number>, now: Date, planner: PlannerFacts | null = null,
  context: RoadmapContext = {},
): OverviewRoadmap | null {
  if (!row) return null;
  const status = ROADMAP_STATUS[row.status];
  const term = row.facts.window.term ?? null;
  const view = presentRoadmap(row, vietnamToday(now));
  const courses: OverviewRoadmap["courses"] = [];
  const add = (code: string, name: string, credit: number | null, reason: string) => {
    if (courses.length < MAX_ROADMAP_COURSES && !courses.some((course) => course.code === code)) courses.push({ code, name, credits: credit ?? credits.get(courseKey(code)) ?? 0, reason });
  };
  if (status === "completed") {
    // Late is a course of a term before the one being studied (comp-calc-v19): one of the term being studied that the
    // roadmap lists as late (by its own term it will be) reads as the plan, like the progress card beside it.
    const studyTerm = context.studyTerm ?? null;
    const studyReason = (item: { source: string; choiceLabel: string | null; termCode: string | null }) =>
      item.source === "late" ? (studyTerm && item.termCode && item.termCode >= studyTerm ? "Theo kế hoạch" : "Trễ kế hoạch")
        : item.source === "choice" ? (tcCode(item.choiceLabel) ? `Tự chọn ${tcCode(item.choiceLabel)}` : "Tự chọn") : "Theo kế hoạch";
    // Retakes first (they are required), then the AI's picks in its order, then the other facts; a passed course to
    // improve only when the AI picked it.
    const study = view.study.filter((item) => item.source !== "running");
    for (const item of view.improve) if (item.action === "retake") add(item.code, item.name, item.credits, "Học lại");
    for (const item of study) if (item.advice !== null) add(item.code, item.name, item.credits, studyReason(item));
    for (const item of view.improve) if (item.advice !== null && item.action === "improve") add(item.code, item.name, item.credits, "Học cải thiện");
    for (const item of study) add(item.code, item.name, item.credits, studyReason(item));
  }
  const picked = view.skills.filter((skill) => skill.picked);
  const month = status === "completed" ? view.months.find((entry) => entry.focus || entry.tasks.length) : undefined;
  const monthText = month ? (month.focus ?? month.tasks.join("; ")) : null;
  const termCourses = term ? saved?.terms.find((entry) => entry.code === term)?.courses ?? null : null;
  let plan: OverviewTermLoad | null = null;
  if (term && saved && termCourses) {
    if (planner) plan = plannedTermLoad(planner, saved, term);
    else {
      const total = termCourses.reduce((sum, course) => sum + (credits.get(courseKey(course.code)) ?? 0), 0);
      plan = { credits: total, status: termCourses.length ? "ok" : "empty" };
    }
  }
  return {
    status,
    // Why the newest one failed (the Lộ trình AI tab's texts): the card says so over the previous one (2026-11-10).
    errorCode: status === "failed" ? row.errorCode : null,
    createdAt: new Date(row.createdAt).toISOString(),
    term: term ? termRef(term) : null,
    courses,
    skills: status === "completed" ? (picked.length ? picked : view.skills.filter((skill) => skill.kind !== "deepen").slice(0, MAX_STRENGTHS)).map((skill) => skill.name) : [],
    firstMonth: month && monthText ? { label: `Tháng ${Number(month.start.slice(5, 7))}/${month.start.slice(0, 4)}`, text: monthText } : null,
    plan,
    limits: planner?.limits ? { min: planner.limits.min, max: planner.limits.max } : null,
    stale: Boolean(context.newestAssessmentId && row.assessmentId !== context.newestAssessmentId),
    ended: view.ended,
  };
}

/**
 * The planner's facts for the roadmap block, in a savepoint of the caller's read-only transaction: a failure leaves the
 * block unchecked instead of failing Tổng quan.
 */
async function readPlannerFacts(db: PoolClient, userId: string, now: Date): Promise<PlannerFacts | null> {
  await db.query("SAVEPOINT overview_planner");
  try {
    const { context } = await readStudyPlanFacts(db, userId, now);
    await db.query("RELEASE SAVEPOINT overview_planner");
    return { courses: context.courses, limits: context.limits };
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT overview_planner");
    console.error(`[overview] planner facts not read (${error instanceof Error ? error.name : "error"})`);
    return null;
  }
}

/* ------------------------------------------------------------------------ */
/* Courses being studied */

/** In-progress courses with the skills the faculty links to them; retake: an earlier attempt exists. */
export function runningOverview(engine: Engine, inputs: AssessmentInputs): OverviewRunningCourse[] {
  const skillNames = new Map(inputs.weights.skills.map((skill) => [skill.skillId, skill.name]));
  const skillsOf = (code: string) => [...new Set(inputs.weights.links.filter((link) => courseKey(link.courseCode) === courseKey(code))
    .sort((a, b) => b.weight - a.weight).map((link) => skillNames.get(link.skillId)).filter((name): name is string => Boolean(name)))];
  // The engine's condition codes (the standard's, else the CTĐT's GDTC/GDQP block) also mark a course outside the CTĐT.
  const conditions = conditionOnlyCodes(inputs.graduation.standard?.data ?? null, inputs.curriculum.courses);
  return registeredCourses(engine, conditions).map((course) => ({ ...course, skills: skillsOf(course.code) }));
}

/* ------------------------------------------------------------------------ */
/* Reading */

/** The saved Kế hoạch học kỳ, when it parses (the study-plan router stores it validated). */
async function readSavedPlan(db: PoolClient, userId: string): Promise<StudyPlanData | null> {
  const row = (await db.query<{ data: StudyPlanData | null }>("SELECT data FROM stu_study_plans WHERE user_id=$1", [userId])).rows[0];
  return row?.data && Array.isArray(row.data.terms) ? row.data : null;
}

/**
 * The whole overview of one student, read inside the caller's REPEATABLE READ READ ONLY transaction. The admin reports
 * pass plannerFacts: false: they never show the roadmap's credit check, and the planner's facts cost about 180 ms a student.
 */
export async function readOverview(db: PoolClient, userId: string, now: Date = new Date(), options: { plannerFacts?: boolean } = {}): Promise<OverviewResponse> {
  const profileRow = (await db.query<{ cohort_code: string | null; specialty: string | null; major_code: string | null; career_position_id: string | null; career: string | null }>(
    `SELECT p.cohort_code,p.specialty,p.major_code,p.career_position_id,c.name_vi AS career FROM student_profiles p
      LEFT JOIN career_positions c ON c.id=p.career_position_id AND c.deleted_at IS NULL WHERE p.user_id=$1`, [userId])).rows[0];
  const specialty = profileSpecialty(profileRow?.specialty ?? null);
  const readiness = await readReadiness(db, userId);
  const transcriptRow = (await db.query<{ version: string; data: TranscriptData | null; updated_at: Date | string }>(
    "SELECT version,parsed_data AS data,updated_at FROM student_transcripts WHERE user_id=$1", [userId])).rows[0];
  const transcript = transcriptRow?.data?.sections ? withoutSettledReviews(transcriptRow.data) : null;
  const studyTerm = transcript ? studyTermCode(transcript) : null;

  // The engine on the current transcript, for the course states and the plan progress only (no weights needed).
  let inputs: AssessmentInputs | null = null;
  let engine: Engine | null = null;
  let blocked: string | null = null;
  if (transcript) {
    try {
      inputs = await readAssessmentInputs(db, userId, { weightsOptional: true });
      engine = assessWithoutHistory(inputs);
    } catch (error) {
      if (!(error instanceof AssessmentError)) throw error;
      blocked = error.code;
    }
  }
  const graduationData = await readStudentGraduation(db, userId);
  const graduation = graduationOverview(graduationData);
  // The engine reads the CTĐT with the real codes (curricula/real-codes.ts); a plan saved before 2026-11-10 may name such a
  // course by the file's code.
  const fileCodes = Object.entries(inputs?.curriculum.fileCodes ?? {});
  const savedPlan = await readSavedPlan(db, userId);
  const saved = savedPlan && fileCodes.length ? studyPlanWithRealCodes(savedPlan, new Map(fileCodes.map(([real, file]) => [file, real]))) : savedPlan;
  const printedCredits = transcript ? printedCumulativeCredits(transcript) : null;
  const totalCredits = graduationData.evaluation?.credits?.required ?? inputs?.plan.revision?.data.totalCredits ?? null;
  // "Học kỳ này": the courses registered in the term being studied; "Đang học" and its term in the progress card count them.
  const running = engine && inputs ? runningOverview(engine, inputs) : transcript ? transcriptRunning(transcript, studyTerm) : [];

  let progress: OverviewProgress | null = null;
  let late: { code: string; name: string; term: string }[] = [];
  if (transcript && engine && inputs) {
    const built = progressOverview({
      engine, plan: inputs.plan.revision?.data ?? null, studyTerm, running,
      totalCredits, printedCredits: printedCredits === null || Number.isNaN(printedCredits) ? null : printedCredits,
    });
    progress = built.progress;
    late = built.late;
  } else if (transcript) {
    const runningCredits = countedCredits(running);
    const passed = printedCredits === null || Number.isNaN(printedCredits) ? 0 : printedCredits;
    const remainingCredits = totalCredits === null ? null : Math.max(0, totalCredits - passed - runningCredits);
    progress = {
      blocked, totalCredits, passedCredits: passed, runningCredits, lateCredits: 0, restCredits: remainingCredits, remainingCredits,
      termsLeft: null, creditsPerTerm: null, planMaxPerTerm: null, terms: [],
    };
  }

  // Competency: only a stored assessment, and none once the student withdrew the consent ("Xóa kết quả đánh giá").
  const withdrawn = await consentWithdrawn(db, userId, "competency_assessment");
  const assessment = withdrawn ? null : await newestAssessment(db, userId);
  const competency = competencyOverview(assessment, {
    transcriptVersion: transcriptRow?.version ?? null, specialty, careerId: profileRow?.career_position_id ?? null,
  });

  const credits = new Map<string, number>((inputs?.curriculum.courses ?? []).map((course) => [courseKey(course.code), course.credits]));
  const roadmapRow = await readNewestRoadmap(db, userId);
  // The staleness rule of the Lộ trình AI tab (roadmap/router.ts): made from an assessment other than the newest one.
  const newestAssessmentId = roadmapRow ? (await newestAssessmentInfo(db, userId))?.id ?? null : null;
  const newest = roadmapOverview(roadmapRow, saved, credits, now, roadmapRow && options.plannerFacts !== false ? await readPlannerFacts(db, userId, now) : null,
    { newestAssessmentId, studyTerm });
  // While a new roadmap is written or failed, the newest completed one before it (the Lộ trình AI tab shows it too).
  const earlier = roadmapRow && newest && newest.status !== "completed" ? await readPreviousCompletedRoadmap(db, userId, roadmapRow.id) : null;
  const roadmap = newest && newest.status !== "completed"
    ? { ...newest, previous: previousRoadmapCard(earlier && roadmapOverview(earlier, saved, credits, now, null, { newestAssessmentId, studyTerm })) }
    : newest;

  // "Cần chú ý"
  const failed = engine
    ? engine.courses.filter((course) => course.state === "failed" && course.electiveGroup === null && course.applicable && !course.conditionOnly)
      .map((course) => ({
        code: course.code, name: course.name, letter: course.letter, term: course.term,
        plannedIn: saved?.terms.find((term) => (studyTerm === null || term.code > studyTerm)
          && term.courses.some((entry) => courseKey(entry.code) === courseKey(course.code)))?.code ?? null,
      }))
    : [];
  const failedCodes = new Set(failed.map((course) => course.code));
  // Choices of the terms before the one being studied (comp-calc-v19), their shortfall in the unit of the requirement.
  const electives: WarningInput["electives"] = (engine?.progress?.late ?? []).flatMap((entry) => entry.kind === "choice" && !entry.conditionOnly
    ? [{ label: entry.label, code: tcCode(entry.label), term: entry.termCode, unit: entry.unit, missing: entry.missing, missingCredits: entry.missingCredits, shortfall: shortfallText(entry) }]
    : []);
  const gpa = graduationData.evaluation?.gpa;
  const warnings = overviewWarnings({
    hasTranscript: Boolean(transcript),
    // Without the engine nothing is known; without a plan the failed courses and the GPA still are.
    blocked: transcript && !engine ? blocked ?? "unknown" : null,
    planMissing: Boolean(engine) && progress?.blocked === "plan_unavailable",
    failed,
    late: late.filter((course) => !failedCodes.has(course.code) && course.code),
    electives,
    pace: progress && progress.remainingCredits !== null && progress.termsLeft !== null
      ? { remaining: progress.remainingCredits, termsLeft: progress.termsLeft, perTerm: progress.creditsPerTerm, planMax: progress.planMaxPerTerm } : null,
    gpa: gpa && gpa.actual !== null && gpa.required !== null && gpa.status !== "unknown" ? { actual: gpa.actual, required: gpa.required } : null,
  });

  return {
    generatedAt: now.toISOString(),
    profile: {
      cohortCode: normalizeCohortCode(profileRow?.cohort_code),
      majorName: MAJORS.find((major) => major.code === profileRow?.major_code?.trim())?.label ?? null,
      specialtyName: specialtyLabel(specialty),
      careerName: profileRow?.career ?? null,
    },
    readiness,
    terms: { studying: studyTerm ? termRef(studyTerm) : null, next: nextTermOverview(now) },
    transcript: transcript && transcriptRow ? transcriptOverview(transcript, transcriptRow.updated_at) : null,
    progress,
    graduation,
    competency,
    roadmap,
    running,
    warnings,
    suggestions: suggestedQuestions(readiness),
  };
}

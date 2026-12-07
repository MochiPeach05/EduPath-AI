// What one comment job may name: the skills sent to the model, and the keys and course codes its answer may use.
import type { AssessmentResult, GapStatus, LevelCode, SkillPlan, SkillResult, SupportCourse } from "../types.js";
import { isStrengthConfidence } from "../constants.js";
import type { OutputSchemaContext } from "./schema.js";
import { compareCode, uniq } from "../../text.js";

/** Weakest skills named under a group below Khá (groupInsights). */
const MAX_WEAK_GROUP_SKILLS = 2;
const WEAK_LEVELS: readonly LevelCode[] = ["basic", "needs_work"];
/** Career requirement statuses with course suggestions (the engine's career gaps). */
const CAREER_GAP_STATUSES: readonly GapStatus[] = ["below", "not_studied", "upcoming"];

/** The course plans (comp-calc-v6); null for a result stored before them, whose comments POST /:id/ai can still regenerate. */
function skillPlansOf(result: AssessmentResult): readonly SkillPlan[] | null {
  const plans: readonly SkillPlan[] | undefined = result.skillPlans;
  return Array.isArray(plans) ? plans : null;
}

/** A plan's purpose; a comp-calc-v6 plan has none and strengthens a skill below Khá. */
export function purposeOf(plan: SkillPlan): SkillPlan["purpose"] {
  const purpose: SkillPlan["purpose"] | undefined = plan.purpose;
  return purpose ?? "strengthen";
}

/**
 * The plans this prompt offers (comp-v5): with a career only those deepening its met skills (the
 * plans of a comp-calc-v6 result strengthen other skills and are left out), without one those
 * strengthening the skills below Khá; null for a result stored before plans.
 */
export function promptPlans(result: AssessmentResult): readonly SkillPlan[] | null {
  const plans = skillPlansOf(result);
  if (!plans) return null;
  const purpose: SkillPlan["purpose"] = result.career ? "deepen" : "strengthen";
  return plans.filter((plan) => purposeOf(plan) === purpose);
}

/** Skill keys of the selected career's requirements; null without a career. */
export function careerKeysOf(result: AssessmentResult): ReadonlySet<string> | null {
  if (!result.career) return null;
  return new Set(result.career.requirements.map((req) => req.skillKey).filter((key): key is string => key !== null));
}

/** Thesis replacements the engine keeps out of every suggestion (comp-calc-v7; none before). */
export function excludedReplacementsOf(result: AssessmentResult): ReadonlySet<string> {
  const codes: readonly string[] | undefined = result.excludedThesisReplacements;
  return new Set(codes ?? []);
}

/** The weakest skills below Khá (scored, not condition-only) of every group below Khá, by group key. */
export function weakGroupSkills(result: AssessmentResult): Map<string, SkillResult[]> {
  const weakest = new Map<string, SkillResult[]>();
  for (const group of result.groups) {
    if (!WEAK_LEVELS.includes(group.level)) continue;
    const skills = result.skills
      .filter((skill) => groupsOfSkill(skill).includes(group.key) && skill.status === "scored" && skill.score !== null && !skill.conditionOnly && WEAK_LEVELS.includes(skill.level))
      .sort((a, b) => a.score! - b.score! || b.evidence - a.evidence || compareCode(a.key, b.key))
      .slice(0, MAX_WEAK_GROUP_SKILLS);
    if (skills.length) weakest.set(group.key, skills);
  }
  return weakest;
}

/**
 * Skill keys sent in section 3: career skills, the 5 strongest and 5 weakest of the rest, and the
 * skills of the offered plans (comp-v4). Without a career also the weakest skills of the groups below
 * Khá; with one the skills outside it are context only, so none is added for them (comp-v5).
 */
function selectedSkillKeys(result: AssessmentResult): string[] {
  const s = result.promptSelection;
  const planned = (promptPlans(result) ?? []).map((plan) => plan.skillKey);
  const weakest = result.career ? [] : [...weakGroupSkills(result).values()].flat().map((skill) => skill.key);
  return uniq([...s.careerSkillKeys, ...s.topSkillKeys, ...s.bottomSkillKeys, ...planned, ...weakest, ...pageStrengths(result)]);
}

/**
 * The "Điểm mạnh" chips of Đánh giá năng lực (web confidentStrengths): the engine's strengths with at least medium
 * confidence. The comment's strengths are only these, and none of them is one to improve (comp-v13, user review
 * 2026-10-30: "Accessibility lại nằm ở cả Điểm mạnh lẫn Nên cải thiện").
 */
function pageStrengths(result: Pick<AssessmentResult, "highlights" | "skills">): string[] {
  const confident = new Set(result.skills.filter((skill) => isStrengthConfidence(skill.confidence)).map((skill) => skill.key));
  return result.highlights.strengths.filter((key) => confident.has(key));
}

type CourseOptions = Map<string, SupportCourse[]>;
const addCourses = (options: CourseOptions, key: string, courses: readonly SupportCourse[]) => {
  const list = options.get(key) ?? [];
  for (const course of courses) if (!list.some((item) => item.code === course.code)) list.push(course);
  options.set(key, list);
};

/** Courses of the career requirements in a gap status, by skill key (a key is present even without a course). */
export function careerGapCourses(result: AssessmentResult): CourseOptions {
  const options: CourseOptions = new Map();
  for (const req of result.career?.requirements ?? []) {
    if (req.skillKey && CAREER_GAP_STATUSES.includes(req.status)) addCourses(options, req.skillKey, [...req.supportCourses, ...req.improveCourses]);
  }
  return options;
}

/**
 * Courses an improvement may name: its offered plan (take, then improve), then the courses of its
 * career gaps. A key is present when one of them exists, even without a course.
 */
export function improvementCourses(result: AssessmentResult): CourseOptions {
  const options: CourseOptions = new Map();
  for (const plan of promptPlans(result) ?? []) addCourses(options, plan.skillKey, [...plan.take, ...plan.improve]);
  for (const [key, courses] of careerGapCourses(result)) addCourses(options, key, courses);
  return options;
}

/** Gap candidates: career requirements below/not studied/upcoming, then self-study items. */
function gapCandidates(result: AssessmentResult): OutputSchemaContext["gapSkills"] {
  const options = careerGapCourses(result);
  for (const item of result.selfStudy) if (!options.has(item.skillKey)) options.set(item.skillKey, []);
  return [...options].map(([key, courses]) => ({ key, courseCodes: courses.map((course) => course.code) }));
}

/** The course codes allowed for each improvement key (section 6 and the improvements branches). */
function improvementCandidates(result: AssessmentResult, improvementKeys: readonly string[]): OutputSchemaContext["improvementSkills"] {
  const options = improvementCourses(result);
  return improvementKeys.map((key) => ({ key, courseCodes: (options.get(key) ?? []).map((course) => course.code) }));
}

/** The schema allowlists plus the skill keys listed in section 3 of the data block. */
export type PromptContext = OutputSchemaContext & { skillKeys: string[] };

/**
 * Strength and improvement keys among the sent skills, so the model cannot contradict the engine (no
 * skill is both; skills without evidence or data are neither, they are not weaknesses). An improvement
 * is below a career threshold or has an offered plan, so it always has courses to name (or truly
 * none): with a career only its own skills, the met ones to deepen (comp-v5); without one the skills
 * below Khá to strengthen (comp-v4), or all of them for a result stored before plans (comp-v3). A
 * strength is a skill of the page's "Điểm mạnh" (comp-v13; any skill scored at Khá or above with at least medium
 * confidence before, comp-v8) that is no career gap, and a page strength is never an improvement: one the career
 * still lacks is left to the gaps, one to deepen is a strength.
 */
function strengthAndImprovementKeys(result: AssessmentResult, selected: readonly string[]): { strengthKeys: string[]; improvementKeys: string[] } {
  const skills = new Map(result.skills.map((skill) => [skill.key, skill]));
  const strong = new Set(pageStrengths(result));
  const below = new Set<string>();
  const notStudied = new Set<string>();
  for (const req of result.career?.requirements ?? []) {
    if (!req.skillKey) continue;
    if (req.status === "below") below.add(req.skillKey);
    if (req.status === "not_studied") notStudied.add(req.skillKey);
  }
  const plans = promptPlans(result);
  const planned = new Set((plans ?? []).map((plan) => plan.skillKey));
  const strengthKeys: string[] = [];
  const improvementKeys: string[] = [];
  for (const key of selected) {
    const skill = skills.get(key);
    if (!skill || skill.status !== "scored" || skill.score === null || skill.conditionOnly) continue;
    const goodLevel = skill.level === "good" || skill.level === "proficient" || skill.level === "excellent";
    if (below.has(key)) { if (!strong.has(key)) improvementKeys.push(key); }
    else if (goodLevel && !notStudied.has(key) && strong.has(key)) strengthKeys.push(key);
    else if (planned.has(key)) improvementKeys.push(key);
    else if (!goodLevel && !result.career && plans === null) improvementKeys.push(key);
  }
  return { strengthKeys, improvementKeys };
}

/** Keys and course codes this job may use (the schema enums and the validator allowlists). */
export function buildPromptContext(result: AssessmentResult): PromptContext {
  const skillKeys = selectedSkillKeys(result);
  const { strengthKeys, improvementKeys } = strengthAndImprovementKeys(result, skillKeys);
  return {
    groupKeys: result.groups.map((group) => group.key),
    skillKeys,
    strengthKeys,
    improvementKeys,
    improvementSkills: improvementCandidates(result, improvementKeys),
    gapSkills: gapCandidates(result)
  };
}

/** Every group of a skill (2026-10-22); a result stored before has only groupKey. */
export const groupsOfSkill = (skill: Pick<SkillResult, "groupKey" | "groupKeys">) => skill.groupKeys?.length ? skill.groupKeys : [skill.groupKey];

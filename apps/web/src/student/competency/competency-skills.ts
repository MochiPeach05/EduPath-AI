// The skills of a result by group and level: the proficiency table, the level chart, filters and buckets.
import type { AssessmentResult, LevelCode, SkillResult } from "../../shared/competency-assessment-types";
import { searchTerm } from "../../shared/text";
import { type DisplayLevel, displayLevel, LEVEL_SCALE, UNSCORED_STATES } from "./competency-levels";

/* ---------------------------------------------------- proficiency summary */

/**
 * The level columns of the proficiency table, best first; "Sắp học", "Chưa học", "Chưa có điểm" and "Miễn/công nhận" last
 * (not weaknesses). The same segments as the chart (CHART_LEVELS): the exempt column was missing from the table (2026-10-25).
 */
export const LEVEL_COLUMNS = ["excellent", "proficient", "good", "basic", "needs_work", "upcoming", "not_studied", "no_score", "exempt"] as const satisfies readonly DisplayLevel[];
type LevelRow = {
  key: string; name: string; score: number | null; level: LevelCode; levelLabel: string;
  /** Skills of the group counted like the group line: condition-only and not-applicable skills left out. */
  total: number;
  counts: Record<(typeof LEVEL_COLUMNS)[number], number>;
};
/** One row per skill group: how many of its skills sit at each proficiency level. */
/** Every group a skill counts in (2026-10-22: one or more); a result stored before has only groupKey. */
export const skillGroupKeys = (skill: Pick<SkillResult, "groupKey" | "groupKeys">): string[] => skill.groupKeys?.length ? skill.groupKeys : [skill.groupKey];
/** A skill counted in a group like the group line: condition-only and not-applicable skills are left out. */
const countedInGroup = (skill: SkillResult, groupKey: string) => skillGroupKeys(skill).includes(groupKey) && !skill.conditionOnly && skill.status !== "not_applicable";

export function levelSummary(result: Pick<AssessmentResult, "groups" | "skills">): LevelRow[] {
  return result.groups.map((group) => {
    const skills = result.skills.filter((skill) => countedInGroup(skill, group.key));
    const counts = Object.fromEntries(LEVEL_COLUMNS.map((level) => [level, skills.filter((skill) => displayLevel(skill) === level).length])) as LevelRow["counts"];
    return { key: group.key, name: group.name, score: group.score, level: group.level, levelLabel: group.levelLabel, total: skills.length, counts };
  });
}

/* ------------------------------------------------- level chart ("Bảng phân tích mức độ thành thạo") */

/** Segment order of each group's bar: the five levels from the top down, then "Sắp học", "Chưa học", "Chưa có điểm" and exempt (no score). */
export const CHART_LEVELS = LEVEL_COLUMNS;
export type ChartLevel = (typeof CHART_LEVELS)[number];
/** The name of a level or of an unscored state in the chart and its legend. */
export const chartLevelLabel = (level: ChartLevel): string => [...LEVEL_SCALE, ...UNSCORED_STATES].find((item) => item.code === level)?.label ?? level;
export type LevelSegment = {
  level: ChartLevel; label: string; count: number;
  /** Part of the group's skills. */
  share: number;
  /** Where the segment starts and ends, as fractions of the axis. */
  start: number; end: number;
  /** Highest score first. */
  skills: SkillResult[];
};
export type LevelBar = { key: string; name: string; score: number | null; level: LevelCode; levelLabel: string; total: number; segments: LevelSegment[] };

/** A count axis from 0 in steps of 1, 2 or 5 × 10ⁿ, at most five steps, ending on the first tick at or past the largest value. */
export function countAxis(largest: number): { max: number; ticks: number[] } {
  const top = Math.max(1, Math.ceil(largest));
  let step = 1;
  for (let magnitude = 1; ; magnitude *= 10) {
    const found = [1, 2, 5].map((base) => base * magnitude).find((candidate) => Math.ceil(top / candidate) <= 5);
    if (found) { step = found; break; }
  }
  const max = Math.ceil(top / step) * step;
  return { max, ticks: Array.from({ length: max / step + 1 }, (_, index) => index * step) };
}

/** One stacked bar per group: its skills (counted like the group line) split by level on one shared count axis. */
export function levelChart(result: Pick<AssessmentResult, "groups" | "skills">): { axis: { max: number; ticks: number[] }; bars: LevelBar[] } {
  const rows = result.groups.map((group) => ({ group, skills: result.skills.filter((skill) => countedInGroup(skill, group.key)) }));
  const axis = countAxis(Math.max(0, ...rows.map((row) => row.skills.length)));
  const bars = rows.map(({ group, skills }) => {
    let offset = 0;
    const segments = CHART_LEVELS.flatMap((level): LevelSegment[] => {
      const members = skills.filter((skill) => displayLevel(skill) === level)
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name, "vi"));
      if (!members.length) return [];
      const start = offset / axis.max;
      offset += members.length;
      return [{ level, label: chartLevelLabel(level), count: members.length, share: members.length / skills.length, start, end: offset / axis.max, skills: members }];
    });
    return { key: group.key, name: group.name, score: group.score, level: group.level, levelLabel: group.levelLabel, total: skills.length, segments };
  });
  return { axis, bars };
}

/* ----------------------------------------------------------------- skills */

export type SkillFilters = { group: string; level: string; confidence: string; careerOnly: boolean; needsWork: boolean; search: string };
export const EMPTY_SKILL_FILTERS: SkillFilters = { group: "", level: "", confidence: "", careerOnly: false, needsWork: false, search: "" };

/** "Cần cải thiện" = scored below Khá. */
const skillNeedsWork = (skill: Pick<SkillResult, "level">) => skill.level === "basic" || skill.level === "needs_work";

export function filterSkills(skills: readonly SkillResult[], filters: SkillFilters): SkillResult[] {
  const query = searchTerm(filters.search);
  return skills.filter((skill) => (!filters.group || skillGroupKeys(skill).includes(filters.group))
    && (!filters.level || displayLevel(skill) === filters.level)
    && (!filters.confidence || skill.confidence === filters.confidence)
    && (!filters.careerOnly || skill.careerSkill)
    && (!filters.needsWork || skillNeedsWork(skill))
    && (!query || searchTerm(`${skill.name} ${skill.scope} ${skill.evidenceCourses.map((row) => row.code).join(" ")}`).includes(query)));
}

/**
 * "x/y kỹ năng có minh chứng" of one group, with the same rule as overall.basis: condition-only
 * and not-applicable skills are left out. Derived from the skills so results stored before
 * comp-calc-v3 (whose group skillCount still included not-applicable skills) read the same.
 */
export function groupEvidenceCounts(skills: readonly Pick<SkillResult, "groupKey" | "groupKeys" | "conditionOnly" | "status">[], groupKey: string): { withEvidence: number; total: number } {
  const counted = skills.filter((skill) => skillGroupKeys(skill).includes(groupKey) && !skill.conditionOnly && skill.status !== "not_applicable");
  return { withEvidence: counted.filter((skill) => skill.status === "scored" || skill.status === "exempt_only").length, total: counted.length };
}

type SkillBucket = { id: string; title: string; note: string | null; skills: SkillResult[] };
/** "Chưa học" in the student's words; "Kết quả này cho biết gì?" on the page says the same of "kỹ năng đó". */
const NOT_STUDIED_NOTE = "Học phần đo kỹ năng này đã qua học kỳ trong kế hoạch mà bạn chưa học, hoặc không có trong kế hoạch; hãy đăng ký ở học kỳ tới.";
/**
 * A skill whose only courses carry no credit (not applicable, "no_credits"): before comp-calc-v17 the 0-credit GDTC/GDQP
 * courses of K27/K28, passed or not. It belongs with the condition-only skills, never "Ngoài lựa chọn học phần của bạn".
 */
export const noCreditSkill = (skill: Pick<SkillResult, "status" | "notApplicableReason">) => skill.status === "not_applicable" && skill.notApplicableReason === "no_credits";
/**
 * Groups for the skill list: one per engine group (scored or exempt skills),
 * then condition-only skills (and those of courses without credits), skills outside the student's choices and, last,
 * "Sắp học" and "Chưa có điểm" (ids = their display levels) — never presented as weaknesses.
 * A skill in several groups is listed under each of them, or only under `group` when the list is
 * filtered to one group.
 */
export function bucketSkills(result: Pick<AssessmentResult, "groups">, skills: readonly SkillResult[], group = ""): SkillBucket[] {
  const buckets: SkillBucket[] = result.groups.map((group) => ({ id: group.key, title: group.name, note: null, skills: [] }));
  const condition: SkillBucket = { id: "condition", title: "Môn điều kiện (GDTC/GDQP)", note: "Không tính vào điểm nhóm và điểm tổng.", skills: [] };
  const notApplicable: SkillBucket = { id: "not-applicable", title: "Ngoài lựa chọn học phần của bạn", note: "Chỉ có trong học phần của chuyên ngành khác hoặc học phần tự chọn bạn không chọn.", skills: [] };
  const upcoming: SkillBucket = { id: "upcoming", title: "Sắp học", note: "Không phải điểm yếu — bạn đang học hoặc sẽ học học phần đo kỹ năng này ở học kỳ sau theo kế hoạch (kể cả môn tự chọn chưa chọn).", skills: [] };
  const notStudied: SkillBucket = { id: "not_studied", title: "Chưa học", note: NOT_STUDIED_NOTE, skills: [] };
  const noScore: SkillBucket = { id: "no_score", title: "Chưa có điểm", note: "Bạn đã học học phần liên quan nhưng bảng điểm chưa có điểm số, nên chưa đánh giá được.", skills: [] };
  for (const skill of skills) {
    const level = displayLevel(skill);
    if (noCreditSkill(skill)) condition.skills.push(skill);
    else if (skill.status === "not_applicable") notApplicable.skills.push(skill);
    else if (level === "upcoming") upcoming.skills.push(skill);
    else if (level === "not_studied") notStudied.skills.push(skill);
    else if (level === "no_score") noScore.skills.push(skill);
    else if (skill.conditionOnly) condition.skills.push(skill);
    else {
      const homes = buckets.filter((bucket) => skillGroupKeys(skill).includes(bucket.id) && (!group || bucket.id === group));
      for (const bucket of homes.length ? homes : [upcoming]) bucket.skills.push(skill);
    }
  }
  return [...buckets, condition, notApplicable, upcoming, notStudied, noScore].filter((bucket) => bucket.skills.length > 0);
}

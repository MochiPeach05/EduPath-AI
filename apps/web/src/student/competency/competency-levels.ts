// The level scale of a score: thresholds, labels, ramp steps and the level a skill shows.
import type { AssessmentResult, Confidence, LevelCode, SkillResult } from "../../shared/competency-assessment-types";

/* ----------------------------------------------------------------- levels */

/**
 * Levels named and bounded like the transcript's classification (user, 2026-10-22: "3.2 thì ở đây 80đ
 * thì nó phải là mức giỏi rồi, 3.6 … là xuất sắc, còn 2.8 là khá"): VLU prints hệ 4 = hệ 10 × 0,4, so
 * a 0–100 score is the 4-point average × 25 and the bounds are 3,6 · 3,2 · 2,5 · 2,0 × 25. Mirrors the
 * API's LEVEL_THRESHOLDS (comp-calc-v10); before it the levels were Thành thạo ≥ 85, Khá ≥ 70, Cơ bản ≥ 50, Cần củng cố.
 */
export const LEVEL_THRESHOLDS = { excellent: 90, proficient: 80, good: 62.5, basic: 50 } as const;
export type ScoredLevel = "excellent" | "proficient" | "good" | "basic" | "needs_work";
export const LEVEL_LABELS: Record<ScoredLevel, string> = { excellent: "Xuất sắc", proficient: "Giỏi", good: "Khá", basic: "Trung bình", needs_work: "Yếu" };
/** The level of a stored score (rounded down to 2 decimals, so it never passes a bound the unrounded score has not). */
export function levelOfScore(score: number): ScoredLevel {
  const t = LEVEL_THRESHOLDS;
  return score >= t.excellent ? "excellent" : score >= t.proficient ? "proficient" : score >= t.good ? "good" : score >= t.basic ? "basic" : "needs_work";
}
const releveled = <T extends { score: number | null; level: LevelCode | null; levelLabel: string | null }>(item: T): T => {
  if (item.score === null) return item;
  const level = levelOfScore(item.score);
  return { ...item, level, levelLabel: LEVEL_LABELS[level] };
};
/**
 * The result with every score read on the current scale, so a result stored before comp-calc-v10
 * shows the new levels too. Its career thresholds and plans stay as they were computed until the
 * student runs the assessment again.
 */
export function withCurrentLevels(result: AssessmentResult): AssessmentResult {
  return {
    ...result,
    overall: releveled(result.overall),
    groups: result.groups.map(releveled),
    skills: result.skills.map(releveled),
    career: result.career && { ...result.career, requirements: result.career.requirements.map(releveled) },
    ...(result.skillPlans ? { skillPlans: result.skillPlans.map(releveled) } : {}),
    ...(result.history ? { history: result.history.map((point) => ({ ...point, overall: releveled(point.overall), groups: point.groups.map(releveled) })) } : {}),
  };
}

/** Blue ramp steps (1 = Yếu … 5 = Xuất sắc); 0 = no fill (no score / exempt). */
export function levelStep(level: LevelCode | DisplayLevel | null | undefined): 0 | 1 | 2 | 3 | 4 | 5 {
  switch (level) {
    case "excellent": return 5;
    case "proficient": return 4;
    case "good": return 3;
    case "basic": return 2;
    case "needs_work": return 1;
    default: return 0;
  }
}

/**
 * The level a skill is shown at. The engine's no_evidence ("Chưa có minh chứng") is split for the
 * student (user, 2026-10-21): "Chưa có điểm" when a related course was studied but has no score
 * (VT, a pass without a score…); "Sắp học" when a course of it is in progress or planned after the
 * term being studied; "Chưa học" when none is (late or not in the plan) — the engine's rule of the
 * career rows (comp-calc-v16, user 2026-10-25: the pages call a skill the same). Results stored before
 * v16 have no `upcoming` and keep "Sắp học". A not-applicable skill has none (outside the student's choices).
 */
export type DisplayLevel = Exclude<LevelCode, "no_evidence"> | "upcoming" | "not_studied" | "no_score";
export function displayLevel(skill: Pick<SkillResult, "level" | "status" | "evidenceCourses" | "upcoming">): DisplayLevel | null {
  if (skill.status === "not_applicable") return null;
  if (skill.level !== "no_evidence") return skill.level;
  if (skill.evidenceCourses.some((row) => row.role === "studied")) return "no_score";
  return skill.upcoming === false ? "not_studied" : "upcoming";
}

/** "Thang mức năng lực": the five levels only (user, 2026-10-22: Sắp học, Chưa có điểm and Miễn/công nhận left out). */
export const LEVEL_SCALE: readonly { code: ScoredLevel; label: string; range: string; text: string }[] = [
  { code: "excellent", label: LEVEL_LABELS.excellent, range: "từ 90", text: "Kết quả các học phần liên quan rất cao và ổn định." },
  { code: "proficient", label: LEVEL_LABELS.proficient, range: "80 đến dưới 90", text: "Kết quả các học phần liên quan tốt; nắm vững phần lớn nội dung." },
  { code: "good", label: LEVEL_LABELS.good, range: "62,5 đến dưới 80", text: "Nắm được phần lớn nội dung; có thể nâng lên bằng dự án thực tế." },
  { code: "basic", label: LEVEL_LABELS.basic, range: "50 đến dưới 62,5", text: "Đã có nền tảng, nên củng cố thêm để dùng tự tin hơn." },
  { code: "needs_work", label: LEVEL_LABELS.needs_work, range: "dưới 50", text: "Kết quả các học phần liên quan còn thấp; nên ôn lại hoặc học cải thiện." },
];
/** The skills without a score, shown beside the levels in the chart and the filter (not weaknesses). */
export const UNSCORED_STATES: readonly { code: "upcoming" | "not_studied" | "no_score" | "exempt"; label: string }[] = [
  { code: "upcoming", label: "Sắp học" },
  { code: "not_studied", label: "Chưa học" },
  { code: "no_score", label: "Chưa có điểm" },
  { code: "exempt", label: "Miễn/công nhận" },
];

/** A group's or the overall level label: with no evidence it reads "Chưa có điểm", like its "—" score. */
export const levelText = (level: LevelCode | DisplayLevel | null | undefined, label: string | null | undefined): string =>
  level === "no_evidence" || !label ? "Chưa có điểm" : label;

/** One sentence that explains what the overall level means. */
export function levelSentence(level: LevelCode | null | undefined): string {
  return LEVEL_SCALE.find((item) => item.code === level)?.text ?? "Chưa đủ dữ liệu để xếp mức.";
}

export const CONFIDENCE_LABELS: Record<Confidence, string> = { low: "Độ tin cậy thấp", medium: "Độ tin cậy trung bình", high: "Độ tin cậy cao" };

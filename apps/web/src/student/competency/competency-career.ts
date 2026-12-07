// Career fit and skill gaps: requirement status and shortfall, fit score and level, thresholds, suggested courses.
import type {
  AiCommentContext, AssessmentResult, CareerRequirementResult, CareerResult, CourseState, Eligibility, LevelCode, SkillPlan, SkillResult, SupportCourse,
} from "../../shared/competency-assessment-types";
import { meaningOf, type Meaning } from "../../shared/display-format";
import { joinWords, formatScore, formatNumber, upcomingText, shownScore, tenths, formatPoints } from "./competency-format";
import { LEVEL_THRESHOLDS, type ScoredLevel, LEVEL_LABELS, type DisplayLevel, LEVEL_SCALE } from "./competency-levels";

/* --------------------------------------------------------- career and gaps */

export type StatusTone = "pass" | "fail" | "unknown" | "neutral";

/**
 * The shortfall as the page shows it (2026-10-25 audit): the threshold minus the score as shown, so the two add up — 43 is
 * "thiếu 19,5" against 62,5, 74,6 "thiếu 5,4" against 80. Without the score and threshold (an older caller) the deficit
 * rounded up to the tenth. Never 0: a score below the threshold always lacks something.
 */
function shortfall(deficit: number, shown?: { score?: number | null; threshold?: number | null }): number {
  if (typeof shown?.score === "number" && typeof shown.threshold === "number") return Math.max(0.1, tenths(shown.threshold - shownScore(shown.score)));
  return Math.max(0.1, Math.ceil(deficit * 10 - 1e-9) / 10);
}

/** "Dưới ngưỡng · thiếu 19,5 điểm"; pass the score and threshold so the shortfall adds up with the shown score (shortfall). */
export function deficitText(deficit: number | null, shown?: { score?: number | null; threshold?: number | null }): string {
  if (deficit === null) return "Dưới ngưỡng";
  return `Dưới ngưỡng · thiếu ${formatPoints(shortfall(deficit, shown))} điểm`;
}
/**
 * "Chênh lệch" column: the shown score minus the threshold, consistent with formatScore and deficitText (73 against 62,5 is
 * +10,5, 43 is −19,5; it read +11 and -19); null when there is nothing to compare. Never below 0 for a met skill.
 */
export function scoreDifference(req: Pick<CareerRequirementResult, "score" | "status" | "deficit" | "threshold">): number | null {
  if (req.score === null || req.status === "upcoming" || req.status === "no_data") return null;
  if (req.status === "below" && req.deficit !== null) return -shortfall(req.deficit, req);
  return Math.max(0, tenths(shownScore(req.score) - req.threshold));
}

/**
 * A career skill only courses of another specialty teach (user 2026-10-23), or only electives the student did not
 * choose (comp-calc-v14): "Cần tự học" on the page. It counts 0 in the fit score since v14.
 */
export const needsSelfStudy = (req: Pick<CareerRequirementResult, "status"> & { noDataReason?: CareerRequirementResult["noDataReason"] }) =>
  req.status === "no_data" && (req.noDataReason === "other_specialty" || req.noDataReason === "elective_not_chosen");

/**
 * The career's count line, rebuilt from the requirements so results stored before read the same (2026-10-25 audit, the
 * engine's careerSummaryOf since comp-calc-v17): "Đạt x/y kỹ năng", then only the counts that are not 0, in this order —
 * "Đạt 4/6 kỹ năng · 1 dưới ngưỡng · 2 chưa học · 1 sắp học · 1 cần tự học · 1 chưa đủ dữ liệu". It said
 * "· 0 sắp học · 0 chưa đủ dữ liệu" and left the skills below the threshold or not studied out. `summaryText` is not read.
 */
export function careerSummaryText(career: Partial<Pick<CareerResult, "summaryText">> & { requirements: readonly (Pick<CareerRequirementResult, "status"> & { noDataReason?: CareerRequirementResult["noDataReason"] })[] }): string {
  const count = (keep: (req: (typeof career.requirements)[number]) => boolean) => career.requirements.filter(keep).length;
  const parts: [number, string][] = [
    [count((req) => req.status === "below"), "dưới ngưỡng"],
    [count((req) => req.status === "not_studied"), "chưa học"],
    [count((req) => req.status === "upcoming"), "sắp học"],
    [count(needsSelfStudy), "cần tự học"],
    [count((req) => req.status === "no_data" && !needsSelfStudy(req)), "chưa đủ dữ liệu"],
  ];
  return [`Đạt ${count((req) => req.status === "met")}/${career.requirements.length} kỹ năng`,
    ...parts.filter(([value]) => value > 0).map(([value, label]) => `${value} ${label}`)].join(" · ");
}
/** "x/y kỹ năng có điểm" from the requirements (comp-calc-v17's dataText; a stored "x/y kỹ năng có dữ liệu" is not shown). */
export const careerDataText = (career: { requirements: readonly Pick<CareerRequirementResult, "score">[] }) =>
  `${career.requirements.filter((req) => req.score !== null).length}/${career.requirements.length} kỹ năng có điểm`;

/**
 * Glyph + text + colour of a career requirement. Green/red/amber only for met and gaps; never red for missing data.
 * A skill only another specialty's courses teach is "Cần tự học", not missing data. With its score and threshold, the
 * shortfall adds up with the shown score (deficitText); the term of "Sắp học" reads like termLabel (2026-10-25 audit).
 */
export function gapStatusDisplay(req: Pick<CareerRequirementResult, "status" | "deficit" | "upcomingTerm" | "exemptOnly">
  & { noDataReason?: CareerRequirementResult["noDataReason"]; score?: number | null; threshold?: number | null }): { tone: StatusTone; glyph: string; text: string } {
  switch (req.status) {
    case "met": return { tone: "pass", glyph: "✓", text: req.exemptOnly ? "Đạt ngưỡng · miễn/công nhận" : "Đạt ngưỡng" };
    case "below": return { tone: "fail", glyph: "✗", text: deficitText(req.deficit, req) };
    case "not_studied": return { tone: "unknown", glyph: "!", text: "Chưa học" };
    case "upcoming": return { tone: "neutral", glyph: "○", text: upcomingText(req.upcomingTerm) };
    default: return needsSelfStudy(req)
      ? { tone: "unknown", glyph: "!", text: "Cần tự học" }
      : { tone: "neutral", glyph: "?", text: "Chưa đủ dữ liệu" };
  }
}

const STATUS_ORDER: Record<CareerRequirementResult["status"], number> = { below: 0, not_studied: 1, upcoming: 2, no_data: 3, met: 4 };
/** Bắt buộc first, then the largest shortfall first (spec §11.4). */
export function sortRequirements<T extends Pick<CareerRequirementResult, "isRequired" | "status" | "deficit" | "title">>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => Number(b.isRequired) - Number(a.isRequired)
    || STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
    || (b.deficit ?? 0) - (a.deficit ?? 0)
    || a.title.localeCompare(b.title, "vi"));
}
/**
 * "Kỹ năng còn thiếu": below the threshold, not studied, "Cần tự học" or "Chưa đủ dữ liệu" — the skills the student has to act
 * on. "Sắp học" comes with the plan and is not one of them (2026-10-25 audit: the toggle of the detailed report counted it,
 * the summary list did not; both use this rule and these words now).
 */
export const isGap = (req: Pick<CareerRequirementResult, "status">) => req.status === "below" || req.status === "not_studied" || req.status === "no_data";

/** "a", "a, b và c", or the first three and "và n kỹ năng khác". */
const nameList = (names: readonly string[]) => names.length > 3 ? `${names.slice(0, 3).join(", ")} và ${names.length - 3} kỹ năng khác` : joinWords(names);
/**
 * What "Kỹ năng còn thiếu" says when no skill is missing (isGap). It never says every skill is reached while skills without a
 * score count 0 in the fit (user 2026-10-30: "✓ Bạn đã đạt mọi kỹ năng" beside "51/100 · Ít phù hợp"): the "Sắp học" skills,
 * the only ones isGap leaves out, are named with what they do to the score. `zero` is null when every skill is reached.
 */
export function noGapText(career: Pick<CareerResult, "requirements">): { met: string; zero: string | null } {
  const ahead = sortRequirements(career.requirements).filter((req) => req.status === "upcoming").map((req) => req.skillName ?? req.title);
  if (!ahead.length) return { met: "Bạn đã đạt mọi kỹ năng của vị trí nghề nghiệp này.", zero: null };
  const level = fitLevelOf(career);
  const effect = level === "insufficient_data" ? "nên chưa đủ dữ liệu để xếp mức phù hợp"
    : `kéo điểm phù hợp xuống ${formatScore(fitScoreOf(career.requirements))}/100`;
  return {
    met: "Các kỹ năng đã có điểm đều đạt ngưỡng.",
    zero: `${nameList(ahead)} chưa có điểm (sắp học) nên đang tính 0, ${effect}; điểm sẽ tăng khi bạn học các học phần đó.`,
  };
}

/**
 * "Điểm phù hợp" 0–100 (comp-calc-v11, user 2026-10-22: "Sao lại 100% tròn nhỉ tại vì nó chỉ chấm 92
 * điểm và sửa lại thành đơn vị điểm"): the career's skills averaged like a score, Bắt buộc counted
 * twice; a met or below skill counts its score, a skill without a score 0 — not studied, "Cần tự học" or
 * "Chưa đủ dữ liệu" alike (comp-calc-v14, user 2026-10-24: "Tính đủ mọi kỹ năng") and "Sắp học" too (v15,
 * 2026-10-25: "sắp học là 0 luôn đi"); only exempt-only skills are left out. Read from the stored requirements,
 * so older results show it too.
 * Mirrors the API's fitScoreOf (constants.ts).
 */
export function fitScoreOf(requirements: readonly Pick<CareerRequirementResult, "status" | "score" | "coefficient">[]): number | null {
  let sum = 0, weight = 0;
  for (const req of requirements) {
    const value = req.status === "met" || req.status === "below" ? req.score : 0;
    if (value === null) continue;
    sum += req.coefficient * value;
    weight += req.coefficient;
  }
  return weight > 0 ? Math.floor((sum / weight) * 100 + 1e-9) / 100 : null;
}
/**
 * The fit level: the điểm phù hợp on the bounds of the competency levels (user, 2026-10-22: "Đồng bộ
 * cái mức phù hợp bên này thành tương tự của phần đánh giá năng lực"): Rất phù hợp ≥ 90, Phù hợp ≥ 80,
 * Trung bình ≥ 62,5, Ít phù hợp ≥ 50, Không phù hợp; "Chưa đủ dữ liệu" when the career has no skill the score
 * can count (v15). Same as the engine's fitCodeOf (FIT_MIN_DATA_SHARE); the share is
 * read from the requirements (fitDataShareOf), not the stored dataShare, so older results show the same level.
 */
export type FitLevel = "very_fit" | "fit" | "average" | "low_fit" | "not_fit" | "insufficient_data";
/** Share of the coefficients the fit score counts: everything but exempt-only skills (v15). Mirrors the API's fitDataShareOf. */
export function fitDataShareOf(requirements: readonly Pick<CareerRequirementResult, "status" | "score" | "coefficient">[]): number {
  let total = 0, counted = 0;
  for (const req of requirements) {
    total += req.coefficient;
    if (!(req.status === "met" && req.score === null)) counted += req.coefficient;
  }
  return total > 0 ? Math.round((counted / total) * 10000) / 10000 : 0;
}
export function fitLevelOf(career: Pick<CareerResult, "requirements">): FitLevel {
  const score = fitScoreOf(career.requirements);
  if (score === null || fitDataShareOf(career.requirements) + 1e-9 < 0.5) return "insufficient_data";
  const t = LEVEL_THRESHOLDS;
  const reaches = (bound: number) => score + 1e-9 >= bound;
  return reaches(t.excellent) ? "very_fit" : reaches(t.proficient) ? "fit" : reaches(t.good) ? "average" : reaches(t.basic) ? "low_fit" : "not_fit";
}

export const FIT_LABELS: Record<FitLevel, string> = {
  very_fit: "Rất phù hợp", fit: "Phù hợp", average: "Trung bình", low_fit: "Ít phù hợp", not_fit: "Không phù hợp", insufficient_data: "Chưa đủ dữ liệu",
};
/**
 * "Thang mức phù hợp" of the gap page: the five levels only, like "Thang mức năng lực" (2026-10-22;
 * "Chưa đủ dữ liệu" is no level and is explained under the scale when it is the student's). Each text names the score band
 * on the competency levels, never the skills' statuses (2026-10-25 audit: a career whose 4 skills were all met read "một
 * số kỹ năng còn dưới ngưỡng hoặc chưa học").
 */
export const FIT_SCALE: readonly { code: Exclude<FitLevel, "insufficient_data">; label: string; range: string; text: string }[] = [
  { code: "very_fit", label: FIT_LABELS.very_fit, range: "từ 90", text: "Điểm trung bình các kỹ năng của vị trí nghề nghiệp ở mức Xuất sắc (từ 90)." },
  { code: "fit", label: FIT_LABELS.fit, range: "80 đến dưới 90", text: "Điểm trung bình các kỹ năng của vị trí nghề nghiệp ở mức Giỏi (80 đến dưới 90)." },
  { code: "average", label: FIT_LABELS.average, range: "62,5 đến dưới 80", text: "Điểm trung bình các kỹ năng của vị trí nghề nghiệp ở mức Khá (62,5 đến dưới 80)." },
  { code: "low_fit", label: FIT_LABELS.low_fit, range: "50 đến dưới 62,5", text: "Điểm trung bình các kỹ năng của vị trí nghề nghiệp ở mức Trung bình (50 đến dưới 62,5)." },
  { code: "not_fit", label: FIT_LABELS.not_fit, range: "dưới 50", text: "Điểm trung bình các kỹ năng của vị trí nghề nghiệp ở mức Yếu (dưới 50)." },
];
export const fitLabelOf = (career: Pick<CareerResult, "requirements">) => FIT_LABELS[fitLevelOf(career)];
/** Ramp step of a fit level, like levelStep (5 = Rất phù hợp … 1 = Không phù hợp; 0 = Chưa đủ dữ liệu). */
export function fitStep(level: FitLevel): 0 | 1 | 2 | 3 | 4 | 5 {
  return level === "insufficient_data" ? 0 : (5 - FIT_SCALE.findIndex((item) => item.code === level)) as 1 | 2 | 3 | 4 | 5;
}

/**
 * The colour of a level or fit badge (user 2026-10-30: "Ít phù hợp" was green, "Trung bình" green on one page and blue on
 * another): one colour per word everywhere (display-format meaningOf), so Trung bình is amber as a level and as a fit. A badge
 * without a score (Sắp học, Chưa học, Chưa có điểm, miễn/công nhận, Chưa đủ dữ liệu) has none.
 */
export function levelMeaning(level: LevelCode | DisplayLevel | null | undefined): Meaning {
  return level && level in LEVEL_LABELS ? meaningOf(LEVEL_LABELS[level as ScoredLevel]) : "none";
}
export const fitMeaning = (level: FitLevel): Meaning => (level === "insufficient_data" ? "none" : meaningOf(FIT_LABELS[level]));

export function eligibilityDisplay(eligibility: Eligibility, missing: { code: string; name: string | null }[]): { tone: StatusTone; glyph: string; text: string } {
  if (eligibility === "eligible") return { tone: "pass", glyph: "✓", text: "Đủ điều kiện đăng ký" };
  if (eligibility === "not_eligible") return { tone: "unknown", glyph: "⚠", text: missing.length ? `Cần học trước ${missing.map((m) => m.name ? `${m.name} (${m.code})` : m.code).join(", ")}` : "Chưa đủ điều kiện" };
  return { tone: "neutral", glyph: "?", text: "Cần xác nhận điều kiện với Khoa" };
}

export const COURSE_STATE_LABELS: Record<CourseState, string> = {
  passed: "Đạt", failed: "Không đạt", exempt: "Miễn/công nhận", graded_unknown: "Có điểm, chưa rõ kết quả",
  in_progress: "Đang học", not_taken: "Chưa học", not_in_curriculum: "Ngoài CTĐT",
};

/**
 * Where the student stands with a suggested course, in words: whether it was taken, its score and
 * what that means ("Đã học, đạt · điểm 6,5 (C+)", "Đã học, chưa đạt · điểm 3 (F) — cần học lại", "Chưa học").
 */
export function courseStanding(course: Pick<SupportCourse, "state" | "score10" | "letter">): { tone: StatusTone; text: string } {
  const score = course.score10 !== null ? ` · điểm ${formatNumber(course.score10)}${course.letter ? ` (${course.letter})` : ""}` : course.letter ? ` · ${course.letter}` : "";
  switch (course.state) {
    case "passed": return { tone: "pass", text: `Đã học, đạt${score}` };
    case "failed": return { tone: "fail", text: `Đã học, chưa đạt${score} — cần học lại` };
    case "exempt": return { tone: "pass", text: "Miễn/công nhận" };
    case "in_progress": return { tone: "neutral", text: "Đang học" };
    case "graded_unknown": return { tone: "unknown", text: `Chưa rõ kết quả${score}` };
    default: return { tone: "neutral", text: "Chưa học" };
  }
}

/**
 * The courses a skill's score comes from (user 2026-10-30: "Nhiều kỹ năng cùng đúng 68 điểm … Nên ghi môn làm minh chứng cạnh
 * từng điểm"): the scored evidence courses, largest share first, each as "Name (6,8 · C+)" with the grade printed on the
 * transcript; at most `max`, and how many more there are.
 */
export function scoreSources(skill: Pick<SkillResult, "evidenceCourses">, courses: ReadonlyMap<string, Pick<AssessmentResult["courses"][number], "name" | "score10" | "letter">>, max = 2): { names: string[]; more: number } {
  const rows = skill.evidenceCourses.filter((row) => row.role === "score")
    .sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.contribution - a.contribution || a.code.localeCompare(b.code));
  const names = rows.slice(0, max).map((row) => gradedCourseText(courses.get(row.code) ?? { name: row.code, score10: null, letter: null }));
  return { names, more: Math.max(0, rows.length - max) };
}
/** "Lập trình web (6,8 · C+)": a course with the grade printed on the transcript (hệ 10, then the letter). */
export function gradedCourseText(course: { name: string; score10: number | null; letter: string | null }): string {
  const grade = course.score10 !== null ? `${formatNumber(course.score10)}${course.letter ? ` · ${course.letter}` : ""}` : course.letter;
  return `${course.name}${grade ? ` (${grade})` : ""}`;
}
/** "Từ Lập trình web (6,8 · C+), Cơ sở dữ liệu (7,5 · B) và 1 học phần khác"; "" without a scored course. */
export const scoreSourcesText = (sources: { names: string[]; more: number }) =>
  !sources.names.length ? "" : `Từ ${sources.more ? `${sources.names.join(", ")} và ${sources.more} học phần khác` : joinWords(sources.names)}`;

/**
 * The course plans that fit the result: with a target career, only its met skills below Giỏi (Thành thạo before comp-calc-v10)
 * ("deepen", comp-calc-v7); without one, the skills below Khá ("strengthen"; v6 plans have no purpose
 * and are of that kind). Weak skills outside the chosen career are never advised on.
 */
export function plansFor(result: Pick<AssessmentResult, "career" | "skillPlans">): SkillPlan[] {
  const purpose = result.career ? "deepen" : "strengthen";
  return (result.skillPlans ?? []).filter((plan) => (plan.purpose ?? "strengthen") === purpose);
}

/** Career requirement skills by key: the AI's improvements about them belong on the gap page too. */
export const careerSkillKeys = (result: Pick<AiCommentContext, "career">): Set<string> =>
  new Set((result.career?.requirements ?? []).map((req) => req.skillKey).filter((key): key is string => Boolean(key)));

/** " (mức Khá)" after a threshold that opens a level, else "". */
const thresholdLevelName = (value: number) => {
  const level = LEVEL_SCALE.find((item) => item.code !== "needs_work" && LEVEL_THRESHOLDS[item.code] === value);
  return level ? ` (mức ${level.label})` : "";
};

/**
 * "Ngưỡng đạt: …" of the gap page, read from the stored thresholds, so a result keeps the ones it was computed with until the
 * student runs it again: Ưu tiên 70 and Bắt buộc 85 before comp-calc-v10 (no level starts there), 62,5 and 80 from v10, Khá
 * 62,5 for both since v25 (user 2026-11-16: "cài ở tất cả ở mức khá").
 */
export function careerThresholdsLine(career: Pick<CareerResult, "requirements">, calcVersion?: string | null): string {
  const version = Number(/^comp-calc-v(\d+)$/.exec(calcVersion ?? "")?.[1]);
  // A career with one kind of requirement: the other threshold of the same version (v25: 62,5/62,5; v10: 62,5/80; before: 70/85).
  const pairs = [{ preferred: LEVEL_THRESHOLDS.good, required: LEVEL_THRESHOLDS.proficient }, { preferred: 70, required: 85 }];
  const stored = (required: boolean) => career.requirements.find((req) => req.isRequired === required)?.threshold;
  const pair = version >= 25 ? { preferred: LEVEL_THRESHOLDS.good, required: LEVEL_THRESHOLDS.good }
    : pairs.find((item) => item.preferred === stored(false) || item.required === stored(true)) ?? pairs[0]!;
  const of = (required: boolean, fallback: number) => stored(required) ?? fallback;
  const preferred = of(false, pair.preferred), required = of(true, pair.required);
  if (preferred === required) return `Ngưỡng đạt: kỹ năng Bắt buộc và Ưu tiên đều từ ${formatScore(required)}${thresholdLevelName(required)}.`;
  return `Ngưỡng đạt: kỹ năng Ưu tiên từ ${formatScore(preferred)}${thresholdLevelName(preferred)}, kỹ năng Bắt buộc từ ${formatScore(required)}${thresholdLevelName(required)}.`;
}

/**
 * comp-calc-v25 (user 2026-11-16): every career skill needs Khá (62,5), Bắt buộc too. A result stored before keeps its higher
 * Bắt buộc threshold (80 from v10, 85 before) until "Đánh giá lại": the note that says so, or null.
 */
export function requiredThresholdOutdatedText(result: Pick<AssessmentResult, "career">): string | null {
  const stored = result.career?.requirements.find((req) => req.isRequired && req.threshold > LEVEL_THRESHOLDS.good + 1e-9)?.threshold;
  if (stored === undefined) return null;
  return `Kết quả này được tính khi kỹ năng Bắt buộc còn cần từ ${formatScore(stored)} điểm${thresholdLevelName(stored)}. `
    + `Nay mọi kỹ năng của vị trí nghề nghiệp chỉ cần từ ${formatScore(LEVEL_THRESHOLDS.good)}${thresholdLevelName(LEVEL_THRESHOLDS.good)}. Bấm “Đánh giá lại” để cập nhật.`;
}

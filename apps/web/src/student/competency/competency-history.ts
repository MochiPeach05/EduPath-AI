// The competency and the career skills at the end of each graded term (STU-COMP-07, STU-GAP-07).
import type { AssessmentResult, CareerRequirementResult, HistoryPoint } from "../../shared/competency-assessment-types";
import { scoreText, termName } from "../../shared/display-format";
import { shownScore, tenths, formatDifference } from "./competency-format";
import { sortRequirements } from "./competency-career";

/* ------------------------------------------------- history (STU-COMP-07) */

type HistoryRow = HistoryPoint & {
  /** Change of the overall score from the previous term with a score, as the page shows the scores (tenths, rounded down). */
  change: number | null;
  /** The newest term: the result shown everywhere else on the page. */
  latest: boolean;
};
type HistoryYear = { schoolYear: string; rows: HistoryRow[]; end: HistoryRow };

const shown = (score: number | null) => score === null ? null : shownScore(score);

/** The history grouped by school year, oldest first, each term with its change from the term before. */
export function historyYears(history: readonly HistoryPoint[]): HistoryYear[] {
  const years: HistoryYear[] = [];
  let previous: number | null = null;
  history.forEach((point, index) => {
    const score = shown(point.overall.score);
    const row: HistoryRow = { ...point, change: score !== null && previous !== null ? tenths(score - previous) : null, latest: index === history.length - 1 };
    if (score !== null) previous = score;
    const year = years.at(-1);
    if (year && year.schoolYear === point.schoolYear) { year.rows.push(row); year.end = row; }
    else years.push({ schoolYear: point.schoolYear, rows: [row], end: row });
  });
  return years;
}

/** "HK1 2023–2024", like every other term on the page (termName). */
export const historyTermName = (point: Pick<HistoryPoint, "term" | "semester" | "schoolYear">) =>
  /^HK\d{3}$/.test(point.term) ? termName(point.term) : `HK${point.semester} ${point.schoolYear}`;
const termInWords = historyTermName;

/** One sentence on the overall trend from the first term with a score to the newest one; null with fewer than two. */
export function historySentence(history: readonly HistoryPoint[]): string | null {
  const scored = history.filter((point) => point.overall.score !== null);
  if (scored.length < 2) return null;
  const first = scored[0]!, last = scored.at(-1)!;
  const from = shown(first.overall.score)!, to = shown(last.overall.score)!;
  const best = scored.reduce((top, point) => shown(point.overall.score)! > shown(top.overall.score)! ? point : top, first);
  const trend = to > from ? `tăng từ ${scoreText(from)} (${termInWords(first)}) lên ${scoreText(to)} (${termInWords(last)})`
    : to < from ? `giảm từ ${scoreText(from)} (${termInWords(first)}) xuống ${scoreText(to)} (${termInWords(last)})`
      : `giữ ở mức ${scoreText(to)} từ ${termInWords(first)} đến ${termInWords(last)}`;
  const peak = best !== first && best !== last && shown(best.overall.score)! > Math.max(from, to) ? ` Cao nhất là ${scoreText(shown(best.overall.score)!)} vào ${termInWords(best)}.` : "";
  return `Điểm năng lực tổng ${trend}.${peak}`;
}

/* ------------------------------------------------- STU-GAP-07: career skills by term */

type GapHistoryRow = {
  requirementId: string; name: string; priorityLabel: string; isRequired: boolean; threshold: number;
  /** One cell per point: the score as the page shows it (tenths, rounded down) and the status of that term. */
  cells: { term: string; score: number | null; status: CareerRequirementResult["status"] | null }[];
  /** Latest scored cell − first scored cell; null with fewer than two scored cells. */
  change: number | null;
};
type GapHistory =
  | { state: "empty" }
  | { state: "outdated" }
  | { state: "ready"; points: HistoryPoint[]; rows: GapHistoryRow[]; sentence: string };

/**
 * "Theo dõi mức độ cải thiện kỹ năng": every career skill at the end of each graded term. Null without a
 * career; "outdated" for results computed before comp-calc-v9 (no career in the history).
 */
export function gapHistory(result: Pick<AssessmentResult, "career" | "history">): GapHistory | null {
  const career = result.career;
  if (!career) return null;
  if (!result.history?.length) return { state: "empty" };
  const points = result.history.filter((point) => point.career);
  if (points.length !== result.history.length) return { state: "outdated" };
  const rows = sortRequirements(career.requirements).map((req): GapHistoryRow => {
    const cells = points.map((point) => {
      const cell = point.career!.requirements.find((item) => item.requirementId === req.requirementId);
      return { term: point.term, score: shown(cell?.score ?? null), status: cell?.status ?? null };
    });
    const scored = cells.filter((cell) => cell.score !== null);
    return {
      requirementId: req.requirementId, name: req.skillName ?? req.title, priorityLabel: req.priorityLabel, isRequired: req.isRequired, threshold: req.threshold,
      cells, change: scored.length >= 2 ? tenths(scored.at(-1)!.score! - scored[0]!.score!) : null,
    };
  });
  const first = points[0]!, last = points.at(-1)!;
  const from = first.career!.met, to = last.career!.met, total = last.career!.total;
  const best = rows.reduce<GapHistoryRow | null>((top, row) => row.change !== null && row.change > 0 && (!top || row.change > top.change!) ? row : top, null);
  const sentence = points.length < 2
    ? `Mới có ${termInWords(last)} có điểm nên chưa so sánh được; ${to}/${total} kỹ năng của vị trí nghề nghiệp đạt ngưỡng.`
    : `Từ ${termInWords(first)} đến ${termInWords(last)}, số kỹ năng của vị trí nghề nghiệp đạt ngưỡng ${to > from ? `tăng từ ${from} lên ${to}` : to < from ? `giảm từ ${from} xuống ${to}` : `giữ ở ${to}`}/${total}.`
      + (best ? ` Tăng nhiều nhất: ${best.name} (${formatDifference(best.change!)} điểm).` : "");
  return { state: "ready", points, rows, sentence };
}

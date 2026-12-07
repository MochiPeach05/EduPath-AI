// Numbers, terms and word lists as the competency pages write them.
import { scoreText, termName } from "../../shared/display-format";

/* ------------------------------------------------------------- formatting */

const integer = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const oneDecimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
/**
 * Scores are classified unrounded by the engine and shown with scoreText (display-format.ts): one decimal at most, rounded
 * DOWN to the tenth, so a shown score never crosses a level or threshold it has not reached (89,96 shows 89,9) and every page
 * prints the same number (user 2026-10-30: Năng lực chung read 59,8 on Tổng quan and 59 here).
 */
export const formatScore = (value: number | null | undefined) => (value === null || value === undefined ? "—" : scoreText(value));
export const formatNumber = (value: number | null | undefined) => value === null || value === undefined ? "—" : decimal.format(value);
export const formatPercent = (share: number | null | undefined) => share === null || share === undefined ? "—" : `${integer.format(share * 100)}%`;
/** "HK253" → "HK3 2025–2026" (termName, the one way terms are written); no term is "Chưa xếp lịch". */
export const termLabel = (term: string | null | undefined): string => (term ? termName(term) : "Chưa xếp lịch");
/** "Sắp học · HK3 2026–2027": a skill or course still to come, its term written like termLabel (2026-10-25 audit, "Sắp học · HK263" before). */
export const upcomingText = (term: string | null | undefined) => (term ? `Sắp học · ${termLabel(term)}` : "Sắp học");

/** The value formatScore prints, as a number: rounded down to the tenth (84,66 → 84,6; 62,49 → 62,4), like scoreText. */
export const shownScore = (value: number): number => Math.floor(value * 10 + 1e-9) / 10;
export const tenths = (value: number) => Math.round(value * 10) / 10;

/** A number of points with at most one decimal ("19,5", "6"). */
export const formatPoints = (value: number) => oneDecimal.format(tenths(value));

/** A difference with its sign: "+10,5", "−19,5" (a real minus sign, like the history's changes), "0". */
export const formatDifference = (value: number) => (value > 0 ? `+${formatPoints(value)}` : value < 0 ? `−${formatPoints(-value)}` : "0");

/** "a", "a và b", "a, b và c". */
export const joinWords = (words: readonly string[]) => words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} và ${words.at(-1)}`;

// Numbers, GPAs and terms as the #graduation page writes them, the tones and labels of statuses and course states, and group names inside a sentence.
import { termName } from "../../shared/display-format";
import { foldText } from "../../shared/text";
import type { GradCourseState, GradStatus, GraduationCourseRow, GraduationGroupEvaluation } from "./student-graduation-types";

/* ------------------------------------------------------------- formatting */

const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const twoDecimals = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Credits, course counts and scores: vi-VN, at most 2 decimals, whole numbers without decimals. */
export const formatNumber = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : decimal.format(value);

/** A GPA with 2 decimals, rounded half up like the AI prompt (formatNumber in competency-assessment/ai/prompt-text.ts). */
export const formatGpa = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? "—" : twoDecimals.format(Math.round(value * 100) / 100);

/**
 * The GPA to show for a condition: rounded like the AI prompt, except that a failing GPA whose
 * rounding would reach the requirement (1,996 for 2,00) is rounded down instead (1,99).
 */
export function shownGpa(actual: number, required: number | null, status: GradStatus): number {
  const rounded = Math.round(actual * 100) / 100;
  return status === "fail" && required !== null && rounded >= required ? Math.floor(actual * 100 + 1e-9) / 100 : rounded;
}

/** A GPA shortfall rounded UP to 2 decimals, the rule of the AI prompt (a 1e-9 tolerance absorbs float noise). */
const gpaShortfall = (remaining: number): number => Math.ceil(remaining * 100 - 1e-9) / 100;
export const formatGpaShortfall = (remaining: number): string => twoDecimals.format(gpaShortfall(remaining));

/** "HK253" → "HK3 2025–2026", the one way students read a term (user review 2026-10-30); other shapes are shown as they are. */
export function termText(term: string | null | undefined): string | null {
  return term ? termName(term.trim()) : null;
}

/* ----------------------------------------------------------------- labels */

export type Tone = "pass" | "fail" | "unknown" | "info" | "neutral";
/** Class of a tone: the shared sg-status-* colours for pass/fail/unknown, page tones otherwise. */
export const toneClass = (tone: Tone): string => tone === "info" ? "sg-tone-info" : tone === "neutral" ? "sg-tone-neutral" : `sg-status-${tone}`;

export const STATUS_DISPLAY: Record<GradStatus, { glyph: string; label: string; tone: Tone }> = {
  pass: { glyph: "✓", label: "Đạt", tone: "pass" },
  fail: { glyph: "✗", label: "Chưa đạt", tone: "fail" },
  unknown: { glyph: "?", label: "Chưa xác định", tone: "unknown" },
};

export const COURSE_STATES: Record<GradCourseState, { glyph: string; label: string; tone: Tone }> = {
  passed: { glyph: "✓", label: "Đã đạt", tone: "pass" },
  exempt: { glyph: "✓", label: "Miễn thi (MT)", tone: "pass" },
  failed: { glyph: "✗", label: "Chưa đạt", tone: "fail" },
  in_progress: { glyph: "◐", label: "Đang học", tone: "info" },
  graded_unknown: { glyph: "?", label: "Chưa rõ kết quả", tone: "unknown" },
  not_taken: { glyph: "○", label: "Chưa học", tone: "neutral" },
};

export const isPassedState = (state: GradCourseState) => state === "passed" || state === "exempt";

/** "Chưa đạt (đã học 2 lần)" for repeated failures, otherwise the state label. */
export function courseStateText(row: Pick<GraduationCourseRow, "state" | "attempts">): string {
  const label = COURSE_STATES[row.state].label;
  return row.state === "failed" && row.attempts > 1 ? `${label} (đã học ${row.attempts} lần)` : label;
}

/**
 * The group as the standard names it ("Nhóm tự chọn TC306"). The CTĐT elective code (TC406) is not
 * shown: the standard's and the CTĐT's elective codes are not in sync yet (user, 2026-10-18).
 */
export function groupTitle(group: Pick<GraduationGroupEvaluation, "label">): string {
  return group.label;
}

/** Text continued after a colon or inside a sentence: the first letter in lower case, unless it starts with an acronym ("PDF …", "TC306 …"). */
export function lowerFirst(text: string): string {
  const value = text.normalize("NFC").trim();
  const first = value.split(/\s/, 1)[0] ?? "";
  return first.length > 1 && first === first.toUpperCase() ? value : value.charAt(0).toLowerCase() + value.slice(1);
}

/** A group name inside a sentence: "Nhóm bắt buộc" → "nhóm bắt buộc", "Học phần bắt buộc" → "nhóm học phần bắt buộc". */
export function groupInSentence(title: string): string {
  const text = title.normalize("NFC").trim();
  return /^nhóm\s/i.test(text) ? `nhóm${text.slice(4)}` : `nhóm ${lowerFirst(text)}`;
}

export const unitWord = (unit: "môn" | "TC") => unit === "TC" ? "tín chỉ" : "môn";

/** Course names compared without accents, case or extra spaces ("Đồ án Tốt nghiệp" → "do an tot nghiep"). */
export const foldName = (text: string) => foldText(text).replace(/\s+/g, " ").trim();

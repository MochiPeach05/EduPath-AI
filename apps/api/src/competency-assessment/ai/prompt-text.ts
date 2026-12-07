// How the AI prompts write text: names made safe for the model, and numbers, GPAs and terms as the pages print them.
import { termName } from "../../term-name.js";
import type { NamedScore, NumberFacts } from "./validate.js";
import { escapeRegExp } from "../../text.js";

/** The 24 special tokens of the Gemma 4 tokenizer (tokenizer.json added_tokens). */
export const GEMMA_SPECIAL_TOKENS: readonly string[] = [
  "<pad>", "<eos>", "<bos>", "<unk>", "<mask>",
  "<|tool>", "<tool|>", "<|tool_call>", "<tool_call|>", "<|tool_response>", "<tool_response|>",
  '<|"|>', "<|think|>", "<|channel>", "<channel|>", "<|turn>", "<turn|>",
  "<|image>", "<|audio>", "<|image|>", "<|audio|>", "<image|>", "<audio|>", "<|video|>"
];

const SPECIAL_TOKEN_PATTERN = new RegExp(
  [...GEMMA_SPECIAL_TOKENS].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|") + "|<\\||\\|>",
  "gi"
);

/** Default cap for one name/label field. */
const NAME_MAX_LENGTH = 120;

/**
 * Makes a DB/OCR string safe to embed in the prompt: control characters and line breaks
 * become spaces, Gemma special-token strings (and any '<|' / '|>') are removed until none
 * remain, ASCII double quotes become single quotes, whitespace collapses, length is capped.
 * '#' is kept ("C#/C++").
 */
export function sanitizeText(value: unknown, max = NAME_MAX_LENGTH): string {
  let text = typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
  text = text.normalize("NFC").replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\p{Cf}+/gu, "");
  let previous: string;
  do {
    previous = text;
    text = text.replace(SPECIAL_TOKEN_PATTERN, "");
  } while (text !== previous);
  text = text.replace(/"/g, "'").replace(/\s+/g, " ").trim();
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, Math.max(0, max - 1)).join("").trimEnd() + "…";
}

/** Numbers are written the way the student pages print them: up to 2 decimals, comma separator. */
export function formatNumber(value: number, digits = 2): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return String(rounded).replace(".", ",");
}
/**
 * A 0–100 score (skill, group, overall, career threshold, điểm phù hợp) exactly as every page shows it (web display-format.ts
 * scoreText, 2026-10-30): at most one decimal, rounded DOWN to the tenth so a level bound is never shown as reached before it
 * is: 69,94 → "69,9", 89,96 → "89,9", 62,5 → "62,5", 85 → "85". comp-v14: a whole number before (69,9 was sent as 69).
 */
export function formatScore(value: number): string {
  return formatNumber(shownScore(value), 1);
}
/** The number formatScore writes (web shownScore). */
function shownScore(value: number): number {
  return Math.floor(value * 10 + 1e-9) / 10;
}
/** A 0–100 score with its scale, "69,9/100", as the data blocks write it (comp-v14, roadmap-v14, assistant-v10). */
export const formatScoreOf100 = (value: number) => `${formatScore(value)}/100`;
/**
 * A career shortfall as the page shows it (web deficitText): with the score and threshold, the threshold minus the score as
 * shown, so "ngưỡng 62,5/100 | điểm 43/100 | thiếu 19,5 điểm" adds up (2026-10-25 audit: it sent "thiếu 19"); else the
 * deficit rounded up to the tenth. At least 0,1: a score below its threshold always lacks something.
 */
export function formatDeficit(deficit: number, score?: number | null, threshold?: number): string {
  const shortfall = typeof score === "number" && typeof threshold === "number"
    ? Math.round((threshold - shownScore(score)) * 10) / 10
    : Math.ceil(deficit * 10 - 1e-9) / 10;
  return formatNumber(Math.max(0.1, shortfall), 1);
}
/**
 * A GPA as the graduation page and the transcript print it (web formatGpa): two decimals, rounded half up: 2,8 → "2,80",
 * 3,1 → "3,10", 2,456 → "2,46". The graduation advice and the roadmap write it with its scale, "2,80/4".
 */
export function formatGpa(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2).replace(".", ",");
}
/**
 * The GPA to show against a minimum (web shownGpa): rounded like formatGpa, except that a GPA below the minimum whose
 * rounding would reach it (1,996 against 2,00) is rounded down (1,99), so it never reads as met.
 */
export function shownGpa(actual: number, required: number | null, below = required !== null && actual < required): number {
  const rounded = Math.round(actual * 100) / 100;
  return below && required !== null && rounded >= required ? Math.floor(actual * 100 + 1e-9) / 100 : rounded;
}
/** A GPA shortfall as the graduation page writes it (web formatGpaShortfall): rounded UP to two decimals, "0,15". */
export const formatGpaShortfall = (value: number) => formatGpa(Math.ceil(value * 100 - 1e-9) / 100);

/**
 * "HK253" -> "học kỳ 3 năm học 2025–2026" (HKyyS: yy = start year % 100); anything else is returned sanitized. The
 * comment writes terms with termNameOf since comp-v13; the graduation advice still imports this one.
 */
export function termText(term: string | null | undefined): string {
  if (!term) return "chưa xếp lịch";
  const match = /^HK(\d{2})(\d)$/.exec(term.trim());
  if (!match) return sanitizeText(term, 40);
  const start = 2000 + Number(match[1]);
  return `học kỳ ${match[2]} năm học ${start}–${start + 1}`;
}
export const TERM_CODE = /^HK\d{2}[1-3]$/;
/** "HK253" -> "HK3 2025–2026", the way the student pages write a term (comp-v13); anything else is returned sanitized. */
export function termNameOf(term: string | null | undefined): string {
  if (!term) return "chưa xếp lịch";
  return TERM_CODE.test(term.trim()) ? termName(term.trim()) : sanitizeText(term, 40);
}
/** The term after HKyyS: HK261 → HK262, HK263 → HK271. */
export function termAfter(code: string): string {
  const year = Number(code.slice(2, 4)), semester = Number(code.slice(4));
  return semester < 3 ? `HK${code.slice(2, 4)}${semester + 1}` : `HK${String((year + 1) % 100).padStart(2, "0")}1`;
}

/** The names a sentence gives the cumulative GPA (the roadmap and the graduation advice name its score by them). */
export const GPA_NAMES = ["điểm trung bình tích lũy", "điểm TB tích lũy", "điểm trung bình", "GPA"];
/**
 * comp-v14 (also roadmap-v14 and grad-advice-v5): the scores with decimals a data block writes, by what they belong to
 * (overall, groups, skills, course scores, GPA) and as written there, so "Lập trình cơ bản đạt 72" for 72,3 is caught even
 * when another skill scores 72 (validate.ts truncatedNamedScore). Only values the block shows with decimals are kept: a
 * whole score cannot lose them, and a score the block does not show was never given.
 */
export function namedScoreList(data: NumberFacts, fill: (add: (name: string, value: string) => void) => void): NamedScore[] {
  const shown = new Set(data.decimals.map((item) => item.text));
  const list: NamedScore[] = [];
  fill((name, value) => {
    const clean = sanitizeText(name);
    if (clean && shown.has(value) && !list.some((item) => item.name === clean && item.value === value)) list.push({ name: clean, value });
  });
  return list;
}

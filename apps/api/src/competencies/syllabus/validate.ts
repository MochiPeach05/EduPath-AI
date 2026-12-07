// Server-side checks of the đề cương chi tiết AI answers (2026-12-03). Strict on the shape (anything unparseable fails the
// job with invalid_ai_output), lenient per item: a bad item is dropped and the rest kept. Texts are cleaned like the other
// AI answers (control tokens, links and HTML out, lengths capped).
import { z } from "zod";
import { sanitizeText } from "../../competency-assessment/ai/prompt-text.js";
import { hasForbiddenContent } from "../../competency-assessment/ai/validate.js";
import { fold } from "../../careers/shared.js";
import { cleanNewSkillName } from "../../careers/ai-suggestions/validate.js";
import { similarSkill } from "../ai/validate.js";
import { CATALOG_LIMITS, OUTCOME_LIMITS, type CatalogGroup, type OutcomeItem, type SyllabusOutcomes } from "./prompt.js";

const raw = z.string().max(4000);
const outcomeItem = z.object({ code: z.string().max(200).optional(), text: raw }).strip();
const outcomesOutput = z.object({ knowledge: z.array(outcomeItem).max(100), skills: z.array(outcomeItem).max(100), attitudes: z.array(outcomeItem).max(100) }).strip();
const catalogOutput = z.object({ additions: z.array(z.object({ name: raw, meaning: raw.optional(), groupKey: z.string().max(16), description: raw.optional(), courses: z.array(z.string().max(16)).max(500) }).strip()).max(100) }).strip();

const words = (value: string) => fold(value.replace(/\s+/g, " ").trim());

/** One kind of outcomes: cleaned, without repeats, at most OUTCOME_LIMITS.perKind. */
function outcomeList(items: readonly z.infer<typeof outcomeItem>[]): OutcomeItem[] {
  const seen = new Set<string>();
  const out: OutcomeItem[] = [];
  for (const item of items) {
    const text = sanitizeText(item.text, OUTCOME_LIMITS.text);
    const key = words(text);
    if (!text || key.length < 4 || hasForbiddenContent(text) || seen.has(key)) continue;
    seen.add(key);
    const code = sanitizeText(item.code ?? "", OUTCOME_LIMITS.code);
    out.push({ code: /^[\p{L}\p{N}._\-/ ]*$/u.test(code) ? code : "", text });
    if (out.length >= OUTCOME_LIMITS.perKind) break;
  }
  return out;
}

/** AD-SYL-06: the outcomes of one syllabus; null when the answer has not the three lists. */
export function validateOutcomes(output: unknown): SyllabusOutcomes | null {
  const parsed = outcomesOutput.safeParse(output);
  if (!parsed.success) return null;
  return { knowledge: outcomeList(parsed.data.knowledge), skills: outcomeList(parsed.data.skills), attitudes: outcomeList(parsed.data.attitudes) };
}

/** An outcomes object read back from the database, or null. */
export function storedOutcomes(value: unknown): SyllabusOutcomes | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const list = (items: unknown): OutcomeItem[] => (Array.isArray(items) ? items : []).flatMap((item) =>
    item && typeof item === "object" && typeof (item as OutcomeItem).text === "string" ? [{ code: String((item as OutcomeItem).code ?? ""), text: (item as OutcomeItem).text }] : []);
  return { knowledge: list(record.knowledge), skills: list(record.skills), attitudes: list(record.attitudes) };
}

/** Brackets of a name open and close in order (a name cut at the length limit inside its meaning is dropped). */
function balanced(value: string): boolean {
  let depth = 0;
  for (const char of value) {
    if (char === "(") depth += 1;
    else if (char === ")" && (depth -= 1) < 0) return false;
  }
  return depth === 0;
}

const tokensOf = (value: string) => value.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** An abbreviation: two or more capital letters, digits allowed after them (MERN, CI, SIEM, ES6). */
const ABBREVIATION = /^[A-Z]{2,}[0-9]*$/;
/** A Vietnamese letter (a mark, or đ): a meaning written only in English has none. */
const VIETNAMESE_LETTER = /[ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/iu;

/**
 * The user's naming rule (16/11, said again 4/12 about "MERN stack"): a skill keeps its English name, and an abbreviation
 * that is hard to understand carries its meaning in Vietnamese in brackets after the name, "UML/BPMN (vẽ sơ đồ hệ thống
 * và quy trình)". True when a NEW name has an abbreviation that no skill of the catalog uses (so readers know it from
 * there) and no bracketed Vietnamese meaning at its end; such a name is not added.
 */
export function needsMeaning(name: string, catalogNames: readonly string[]): boolean {
  const meaning = name.match(/\(([^()]+)\)\s*$/u)?.[1] ?? "";
  if (VIETNAMESE_LETTER.test(meaning)) return false;
  const known = new Set(catalogNames.flatMap(tokensOf));
  return tokensOf(name.replace(/\([^()]*\)/gu, " ")).some((token) => ABBREVIATION.test(token) && !known.has(token));
}

const TRAILING_MEANING = /\s*\(([^()]*)\)\s*$/u;
/** The name without the meaning in brackets at its end ("CI/CD (tích hợp và triển khai liên tục)" → "CI/CD"). */
export const plainName = (name: string) => name.replace(TRAILING_MEANING, "").trim();

/** At most max characters, cut at a word end and without a trailing separator. */
function shorten(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const space = text.slice(0, max + 1).lastIndexOf(" ");
  return (space > 0 ? text.slice(0, space) : text.slice(0, max)).replace(/[\s,;:.\-–]+$/u, "");
}

/**
 * The skill's name as the catalog keeps it: the AI's plain name with the Vietnamese meaning it gave in brackets after it,
 * "CI/CD (tích hợp và triển khai liên tục)", but only for a name that has an abbreviation. A bracket the AI wrote in the
 * name itself stays when it is in Vietnamese; one in English (a list of the technologies) gives way to the meaning. The
 * meaning is shortened to fit the 100 characters of a skill name, or left out when no room is left.
 */
export function skillNameWithMeaning(name: string, meaning: string): string {
  const own = name.match(TRAILING_MEANING);
  if (own && VIETNAMESE_LETTER.test(own[1]!)) return name;
  const base = plainName(name);
  if (!tokensOf(base).some((token) => ABBREVIATION.test(token))) return name;
  const short = shorten(meaning.replace(/[()]/g, " "), Math.min(CATALOG_LIMITS.meaning, CATALOG_LIMITS.name - base.length - 3));
  return short.length >= 6 && VIETNAMESE_LETTER.test(short) ? `${base} (${short})` : name;
}

export type CatalogAddition = { name: string; groupId: string; description: string; courseIds: string[] };

/**
 * The catalog step's additions: a clean name (no "Kỹ năng" prefix) with the Vietnamese meaning of an abbreviation in
 * brackets, a known group (else the first), a description and at least one known course. Two additions that only vary one
 * name ("Lập trình PHP" and "PHP") become one, with both courses; names are compared without their meanings.
 */
export function validateCatalog(output: unknown, input: { groups: readonly CatalogGroup[]; courses: readonly { key: string; courseId: string }[] }): CatalogAddition[] | null {
  const parsed = catalogOutput.safeParse(output);
  if (!parsed.success) return null;
  const groups = new Map(input.groups.map((group) => [group.key, group.id]));
  const courses = new Map(input.courses.map((course) => [course.key, course.courseId]));
  const fallback = input.groups[0]?.id;
  const additions: CatalogAddition[] = [];
  for (const item of parsed.data.additions) {
    const cleaned = cleanNewSkillName(sanitizeText(item.name, CATALOG_LIMITS.name));
    if (!cleaned || words(cleaned).length < 2 || hasForbiddenContent(cleaned) || !balanced(cleaned)) continue;
    const meaning = sanitizeText(item.meaning ?? "", CATALOG_LIMITS.meaning * 2);
    const name = meaning && !hasForbiddenContent(meaning) ? skillNameWithMeaning(cleaned, meaning) : cleaned;
    const courseIds = [...new Set(item.courses.map((key) => courses.get(key.trim())).filter((id): id is string => Boolean(id)))];
    const groupId = groups.get(item.groupKey.trim()) ?? fallback;
    if (!courseIds.length || !groupId) continue;
    const description = sanitizeText(item.description ?? "", CATALOG_LIMITS.description);
    const plain = plainName(name);
    const same = additions.find((other) => words(plainName(other.name)) === words(plain))
      ?? similarSkill(plain, additions.map((other) => ({ name: plainName(other.name), other })))?.other;
    if (same) {
      for (const id of courseIds) if (!same.courseIds.includes(id)) same.courseIds.push(id);
      continue;
    }
    additions.push({ name, groupId, description: hasForbiddenContent(description) ? "" : description, courseIds });
    if (additions.length >= CATALOG_LIMITS.additions) break;
  }
  return additions;
}

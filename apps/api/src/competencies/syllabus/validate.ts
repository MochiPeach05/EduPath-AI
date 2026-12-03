// Server-side checks of the đề cương chi tiết AI answers (2026-12-03). Strict on the shape (anything unparseable fails the
// job with invalid_ai_output), lenient per item: a bad item is dropped and the rest kept. Texts are cleaned like the other
// AI answers (control tokens, links and HTML out, lengths capped).
import { z } from "zod";
import { sanitizeText } from "../../competency-assessment/ai/prompt.js";
import { hasForbiddenContent } from "../../competency-assessment/ai/validate.js";
import { fold } from "../../careers/shared.js";
import { cleanNewSkillName } from "../../careers/ai-suggestions/validate.js";
import { similarSkill } from "../ai/validate.js";
import { CATALOG_LIMITS, OUTCOME_LIMITS, type CatalogGroup, type OutcomeItem, type SyllabusOutcomes } from "./prompt.js";

const raw = z.string().max(4000);
const outcomeItem = z.object({ code: z.string().max(200).optional(), text: raw }).strip();
const outcomesOutput = z.object({ knowledge: z.array(outcomeItem).max(100), skills: z.array(outcomeItem).max(100), attitudes: z.array(outcomeItem).max(100) }).strip();
const catalogOutput = z.object({ additions: z.array(z.object({ name: raw, groupKey: z.string().max(16), description: raw.optional(), courses: z.array(z.string().max(16)).max(500) }).strip()).max(100) }).strip();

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

export type CatalogAddition = { name: string; groupId: string; description: string; courseIds: string[] };

/**
 * The catalog step's additions: a clean name (no "Kỹ năng" prefix), a known group (else the first), a description and at
 * least one known course. Two additions that only vary one name ("Lập trình PHP" and "PHP") become one, with both courses.
 */
export function validateCatalog(output: unknown, input: { groups: readonly CatalogGroup[]; courses: readonly { key: string; courseId: string }[] }): CatalogAddition[] | null {
  const parsed = catalogOutput.safeParse(output);
  if (!parsed.success) return null;
  const groups = new Map(input.groups.map((group) => [group.key, group.id]));
  const courses = new Map(input.courses.map((course) => [course.key, course.courseId]));
  const fallback = input.groups[0]?.id;
  const additions: CatalogAddition[] = [];
  for (const item of parsed.data.additions) {
    const name = cleanNewSkillName(sanitizeText(item.name, CATALOG_LIMITS.name));
    if (!name || words(name).length < 2 || hasForbiddenContent(name)) continue;
    const courseIds = [...new Set(item.courses.map((key) => courses.get(key.trim())).filter((id): id is string => Boolean(id)))];
    const groupId = groups.get(item.groupKey.trim()) ?? fallback;
    if (!courseIds.length || !groupId) continue;
    const description = sanitizeText(item.description ?? "", CATALOG_LIMITS.description);
    const same = additions.find((other) => words(other.name) === words(name)) ?? similarSkill(name, additions);
    if (same) {
      for (const id of courseIds) if (!same.courseIds.includes(id)) same.courseIds.push(id);
      continue;
    }
    additions.push({ name, groupId, description: hasForbiddenContent(description) ? "" : description, courseIds });
    if (additions.length >= CATALOG_LIMITS.additions) break;
  }
  return additions;
}

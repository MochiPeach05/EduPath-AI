// Server-side check of a course proposal before it is stored. Strict on the shape (anything
// unparseable fails the job with invalid_ai_output) but lenient per item: an unknown or repeated
// key is dropped and the rest is kept, because an admin reviews or confirms every proposal before
// anything is saved. Percentages are clamped to 0–100, rounded and scaled to a total of exactly 100
// (the grammar cannot enforce a sum), and a weights proposal always covers every linked skill.
import { z } from "zod";
import { sanitizeText } from "../../competency-assessment/ai/prompt-text.js";
import { cleanKeyText } from "../../competency-assessment/ai/key-cleanup.js";
import { hasForbiddenContent } from "../../competency-assessment/ai/validate.js";
import { fold } from "../../careers/shared.js";
import { cleanNewSkillName } from "../../careers/ai-suggestions/validate.js";
import { COURSE_AI_LIMITS as L, COURSE_AI_MODES, type CourseAiMode, type GroupKey, type SkillKey } from "./prompt.js";

/** One validated proposal row, as stored in ad_comp_ai_suggestions.result.items. */
export type StoredCourseAiItem = {
  /** null = a new skill that is not in the catalog (links mode only). */
  skillId: string | null;
  skillName: string;
  /** The profile's group, or for a career skill / new skill the group the model chose. */
  groupId: string | null;
  /** false for a career skill without a profile and for a new skill: applying creates the profile. */
  hasProfile: boolean;
  isNewSkill: boolean;
  /** Whole percent, all items together exactly 100; null only in links proposals made before v4 (2026-10-20). */
  percent: number | null;
  reason: string;
};
export type StoredCourseAiResult = {
  mode: CourseAiMode;
  items: StoredCourseAiItem[];
  /** Items the model returned and how many of them were dropped. */
  returned: number;
  dropped: number;
  /** The model's own total before scaling to 100 (null when it gave no percent). */
  modelTotal: number | null;
};
type CourseAiContext = { mode: CourseAiMode; skills: SkillKey[]; groups: GroupKey[]; linked: { id: string; name: string }[] };
type CourseAiValidation =
  | { ok: true; result: StoredCourseAiResult }
  | { ok: false; reason: "schema" | "no_valid_items"; path: string };

const raw = z.string().max(4000);
const key = z.string().max(16);
const percent = z.number();
// Since v4 a links answer carries percents and lists the linked skills too; a v3 answer has no percent.
const linksOutput = z.object({
  links: z.array(z.object({ skillKey: key, groupKey: key, percent: percent.optional(), reason: raw }).strict()).max(300),
  newSkills: z.array(z.object({ name: raw, groupKey: key, percent: percent.optional(), reason: raw }).strict()).max(L.newSkills)
}).strict();
const weightsOutput = z.object({ weights: z.array(z.object({ skillKey: key, percent, reason: raw }).strict()).max(300) }).strict();
const fullOutput = z.object({ links: z.array(z.object({ skillKey: key, groupKey: key, percent, reason: raw }).strict()).max(L.links) }).strict();
// Mode syllabus: the linked skills come back too, every item with a percent.
const syllabusOutput = z.object({ links: z.array(z.object({ skillKey: key, groupKey: key, percent, reason: raw }).strict()).max(300) }).strict();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Key maps read back from the stored ai_input; null when it is malformed. */
export function courseAiContextFromInput(input: unknown): CourseAiContext | null {
  if (!isRecord(input) || !COURSE_AI_MODES.includes(input.mode as CourseAiMode)) return null;
  if (!Array.isArray(input.skills) || !Array.isArray(input.groups) || !Array.isArray(input.linked)) return null;
  const skills: SkillKey[] = [];
  for (const entry of input.skills) {
    if (!isRecord(entry) || typeof entry.key !== "string" || typeof entry.id !== "string" || typeof entry.name !== "string"
      || !(entry.groupId === null || typeof entry.groupId === "string")) return null;
    skills.push({ key: entry.key, id: entry.id, name: entry.name, groupId: entry.groupId });
  }
  const groups: GroupKey[] = [];
  for (const entry of input.groups) {
    if (!isRecord(entry) || typeof entry.key !== "string" || typeof entry.id !== "string" || typeof entry.name !== "string") return null;
    groups.push({ key: entry.key, id: entry.id, name: entry.name });
  }
  const linked: CourseAiContext["linked"] = [];
  for (const entry of input.linked) {
    if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.name !== "string") return null;
    linked.push({ id: entry.id, name: entry.name });
  }
  return { mode: input.mode as CourseAiMode, skills, groups, linked };
}

/**
 * Whole percentages that add up to exactly 100: each value is clamped to 0–100, the list is scaled
 * to 100 and rounded by largest remainder (ties go to the earlier item). All zeros split evenly.
 */
export function normalizePercents(values: readonly number[]): number[] {
  if (!values.length) return [];
  const clean = values.map((value) => (Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0));
  const sum = clean.reduce((total, value) => total + value, 0);
  const base = sum > 0 ? clean : clean.map(() => 1);
  const total = sum > 0 ? sum : clean.length;
  const exact = base.map((value) => (value / total) * 100);
  const result = exact.map(Math.floor);
  let rest = 100 - result.reduce((acc, value) => acc + value, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - result[index]! }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (rest <= 0) break;
    result[index]! += 1;
    rest -= 1;
  }
  return result;
}

/**
 * Whole percents for a proposal (percents adding up to 100) with skills kept at their old percents (2026-12-12, a
 * skill of a vị trí nghề nghiệp whose last course this is): each kept skill keeps its old percent rounded (at least 1)
 * and the proposal is re-scaled to the rest, in the same order (proposal first). When the rest is too small for every
 * proposed skill to keep at least 1, all of them are re-scaled together, each kept skill still at least 1.
 */
export function percentsWithKept(proposed: readonly number[], kept: readonly number[]): number[] {
  const keep = kept.map((value) => Math.min(100, Math.max(1, Math.round(Number.isFinite(value) ? value : 0))));
  const room = 100 - keep.reduce((sum, value) => sum + value, 0);
  if (proposed.length && room >= proposed.length) {
    const scaled = normalizePercents(proposed).map((value) => value * room / 100);
    const whole = scaled.map(Math.floor);
    let rest = room - whole.reduce((sum, value) => sum + value, 0);
    const order = scaled.map((value, index) => ({ index, fraction: value - whole[index]! }))
      .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
    for (const { index } of order) {
      if (rest <= 0) break;
      whole[index]! += 1;
      rest -= 1;
    }
    if (whole.every((value) => value > 0)) return [...whole, ...keep];
  }
  const all = normalizePercents([...proposed, ...keep]);
  for (let index = proposed.length; index < all.length; index += 1) {
    if (all[index]! > 0) continue;
    all[all.indexOf(Math.max(...all))]! -= 1;
    all[index] = 1;
  }
  return all;
}

/** Words of a skill name for the near-duplicate check: folded, split at punctuation, filler words left out. */
const FILLER_WORDS = new Set(["va", "voi", "cac", "cua", "cho", "trong", "ve", "ky", "nang"]);
const wordsOf = (name: string) => new Set(fold(name).split(/[^\p{L}\p{N}#+.]+/u).map((word) => word.replace(/^\.+|\.+$/g, "")).filter((word) => word && !FILLER_WORDS.has(word)));

/**
 * The candidate a "new" skill name only varies (v5, 2026-10-22: "hợp nhất các kỹ năng"), or null.
 * A match: every word of one name is in the other and that name has at least two words; a one-word
 * candidate of three letters or more inside a new name of at most three words ("Lập trình Python" →
 * Python); or at least 60% of the words shared. The candidate sharing the most words wins.
 */
export function similarSkill<T extends { name: string }>(name: string, candidates: readonly T[]): T | null {
  const words = wordsOf(name);
  if (!words.size) return null;
  let best: { candidate: T; shared: number; jaccard: number } | null = null;
  for (const candidate of candidates) {
    const other = wordsOf(candidate.name);
    const shared = [...words].filter((word) => other.has(word)).length;
    if (!shared) continue;
    const jaccard = shared / new Set([...words, ...other]).size;
    const inside = (small: Set<string>, large: Set<string>) => [...small].every((word) => large.has(word));
    const contained = (other.size >= 2 && inside(other, words)) || (words.size >= 2 && inside(words, other))
      || (other.size === 1 && [...other][0]!.length >= 3 && words.size <= 3 && inside(other, words));
    if (!contained && jaccard < 0.6) continue;
    if (!best || shared > best.shared || (shared === best.shared && jaccard > best.jaccard)) best = { candidate, shared, jaccard };
  }
  return best?.candidate ?? null;
}

export function validateCourseAiOutput(output: unknown, context: CourseAiContext): CourseAiValidation {
  const byKey = new Map(context.skills.map((entry) => [entry.key, entry]));
  const groupIds = new Map(context.groups.map((entry) => [entry.key, entry.id]));
  const fallbackGroup = context.groups[0]?.id ?? null;
  const linkedIds = new Set(context.linked.map((skill) => skill.id));
  const names = new Map<string, string>([
    ...context.skills.map((entry) => [entry.key, entry.name] as const),
    ...context.groups.map((entry) => [entry.key, entry.name] as const)
  ]);
  // Keys written into prose become names; then control tokens are stripped and lengths capped. A
  // reason with a link or HTML is blanked, never a reason to drop the row.
  const reasonOf = (value: string) => {
    const reason = sanitizeText(cleanKeyText(value, names), L.reason);
    return hasForbiddenContent(reason) ? "" : reason;
  };
  const groupOf = (entry: SkillKey, groupKey: string) => entry.groupId ?? groupIds.get(groupKey) ?? fallbackGroup;
  const fail = (issue: z.ZodError): CourseAiValidation => ({ ok: false, reason: "schema", path: issue.issues[0]?.path.join(".") ?? "" });

  if (context.mode === "weights") {
    const parsed = weightsOutput.safeParse(output);
    if (!parsed.success) return fail(parsed.error);
    const given = new Map<string, { percent: number; reason: string }>();
    for (const item of parsed.data.weights) {
      const entry = byKey.get(item.skillKey);
      if (!entry || given.has(entry.id)) continue;
      given.set(entry.id, { percent: item.percent, reason: reasonOf(item.reason) });
    }
    const returned = parsed.data.weights.length;
    if (!given.size) return { ok: false, reason: "no_valid_items", path: "" };
    // Every linked skill is covered; one the model left out gets 0 before scaling.
    const modelTotal = [...given.values()].reduce((sum, item) => sum + (Number.isFinite(item.percent) ? item.percent : 0), 0);
    const percents = normalizePercents(context.skills.map((entry) => given.get(entry.id)?.percent ?? 0));
    const items = context.skills.map((entry, index) => ({
      skillId: entry.id, skillName: entry.name, groupId: entry.groupId, hasProfile: true, isNewSkill: false,
      percent: percents[index]!, reason: given.get(entry.id)?.reason ?? ""
    }));
    return { ok: true, result: { mode: "weights", items, returned, dropped: returned - given.size, modelTotal } };
  }

  const items: StoredCourseAiItem[] = [];
  const used = new Set<string>();
  const folded = (name: string) => fold(name.replace(/\s+/g, " ").trim());
  const byName = new Map(context.skills.map((entry) => [folded(entry.name), entry]));

  if (context.mode === "full") {
    const parsed = fullOutput.safeParse(output);
    if (!parsed.success) return fail(parsed.error);
    const kept: { entry: SkillKey; percent: number; groupId: string | null; reason: string }[] = [];
    for (const item of parsed.data.links) {
      const entry = byKey.get(item.skillKey);
      if (!entry || used.has(entry.id) || linkedIds.has(entry.id)) continue;
      used.add(entry.id);
      kept.push({ entry, percent: item.percent, groupId: groupOf(entry, item.groupKey), reason: reasonOf(item.reason) });
    }
    const returned = parsed.data.links.length;
    if (returned > 0 && !kept.length) return { ok: false, reason: "no_valid_items", path: "" };
    const modelTotal = kept.reduce((sum, item) => sum + (Number.isFinite(item.percent) ? item.percent : 0), 0);
    const percents = normalizePercents(kept.map((item) => item.percent));
    kept.forEach((item, index) => items.push({
      skillId: item.entry.id, skillName: item.entry.name, groupId: item.groupId, hasProfile: item.entry.groupId !== null,
      isNewSkill: false, percent: percents[index]!, reason: item.reason
    }));
    return { ok: true, result: { mode: "full", items, returned, dropped: returned - items.length, modelTotal: kept.length ? modelTotal : null } };
  }

  if (context.mode === "syllabus") {
    // AD-SYL-07 (2026-12-03): catalog skills only; a linked skill the model left out stays with 0%. When every percent is
    // 0 (no catalog skill fits the syllabus) nothing is spread evenly: the course keeps its configuration.
    const parsed = syllabusOutput.safeParse(output);
    if (!parsed.success) return fail(parsed.error);
    const given: number[] = [];
    for (const item of parsed.data.links) {
      const entry = byKey.get(item.skillKey);
      if (!entry || used.has(entry.id)) continue;
      used.add(entry.id);
      items.push({ skillId: entry.id, skillName: entry.name, groupId: groupOf(entry, item.groupKey), hasProfile: entry.groupId !== null || linkedIds.has(entry.id),
        isNewSkill: false, percent: null, reason: reasonOf(item.reason) });
      given.push(Number.isFinite(item.percent) ? Math.min(100, Math.max(0, item.percent)) : 0);
    }
    const returned = parsed.data.links.length;
    const kept = items.length;
    if (returned > 0 && !kept) return { ok: false, reason: "no_valid_items", path: "" };
    for (const link of context.linked) {
      if (used.has(link.id)) continue;
      used.add(link.id);
      items.push({ skillId: link.id, skillName: link.name, groupId: context.skills.find((entry) => entry.id === link.id)?.groupId ?? null,
        hasProfile: true, isNewSkill: false, percent: null, reason: "" });
      given.push(0);
    }
    const modelTotal = given.reduce((sum, value) => sum + value, 0);
    const percents = modelTotal > 0 ? normalizePercents(given) : given.map(() => 0);
    percents.forEach((value, index) => { items[index]!.percent = value; });
    return { ok: true, result: { mode: "syllabus", items, returned, dropped: returned - kept, modelTotal } };
  }

  const parsed = linksOutput.safeParse(output);
  if (!parsed.success) return fail(parsed.error);
  const linkedNames = new Set(context.linked.map((skill) => folded(skill.name)));
  const newNames = new Set<string>();
  const given: (number | undefined)[] = [];
  for (const item of parsed.data.links) {
    const entry = byKey.get(item.skillKey);
    if (!entry || used.has(entry.id)) continue;
    used.add(entry.id);
    items.push({ skillId: entry.id, skillName: entry.name, groupId: groupOf(entry, item.groupKey), hasProfile: entry.groupId !== null || linkedIds.has(entry.id),
      isNewSkill: false, percent: null, reason: reasonOf(item.reason) });
    given.push(item.percent);
  }
  for (const item of parsed.data.newSkills) {
    const name = cleanNewSkillName(sanitizeText(cleanKeyText(item.name, names), L.skillName));
    const key = folded(name);
    if (!name || hasForbiddenContent(name) || linkedNames.has(key)) continue;
    // A "new" name that is already a candidate, or only a variant of one (v5), becomes that skill.
    const existing = byName.get(key) ?? similarSkill(name, context.skills);
    if (existing ? used.has(existing.id) || linkedIds.has(existing.id) : newNames.has(key)) continue;
    if (existing) {
      used.add(existing.id);
      items.push({ skillId: existing.id, skillName: existing.name, groupId: groupOf(existing, item.groupKey), hasProfile: existing.groupId !== null,
        isNewSkill: false, percent: null, reason: reasonOf(item.reason) });
    } else {
      newNames.add(key);
      items.push({ skillId: null, skillName: name, groupId: groupIds.get(item.groupKey) ?? fallbackGroup, hasProfile: false,
        isNewSkill: true, percent: null, reason: reasonOf(item.reason) });
    }
    given.push(item.percent);
  }
  const returned = parsed.data.links.length + parsed.data.newSkills.length;
  if (returned > 0 && !items.length) return { ok: false, reason: "no_valid_items", path: "" };
  const dropped = returned - items.length;
  // v4 answers carry percents; a v3 answer (queued before 2026-10-20) has none and keeps null percents.
  const hasPercents = given.some((value) => typeof value === "number");
  // The course keeps its links: one the model left out is listed with 0%.
  for (const link of context.linked) {
    if (used.has(link.id)) continue;
    used.add(link.id);
    items.push({ skillId: link.id, skillName: link.name, groupId: context.skills.find((entry) => entry.id === link.id)?.groupId ?? null,
      hasProfile: true, isNewSkill: false, percent: null, reason: "" });
    given.push(0);
  }
  // Whole percents that add up to 100 over every item.
  const modelTotal = hasPercents ? given.reduce<number>((sum, value) => sum + (typeof value === "number" && Number.isFinite(value) ? value : 0), 0) : null;
  if (hasPercents) normalizePercents(given.map((value) => value ?? 0)).forEach((value, index) => { items[index]!.percent = value; });
  return { ok: true, result: { mode: "links", items, returned, dropped, modelTotal } };
}

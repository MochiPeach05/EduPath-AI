// Knowledge chunks of the portal guides and of the self-study resource lists; resourceKey is the key of a skill's list.
import { createHash } from "node:crypto";
import { fold } from "../competency-assessment/specialty.js";
import { portalGuides } from "./guides.js";
import type { LearningResource, LearningResources } from "./knowledge-catalog.js";
import { chunksOf, clean, type KnowledgeChunkInput } from "./knowledge-chunks.js";

/* ------------------------------------------------------------------------ */
/* Guides and self-study resources */

export const guideChunks = (): KnowledgeChunkInput[] =>
  portalGuides().flatMap((guide) => chunksOf("guide", guide.key, guide.title, guide.link, [{ lines: guide.content.split("\n") }]));

const RESOURCE_WORDS: Record<string, string> = {
  course: "khóa học", documentation: "tài liệu", docs: "tài liệu", tutorial: "hướng dẫn", video: "video", book: "sách", article: "bài viết",
  practice: "bài tập thực hành", exercise: "bài tập thực hành", interactive: "bài tập thực hành", certification: "chứng chỉ", project: "dự án mẫu",
  beginner: "cơ bản", intermediate: "trung cấp", advanced: "nâng cao", all: "mọi trình độ", vi: "tiếng Việt", en: "tiếng Anh",
  // The level codes of learning-resources.json.
  "co-ban": "cơ bản", "trung-cap": "trung cấp", "nang-cao": "nâng cao",
};
const resourceWord = (value: string | null) => (value ? RESOURCE_WORDS[value.trim().toLowerCase()] ?? clean(value, 60) : "");
/**
 * Old names of renamed skills → the key of their name now, so a result stored before the rename still finds the list (user
 * 2026-11-16: "Accessibility sửa lại là Thiết kế giao diện dễ tiếp cận đi").
 */
const RENAMED_SKILL_KEYS = new Map([[fold("Accessibility"), fold("Thiết kế giao diện dễ tiếp cận")]]);
/**
 * The resource key of a skill: its name folded (no accents, lower case), so a lookup by name needs no catalog id. A gloss in
 * brackets is left out (user 2026-11-16: "IAM" became "IAM (quản lý tài khoản và phân quyền)"), so a list keeps its key and a
 * result stored with the name before the gloss still finds it.
 */
export const resourceKey = (skill: string) => {
  const bare = skill.includes("(") ? skill.replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim() : skill;
  const folded = fold(bare || skill);
  const key = RENAMED_SKILL_KEYS.get(folded) ?? folded;
  return key.length <= 200 ? key : `${key.slice(0, 180)}~${createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
};

export function resourceChunks(resources: LearningResources): KnowledgeChunkInput[] {
  const checked = resources.checkedAt && /^\d{4}-\d{2}-\d{2}/.test(resources.checkedAt)
    ? resources.checkedAt.slice(0, 10).split("-").reverse().join("/") : clean(resources.checkedAt, 40);
  // Entries that name the same skill (whitespace, case or accents aside) become one list.
  const bySkill = new Map<string, { skill: string; resources: LearningResource[] }>();
  for (const entry of resources.skills) {
    const key = resourceKey(entry.skill);
    if (!key) continue;
    const known = bySkill.get(key) ?? { skill: entry.skill, resources: [] };
    for (const resource of entry.resources) if (!known.resources.some((item) => item.url === resource.url)) known.resources.push(resource);
    bySkill.set(key, known);
  }
  return [...bySkill].flatMap(([key, entry]) => chunksOf("resource", key, `Tài liệu tự học: ${entry.skill}`, null, [
    { lines: [`Tài liệu tự học cho kỹ năng ${entry.skill}${checked ? ` (danh sách EduPath AI tuyển chọn, kiểm tra ngày ${checked})` : " (danh sách EduPath AI tuyển chọn)"}.`] },
    { heading: "Tài liệu", lines: entry.resources.map((resource) => {
      const details = [resourceWord(resource.type), resourceWord(resource.language), resourceWord(resource.level),
        resource.free === true ? "miễn phí" : resource.free === false ? "có phí" : ""].filter(Boolean).join(", ");
      return `- ${clean(resource.title, 200)}${resource.provider ? ` – ${clean(resource.provider, 100)}` : ""}${details ? ` (${details})` : ""}: ${resource.url}`
        + `${resource.note ? ` – ${clean(resource.note, 300)}` : ""}`;
    }) },
  ]));
}

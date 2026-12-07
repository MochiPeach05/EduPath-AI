// Knowledge chunks of the career catalog: each skill, career position and career field.
import { CAREER_THRESHOLDS, LEVEL_THRESHOLDS } from "../competency-assessment/constants.js";
import { fold } from "../competency-assessment/specialty.js";
import { formatNumber } from "./guides.js";
import type { CareerRow, FieldRow, SkillRow } from "./knowledge-catalog.js";
import { arrayOf, chunksOf, clean, percent, recordOf, type KnowledgeChunkInput } from "./knowledge-chunks.js";

/* ------------------------------------------------------------------------ */
/* Skill, career and field chunks */

export type CourseRef = { code: string; name: string; weight: number };

export function skillChunks(skill: SkillRow, courses: readonly CourseRef[], careers: readonly { code: string; name: string; isRequired: boolean }[]): KnowledgeChunkInput[] {
  const name = clean(skill.name, 100);
  const description = clean(skill.description, 600);
  const scope = skill.hasProfile ? clean(skill.scope, 800) : "";
  const groups = skill.hasProfile ? arrayOf(skill.groups).map((group) => clean(group, 160)).filter(Boolean) : [];
  const intro = [
    `Kỹ năng: ${name}.`,
    groups.length ? `Nhóm năng lực: ${groups.join(", ")}.` : "",
    description ? `Mô tả: ${description}` : "",
    scope && scope !== description ? `Phạm vi kỹ năng trong chương trình đào tạo: ${scope}` : "",
    courses.length ? "" : "Chưa có học phần nào trong các chương trình đào tạo hiện hành rèn luyện kỹ năng này.",
  ];
  return chunksOf("skill", skill.id, `Kỹ năng ${name}`, "#skill-gap", [
    { lines: intro },
    { heading: "Học phần rèn luyện kỹ năng này (trọng số do Khoa cấu hình)", lines: courses.map((course) => `- ${course.code} ${course.name}: ${percent(course.weight)}`) },
    { heading: "Vị trí nghề nghiệp yêu cầu kỹ năng này", lines: careers.map((career) => `- ${career.code} ${career.name} (${career.isRequired ? "Bắt buộc" : "Ưu tiên"})`) },
  ]);
}

/** The level a career threshold opens, by its name on the student pages. */
const thresholdLevel = (value: number) => value === LEVEL_THRESHOLDS.proficient ? "Giỏi" : value === LEVEL_THRESHOLDS.good ? "Khá" : formatNumber(value);
/** One threshold for both kinds since comp-calc-v25 (user 2026-11-16: every career skill needs Khá). */
const thresholdLine = () => CAREER_THRESHOLDS.required === CAREER_THRESHOLDS.preferred
  ? `Trên trang Khoảng trống kỹ năng, kỹ năng Bắt buộc và kỹ năng Ưu tiên đều đạt khi từ ${formatNumber(CAREER_THRESHOLDS.required)} điểm `
    + `(mức ${thresholdLevel(CAREER_THRESHOLDS.required)}).`
  : `Trên trang Khoảng trống kỹ năng, kỹ năng Bắt buộc đạt khi từ ${formatNumber(CAREER_THRESHOLDS.required)} điểm `
    + `(mức ${thresholdLevel(CAREER_THRESHOLDS.required)}), kỹ năng Ưu tiên khi từ `
    + `${formatNumber(CAREER_THRESHOLDS.preferred)} điểm (mức ${thresholdLevel(CAREER_THRESHOLDS.preferred)}).`;

export function careerChunks(career: CareerRow): KnowledgeChunkInput[] {
  const code = clean(career.code, 40);
  const nameVi = clean(career.nameVi, 200);
  const nameEn = clean(career.nameEn, 200);
  const description = clean(career.description, 1000);
  const requirements = arrayOf(career.requirements).map((value) => {
    const item = recordOf(value);
    const title = clean(item.title, 160);
    const skill = clean(item.skillName, 100);
    const label = skill && fold(skill) !== fold(title) ? `${title || skill}${title ? ` (kỹ năng ${skill})` : ""}` : title || skill;
    const detail = clean(item.description, 300);
    return `- ${label} (${item.isRequired === true ? "Bắt buộc" : "Ưu tiên"})${detail ? `: ${detail}` : ""}`;
  });
  return chunksOf("career", code, `Vị trí nghề nghiệp ${code} ${nameVi}`, "#career", [
    { lines: [
      `Vị trí nghề nghiệp ${code}: ${nameVi}${nameEn && fold(nameEn) !== fold(nameVi) ? ` (tiếng Anh: ${nameEn})` : ""}.`,
      `Lĩnh vực: ${clean(career.fieldName, 160)}.`,
      description ? `Mô tả: ${description}` : "",
      requirements.length ? thresholdLine() : "Vị trí nghề nghiệp chưa có yêu cầu kỹ năng.",
    ] },
    { heading: "Yêu cầu kỹ năng của vị trí nghề nghiệp", lines: requirements },
  ]);
}

export function fieldChunks(field: FieldRow, careers: readonly CareerRow[]): KnowledgeChunkInput[] {
  const name = clean(field.name, 160);
  const description = clean(field.description, 1000);
  return chunksOf("field", clean(field.code, 40), `Lĩnh vực nghề nghiệp ${name}`, "#career", [
    { lines: [`Lĩnh vực nghề nghiệp: ${name}.`, description ? `Mô tả: ${description}` : "", careers.length ? "" : "Lĩnh vực chưa có vị trí nghề nghiệp nào trong danh mục."] },
    { heading: `Các vị trí nghề nghiệp trong lĩnh vực (${careers.length})`, lines: careers.map((career) => {
      const nameEn = clean(career.nameEn, 200);
      return `- ${clean(career.code, 40)} ${clean(career.nameVi, 200)}${nameEn && fold(nameEn) !== fold(career.nameVi) ? ` (${nameEn})` : ""}`;
    }) },
  ]);
}

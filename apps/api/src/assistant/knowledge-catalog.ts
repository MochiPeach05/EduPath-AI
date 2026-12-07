// The catalogs the knowledge index is built from: their rows, the SQL that reads them, and learning-resources.json.
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { readRealCourseRows, realCourseJoin } from "../curricula/real-codes.js";
import type { DatabasePool } from "../db/pool.js";
import { clean } from "./knowledge-chunks.js";

export type Db = Pick<DatabasePool, "query">;

export type KnowledgeOptions = {
  /** The curated self-study resources (another agent writes the file); a missing file means no resource chunks. */
  resourcesFile?: string | URL;
};

/** apps/api/src/assistant/learning-resources.json, from src/assistant (tsx) and from dist/assistant (node) alike. */
export const LEARNING_RESOURCES_FILE = new URL("../../src/assistant/learning-resources.json", import.meta.url);

/* ------------------------------------------------------------------------ */
/* Catalog rows (readKnowledgeCatalog) */

export type CurriculumRow = { id: string; revisionId: string; cohortCode: string; data: Record<string, unknown> };
/** The applied skills of the shared course (course_id) a code of a current CTĐT revision points to. */
export type CourseSkillRow = { revisionId: string; code: string; courseId: string; skills: { skillId: string; skillName: string; weight: number }[] };
export type SkillRow = { id: string; name: string; description: string; hasProfile: boolean; scope: string; groups: string[] };
export type CareerRow = {
  id: string; code: string; nameVi: string; nameEn: string; description: string; fieldCode: string; fieldName: string;
  requirements: { title: string; description: string; isRequired: boolean; skillId: string | null; skillName: string | null }[];
};
export type FieldRow = { code: string; name: string; description: string };
/** curriculumRevisionId: the current revision of the active CTĐT of the plan's identity (major:cohort), whose real codes it reads. */
export type PlanRow = { id: string; cohortCode: string; data: Record<string, unknown>; curriculumRevisionId?: string | null };
/** A course of a current CTĐT revision read under the graduation standard's real code (curricula/real-codes.ts). */
export type RealCodeRow = { revisionId: string; code: string; realCode: string };
export type StandardRow = { id: string; cohortCode: string; data: Record<string, unknown> };
export type LearningResource = {
  title: string; url: string; provider: string | null; type: string | null; language: string | null; level: string | null; free: boolean | null; note: string | null;
};
export type LearningResources = { checkedAt: string | null; skills: { skill: string; resources: LearningResource[] }[] };
export type KnowledgeCatalog = {
  curricula: CurriculumRow[]; courseSkills: CourseSkillRow[]; skills: SkillRow[]; careers: CareerRow[]; fields: FieldRow[];
  plans: PlanRow[]; standards: StandardRow[]; resources: LearningResources | null;
  /** The real codes of the CTĐT courses (absent: none); courseSkills are already keyed by them. */
  realCodes?: RealCodeRow[];
};

/** The current revision of every active CTĐT, its courses without the workbook cells. */
const CURRICULA_SQL = `SELECT c.id,r.id AS "revisionId",c.cohort_code AS "cohortCode",
    jsonb_build_object('name',r.data->'name','major',r.data->'major','admissionYear',r.data->'admissionYear','totalCredits',r.data->'totalCredits',
      'groups',COALESCE(r.data->'groups','[]'::jsonb),'electives',COALESCE(r.data->'electives','[]'::jsonb),'relations',COALESCE(r.data->'relations','[]'::jsonb),
      'courses',COALESCE((SELECT jsonb_agg(x-'sourceCells'-'sourceRow'-'sourceSheet'-'hours' ORDER BY n)
        FROM jsonb_array_elements(r.data->'courses') WITH ORDINALITY AS e(x,n)),'[]'::jsonb)) AS data
  FROM curricula c JOIN curriculum_revisions r ON r.id=c.current_revision
  WHERE c.is_active ORDER BY c.cohort_code,c.identity_key,c.id`;
/**
 * Per code of a current revision, the applied configuration of its shared course: curriculum_courses.course_id already
 * follows merged courses (ad_comp_course_aliases), and only links the assessment counts are kept (weight > 0, live active
 * skill whose first group is active). A row read under a real code ($1, readRealCourseRows) is keyed by that code and
 * reads that code's course, as the assessment does.
 */
const COURSE_SKILLS_SQL = `SELECT cc.revision_id AS "revisionId",COALESCE(rc.real_code,upper(btrim(cc.code))) AS code,
    COALESCE(rc.course_id,cc.course_id) AS "courseId",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('skillId',l.skill_id,'skillName',k.name,'weight',l.weight::float8) ORDER BY l.weight DESC,k.name,l.skill_id)
      FROM ad_comp_course_configs cfg JOIN ad_comp_course_links l ON l.config_id=cfg.id AND l.weight>0
      JOIN ad_comp_skills s ON s.skill_id=l.skill_id AND s.is_active AND s.deleted_at IS NULL
      JOIN career_skills k ON k.id=s.skill_id AND k.deleted_at IS NULL
      JOIN ad_comp_groups g ON g.id=s.group_id AND g.is_active
      WHERE cfg.course_id=COALESCE(rc.course_id,cc.course_id) AND cfg.status='active'),'[]'::jsonb) AS skills
  FROM curricula cu JOIN curriculum_courses cc ON cc.revision_id=cu.current_revision ${realCourseJoin(1)}
  WHERE cu.is_active ORDER BY 2,1`;
/** Live catalog skills; the competency profile (scope, groups) only while the assessment uses it. */
const SKILLS_SQL = `SELECT k.id,k.name,k.description,(s.skill_id IS NOT NULL) AS "hasProfile",COALESCE(s.scope,'') AS scope,
    COALESCE((SELECT array_agg(x.name ORDER BY x.id<>s.group_id,x.name,x.id) FROM ad_comp_groups x
      WHERE x.is_active AND (x.id=s.group_id OR x.id IN (SELECT m.group_id FROM ad_comp_skill_groups m WHERE m.skill_id=s.skill_id))),'{}') AS groups
  FROM career_skills k LEFT JOIN ad_comp_skills s ON s.skill_id=k.id AND s.deleted_at IS NULL AND s.is_active
    AND EXISTS(SELECT 1 FROM ad_comp_groups g WHERE g.id=s.group_id AND g.is_active)
  WHERE k.deleted_at IS NULL ORDER BY k.name,k.id`;
const CAREERS_SQL = `SELECT c.id,c.code,c.name_vi AS "nameVi",c.name_en AS "nameEn",c.description,c.category AS "fieldCode",f.name AS "fieldName",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('title',r.title,'description',r.description,'isRequired',r.is_required,
        'skillId',CASE WHEN k.deleted_at IS NULL THEN r.skill_id END,'skillName',CASE WHEN k.deleted_at IS NULL THEN k.name END)
        ORDER BY r.is_required DESC,r.title,r.id)
      FROM career_requirements r LEFT JOIN career_skills k ON k.id=r.skill_id
      WHERE r.career_position_id=c.id AND r.deleted_at IS NULL),'[]'::jsonb) AS requirements
  FROM career_positions c JOIN career_fields f ON f.code=c.category
  WHERE c.deleted_at IS NULL AND f.deleted_at IS NULL ORDER BY c.code`;
const FIELDS_SQL = `SELECT f.code,f.name,f.description FROM career_fields f WHERE f.deleted_at IS NULL ORDER BY length(f.code),f.code`;
const PLANS_SQL = `SELECT p.id,p.cohort_code AS "cohortCode",
    jsonb_build_object('name',r.data->'name','major',r.data->'major','totalCredits',r.data->'totalCredits',
      'terms',COALESCE(r.data->'terms','[]'::jsonb),'sections',COALESCE(r.data->'sections','[]'::jsonb),
      'items',COALESCE((SELECT jsonb_agg(x-'sourceCells'-'sourceRow'-'sourceSheet'-'hours' ORDER BY n)
        FROM jsonb_array_elements(r.data->'items') WITH ORDINALITY AS e(x,n)),'[]'::jsonb)) AS data,
    (SELECT c.current_revision FROM curricula c WHERE c.is_active AND c.identity_key=p.identity_key ORDER BY c.id LIMIT 1) AS "curriculumRevisionId"
  FROM training_plans p JOIN training_plan_revisions r ON r.id=p.current_revision
  WHERE p.is_active ORDER BY p.cohort_code,p.identity_key,p.id`;
/** Standards without the import's own notes (sourceNotes: which workbook columns were ignored). */
const STANDARDS_SQL = `SELECT g.id,g.cohort_code AS "cohortCode",r.data-'sourceNotes'-'sourceWorkbook'-'sourceSheet' AS data
  FROM graduation_standards g JOIN graduation_revisions r ON r.id=g.current_revision
  WHERE g.is_active ORDER BY g.cohort_code,g.identity_key,g.id`;

const optionalText = z.preprocess((value) => (typeof value === "string" && value.trim() ? value : undefined), z.string().optional());
const resourceSchema = z.object({
  title: z.string().trim().min(1).max(300),
  url: z.string().trim().max(2000).regex(/^https:\/\/[^\s<>"'`]+$/),
  provider: optionalText, type: optionalText, language: optionalText, level: optionalText, note: optionalText,
  free: z.preprocess((value) => (typeof value === "boolean" ? value : undefined), z.boolean().optional()),
});
const resourceFileSchema = z.object({
  checkedAt: optionalText,
  skills: z.array(z.object({ skill: z.string(), resources: z.array(z.unknown()) })),
});

/**
 * learning-resources.json, or null when the file does not exist yet. A file that is not JSON or has no `skills` list
 * throws (the refresh then changes nothing); a resource without a title or an https address is left out.
 */
export async function readLearningResources(file: string | URL = LEARNING_RESOURCES_FILE): Promise<LearningResources | null> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") return null;
    throw error;
  }
  const parsed = resourceFileSchema.parse(JSON.parse(text.replace(/^\uFEFF/, "")));
  return {
    checkedAt: parsed.checkedAt ?? null,
    skills: parsed.skills.map((entry) => ({
      skill: clean(entry.skill, 100),
      resources: entry.resources.flatMap((item) => {
        const resource = resourceSchema.safeParse(item);
        if (!resource.success) return [];
        const { title, url, provider, type, language, level, free, note } = resource.data;
        return [{ title, url, provider: provider ?? null, type: type ?? null, language: language ?? null, level: level ?? null, free: free ?? null, note: note ?? null }];
      }),
    })).filter((entry) => entry.skill && entry.resources.length),
  };
}

/** Every catalog the index is built from, read one query after another (a background job, gentle on the pool). */
export async function readKnowledgeCatalog(db: Db, options: KnowledgeOptions = {}): Promise<KnowledgeCatalog> {
  const curricula = (await db.query<CurriculumRow>(CURRICULA_SQL)).rows;
  const real = await readRealCourseRows(db, curricula.map((row) => row.revisionId));
  const courseSkills = (await db.query<CourseSkillRow>(COURSE_SKILLS_SQL, [JSON.stringify(real)])).rows;
  const skills = (await db.query<SkillRow>(SKILLS_SQL)).rows;
  const careers = (await db.query<CareerRow>(CAREERS_SQL)).rows;
  const fields = (await db.query<FieldRow>(FIELDS_SQL)).rows;
  const plans = (await db.query<PlanRow>(PLANS_SQL)).rows;
  const standards = (await db.query<StandardRow>(STANDARDS_SQL)).rows;
  const resources = await readLearningResources(options.resourcesFile ?? LEARNING_RESOURCES_FILE);
  return {
    curricula, courseSkills, skills, careers, fields, plans, standards, resources,
    ...(real.length ? { realCodes: real.map((row) => ({ revisionId: row.revision_id, code: row.code, realCode: row.real_code })) } : {}),
  };
}

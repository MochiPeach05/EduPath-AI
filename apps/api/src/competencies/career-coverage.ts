import type { PoolClient } from "pg";
import { readRealCourseRows, realCourseJoin } from "../curricula/real-codes.js";

/**
 * The user's rule (2026-12-12): a skill that a vị trí nghề nghiệp requires is taught by at least one course, so no
 * student sees it as "Chưa đủ dữ liệu – CTĐT chưa có học phần đo kỹ năng này" for want of any course.
 *
 * A skill is taught when its profile in Cấu hình năng lực is in use (the profile and its first group active) and an
 * applied course configuration links it with a weight above 0, for a course of a current CTĐT (real codes included, as
 * in Cấu hình kỹ năng môn học). Callers hold lockSkillCatalog, so two writes never take a skill's last two courses at once.
 */
type Db = Pick<PoolClient, "query">;

/** SQL: the CTE current_courses, the shared courses of every current CTĐT; parameter $n is the JSON of readRealCourseRows. */
const currentCourses = (param: number) => `current_courses AS (SELECT DISTINCT COALESCE(rc.course_id,cc.course_id) AS course_id
 FROM curricula cu JOIN curriculum_courses cc ON cc.revision_id=cu.current_revision ${realCourseJoin(param)})`;
/** SQL: the profile of the skill `skill` is in use. */
const profileInUse = (skill: string) => `EXISTS(SELECT 1 FROM ad_comp_skills cs JOIN ad_comp_groups g ON g.id=cs.group_id
 WHERE cs.skill_id=${skill} AND cs.deleted_at IS NULL AND cs.is_active AND g.is_active AND g.deleted_at IS NULL)`;
/** SQL: an applied configuration of a current course other than `except` (SQL, may be NULL) links the skill `skill`. */
const linkedElsewhere = (skill: string, except: string) => `EXISTS(SELECT 1 FROM ad_comp_course_links l
 JOIN ad_comp_course_configs cfg ON cfg.id=l.config_id AND cfg.status='active' JOIN current_courses cur ON cur.course_id=cfg.course_id
 WHERE l.skill_id=${skill} AND l.weight>0 AND cfg.course_id IS DISTINCT FROM ${except})`;

/** SQL: an applied configuration of a current course inside (or outside) the uuid[] `courses` links the skill `skill`. */
const linkedAmong = (skill: string, courses: string, inside: boolean) => `EXISTS(SELECT 1 FROM ad_comp_course_links l
 JOIN ad_comp_course_configs cfg ON cfg.id=l.config_id AND cfg.status='active' JOIN current_courses cur ON cur.course_id=cfg.course_id
 WHERE l.skill_id=${skill} AND l.weight>0 AND cfg.course_id${inside ? "=ANY" : "<>ALL"}(${courses}))`;

/** The skills of the list that no course teaches, by name (a requirement write may not add them to a vị trí nghề nghiệp). */
export async function untaughtSkills(db: Db, skillIds: readonly string[]): Promise<{ id: string; name: string }[]> {
  const ids = [...new Set(skillIds)].sort();
  if (!ids.length) return [];
  const real = JSON.stringify(await readRealCourseRows(db));
  return (await db.query<{ id: string; name: string }>(`WITH ${currentCourses(2)}
 SELECT s.id,s.name FROM career_skills s WHERE s.id=ANY($1::uuid[])
 AND NOT (${profileInUse("s.id")} AND ${linkedElsewhere("s.id", "NULL::uuid")}) ORDER BY s.name,s.id`, [ids, real])).rows;
}

export type LastCourseSkill = {
  skillId: string;
  name: string;
  /** Its weight in the course before the write (0–1). */
  weight: number;
  /** "NN013 Lập trình viên giao diện web", … */
  careers: string[];
};

/**
 * The skills of a vị trí nghề nghiệp that a write of the course's configuration would leave untaught: linked with a
 * weight above 0 in the applied configuration before, not after (a draft teaches nothing), with the profile in use,
 * and linked by no other current course. Empty when the course is in no current CTĐT (its links teach no one).
 */
export async function careerSkillsLosingLastCourse(db: Db, courseId: string, configId: string | null,
  next: { status: string; links: readonly { skillId: string; weight: number }[] }): Promise<LastCourseSkill[]> {
  if (!configId) return [];
  const before = (await db.query<{ skillId: string; weight: number }>(`SELECT l.skill_id AS "skillId",l.weight::float8 AS weight
 FROM ad_comp_course_links l JOIN ad_comp_course_configs c ON c.id=l.config_id
 WHERE c.id=$1 AND c.status='active' AND l.weight>0 ORDER BY l.skill_id`, [configId])).rows;
  const after = new Set(next.status === "active" ? next.links.filter((link) => link.weight > 0).map((link) => link.skillId) : []);
  const lost = before.filter((link) => !after.has(link.skillId));
  if (!lost.length) return [];
  const required = (await db.query<{ skillId: string; name: string; careers: string[] }>(`SELECT s.id AS "skillId",s.name,
 array_agg(DISTINCT p.code||' '||p.name_vi ORDER BY p.code||' '||p.name_vi) AS careers
 FROM career_requirements r JOIN career_positions p ON p.id=r.career_position_id AND p.deleted_at IS NULL
 JOIN career_skills s ON s.id=r.skill_id AND s.deleted_at IS NULL
 WHERE r.deleted_at IS NULL AND r.skill_id=ANY($1::uuid[]) GROUP BY s.id,s.name ORDER BY s.name,s.id`, [lost.map((link) => link.skillId)])).rows;
  if (!required.length) return [];
  const real = JSON.stringify(await readRealCourseRows(db));
  const orphans = new Set((await db.query<{ id: string }>(`WITH ${currentCourses(3)}
 SELECT x.id FROM unnest($1::uuid[]) AS x(id)
 WHERE EXISTS(SELECT 1 FROM current_courses WHERE course_id=$2) AND ${profileInUse("x.id")} AND NOT ${linkedElsewhere("x.id", "$2::uuid")}`,
  [required.map((row) => row.skillId), courseId, real])).rows.map((row) => row.id));
  const weights = new Map(lost.map((link) => [link.skillId, link.weight]));
  return required.filter((row) => orphans.has(row.skillId)).map((row) => ({ ...row, weight: weights.get(row.skillId)! }));
}

/**
 * The skills of a vị trí nghề nghiệp that only the given courses teach, so clearing them all leaves the skills untaught.
 * "Xóa liên kết của nhiều môn" names every one before writing anything, not just those of the first course refused.
 */
export async function careerSkillsOnlyIn(db: Db, courseIds: readonly string[]): Promise<Pick<LastCourseSkill, "skillId" | "name" | "careers">[]> {
  const ids = [...new Set(courseIds)].sort();
  if (!ids.length) return [];
  const real = JSON.stringify(await readRealCourseRows(db));
  return (await db.query<Pick<LastCourseSkill, "skillId" | "name" | "careers">>(`WITH ${currentCourses(2)}
 SELECT s.id AS "skillId",s.name,array_agg(DISTINCT p.code||' '||p.name_vi ORDER BY p.code||' '||p.name_vi) AS careers
 FROM career_requirements r JOIN career_positions p ON p.id=r.career_position_id AND p.deleted_at IS NULL
 JOIN career_skills s ON s.id=r.skill_id AND s.deleted_at IS NULL
 WHERE r.deleted_at IS NULL AND ${profileInUse("s.id")} AND ${linkedAmong("s.id", "$1::uuid[]", true)}
 AND NOT ${linkedAmong("s.id", "$1::uuid[]", false)} GROUP BY s.id,s.name ORDER BY s.name,s.id`, [ids, real])).rows;
}

/** A line of the error details and history notes: "Thiết kế giao diện dễ tiếp cận (NN013 Lập trình viên giao diện web)". */
export const lastCourseLine = (skill: Pick<LastCourseSkill, "name" | "careers">) => `${skill.name} (${skill.careers.join(", ")})`;

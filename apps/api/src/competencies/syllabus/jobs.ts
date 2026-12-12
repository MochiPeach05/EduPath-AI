// The AI work of a đề cương chi tiết import (2026-12-03), one batch at a time, on the worker kind of the course proposals
// (competency_course_suggestion_v2; no new kind, so nothing changes for the worker):
//   reading  one 'outcomes' job per readable syllabus: kiến thức / kỹ năng / thái độ (AD-SYL-06);
//   catalog  once every syllabus is read: one 'catalog' job for the batch adds the skills the syllabi need that Cấu hình
//            năng lực lacks, one real-world name each, shared by every course (user: "đồng bộ với các môn với nhau");
//   linking  one 'links' job per course, queued now so it sees the new skills: skills and weights, applied at once
//            (user's choice "Áp dụng ngay"; the old configuration stays in the course history) (AD-SYL-07);
//   done.
// advanceSyllabusBatch moves a batch on; it runs after every job ends, after an import is saved and from the
// housekeeping, so a failed or expired job never stops a batch. A job names the syllabus version it read: one of a file
// that was imported again since changes nothing. Rows are kept as the record of what the AI did.
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { AuthenticatedUser } from "../../auth/types.js";
import type { DatabasePool } from "../../db/pool.js";
import { fold as foldText, lockSkillCatalog } from "../../careers/shared.js";
import { AI_HOUSEKEEPING_INTERVAL_MS, AI_JOB_LEASE_MINUTES, AI_JOB_MAX_ATTEMPTS, type WorkerCompletion } from "../../competency-assessment/ai/worker-protocol.js";
import { CompetencyError } from "../model.js";
import { CompetencyRepository } from "../repository.js";
import { buildSyllabusCourseInput, loadCourseAiShared, loadSyllabusCatalog } from "../ai/jobs.js";
import { courseAiContextFromInput, normalizePercents, percentsWithKept, similarSkill, validateCourseAiOutput, type StoredCourseAiResult } from "../ai/validate.js";
import { careerSkillsLosingLastCourse } from "../career-coverage.js";
import { buildCatalogInput, buildOutcomesInput, type CatalogInput, type SyllabusOutcomes } from "./prompt.js";
import { needsMeaning, plainName, storedOutcomes, validateCatalog, validateOutcomes } from "./validate.js";

type Db = Pick<DatabasePool, "query">;
type Kind = "outcomes" | "catalog" | "links";
const PENDING = "('queued','processing')";
/** At most this many syllabus jobs waiting system-wide (an import of 80 files queues 80, then one, then 80). */
const MAX_PENDING_SYLLABUS_JOBS = 400;

/** The account a batch's changes are written under: who imported it (its events and history name them). */
const actorOf = (userId: string | null): AuthenticatedUser => ({
  userId: userId as string, identityKey: "", tenantId: "", objectId: "", name: "", email: null, username: null, role: "admin", signedInAt: new Date(0).toISOString(),
});

async function insertJob(client: PoolClient, job: { batchId: string; kind: Kind; courseId: string | null; syllabusId: string | null; requestedBy: string | null; input: { promptVersion: string } }) {
  const pending = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM ad_comp_syllabus_jobs WHERE status IN ${PENDING}`);
  if ((pending.rows[0]?.count ?? 0) >= MAX_PENDING_SYLLABUS_JOBS) throw new CompetencyError("ai_queue_full", 429);
  await client.query(`INSERT INTO ad_comp_syllabus_jobs(id,batch_id,kind,course_id,syllabus_id,requested_by,status,ai_input,prompt_version)
    VALUES($1,$2,$3,$4,$5,$6,'queued',$7::jsonb,$8)`,
  [randomUUID(), job.batchId, job.kind, job.courseId, job.syllabusId, job.requestedBy, JSON.stringify(job.input), job.input.promptVersion]);
}

/** AD-SYL-06: asks for the outcomes of one saved syllabus (its state is 'reading'). */
export async function enqueueOutcomes(client: PoolClient, data: { batchId: string; courseId: string; syllabusId: string; requestedBy: string | null; course: { code: string; name: string; credits: number }; excerpt: string }) {
  await insertJob(client, { batchId: data.batchId, kind: "outcomes", courseId: data.courseId, syllabusId: data.syllabusId, requestedBy: data.requestedBy,
    input: buildOutcomesInput(data.course, data.excerpt) });
}

/** Pending jobs that no longer serve: those of a course whose syllabus is imported again. */
export async function cancelCourseJobs(client: PoolClient, courseId: string) {
  await client.query(`UPDATE ad_comp_syllabus_jobs SET status='cancelled',ai_input=NULL,lease_token=NULL,lease_until=NULL,updated_at=now()
    WHERE course_id=$1 AND status IN ${PENDING}`, [courseId]);
}

type BatchRow = { id: string; phase: "reading" | "catalog" | "linking" | "done"; createdBy: string | null };
type WaitingRow = { courseId: string; syllabusId: string; code: string; name: string; outcomes: unknown };

/** The syllabi of a batch whose outcomes are read and that wait for their skills. */
async function waitingSyllabi(client: PoolClient, batchId: string): Promise<WaitingRow[]> {
  return (await client.query<WaitingRow>(`SELECT s.course_id AS "courseId",s.id AS "syllabusId",c.code,c.name,s.outcomes
    FROM ad_comp_course_syllabi s JOIN ad_comp_courses c ON c.id=s.course_id
    WHERE s.batch_id=$1 AND s.state='waiting' ORDER BY c.code,c.name,c.id`, [batchId])).rows;
}

const pendingOf = async (client: PoolClient, batchId: string, kind: Kind) =>
  ((await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM ad_comp_syllabus_jobs WHERE batch_id=$1 AND kind=$2 AND status IN ${PENDING}`,
    [batchId, kind])).rows[0]?.count ?? 0) > 0;

const setPhase = (client: PoolClient, batchId: string, phase: BatchRow["phase"]) => client.query(
  `UPDATE ad_comp_syllabus_batches SET phase=$2,updated_at=now(),finished_at=CASE WHEN $2='done' THEN now() END WHERE id=$1`, [batchId, phase]);

const failSyllabus = (client: PoolClient, syllabusId: string, code: string) => client.query(
  "UPDATE ad_comp_course_syllabi SET state='failed',error_code=$2,updated_at=now() WHERE id=$1", [syllabusId, code]);

/** The catalog step: one job over every waiting syllabus with skill outcomes; false when there is nothing to ask. */
async function enqueueCatalog(client: PoolClient, batch: BatchRow): Promise<boolean> {
  const rows = (await waitingSyllabi(client, batch.id)).map((row) => ({ ...row, outcomes: storedOutcomes(row.outcomes) }))
    .filter((row): row is WaitingRow & { outcomes: SyllabusOutcomes } => Boolean(row.outcomes?.skills.length));
  if (!rows.length) return false;
  const catalog = await loadSyllabusCatalog(client);
  if (!catalog.groups.length) return false;
  const input = buildCatalogInput({ groups: catalog.groups, skills: catalog.skills,
    courses: rows.map((row) => ({ courseId: row.courseId, code: row.code, name: row.name, outcomes: row.outcomes })) });
  await insertJob(client, { batchId: batch.id, kind: "catalog", courseId: null, syllabusId: null, requestedBy: batch.createdBy, input });
  return true;
}

/** The skills of each waiting course, asked now (the catalog as the catalog step left it). Returns how many were queued. */
async function enqueueLinks(client: PoolClient, batch: BatchRow): Promise<number> {
  let queued = 0;
  const rows = await waitingSyllabi(client, batch.id);
  const shared = rows.length ? await loadCourseAiShared(client) : undefined;
  for (const row of rows) {
    const outcomes = storedOutcomes(row.outcomes);
    if (!outcomes) { await failSyllabus(client, row.syllabusId, "no_outcomes"); continue; }
    let built: Awaited<ReturnType<typeof buildSyllabusCourseInput>>;
    try { built = await buildSyllabusCourseInput(client, row.courseId, outcomes, shared); }
    catch (error) { await failSyllabus(client, row.syllabusId, error instanceof CompetencyError ? error.code : "invalid_competency_reference"); continue; }
    if (!built) { await failSyllabus(client, row.syllabusId, "course_not_found"); continue; }
    await insertJob(client, { batchId: batch.id, kind: "links", courseId: row.courseId, syllabusId: row.syllabusId, requestedBy: batch.createdBy, input: built.input });
    await client.query("UPDATE ad_comp_course_syllabi SET state='linking',updated_at=now() WHERE id=$1", [row.syllabusId]);
    queued += 1;
  }
  return queued;
}

/** Moves a batch on as far as its finished jobs allow (inside the caller's transaction, the batch row locked). */
export async function advanceSyllabusBatch(client: PoolClient, batchId: string): Promise<void> {
  const found = await client.query<BatchRow>(`SELECT id,phase,created_by AS "createdBy" FROM ad_comp_syllabus_batches WHERE id=$1 FOR UPDATE`, [batchId]);
  const batch = found.rows[0];
  if (!batch) return;
  for (let step = 0; step < 4 && batch.phase !== "done"; step++) {
    if (batch.phase === "reading") {
      if (await pendingOf(client, batch.id, "outcomes")) return;
      batch.phase = await enqueueCatalog(client, batch) ? "catalog" : "linking";
      if (batch.phase === "linking") batch.phase = await enqueueLinks(client, batch) ? "linking" : "done";
      await setPhase(client, batch.id, batch.phase);
      continue;
    }
    if (batch.phase === "catalog") {
      if (await pendingOf(client, batch.id, "catalog")) return;
      // Done, failed or cancelled: the courses get their skills from the catalog as it is now.
      batch.phase = await enqueueLinks(client, batch) ? "linking" : "done";
      await setPhase(client, batch.id, batch.phase);
      continue;
    }
    if (await pendingOf(client, batch.id, "links")) return;
    await pruneUnusedSkills(client, batch);
    batch.phase = "done";
    await setPhase(client, batch.id, "done");
  }
}

/**
 * At the end of a batch: a skill its catalog step added that no course uses after all is taken out again (its profile
 * deleted; a skill the step created also leaves the catalog unless a career requires it meanwhile), so Cấu hình năng lực
 * only keeps skills that some course trains.
 */
async function pruneUnusedSkills(client: PoolClient, batch: BatchRow) {
  const found = await client.query<{ added: { skillId?: string; name?: string; created?: boolean }[] }>("SELECT added_skills AS added FROM ad_comp_syllabus_batches WHERE id=$1", [batch.id]);
  const added = Array.isArray(found.rows[0]?.added) ? found.rows[0]!.added : [];
  if (!added.length) return;
  const kept: typeof added = [];
  for (const skill of added) {
    if (!skill.skillId) continue;
    const used = await client.query("SELECT 1 FROM ad_comp_course_links WHERE skill_id=$1 LIMIT 1", [skill.skillId]);
    if (used.rowCount) { kept.push(skill); continue; }
    await client.query(`UPDATE ad_comp_skills SET deleted_at=now(),is_active=false,version=$2,updated_at=now() WHERE skill_id=$1 AND deleted_at IS NULL`, [skill.skillId, randomUUID()]);
    await client.query("DELETE FROM ad_comp_skill_groups WHERE skill_id=$1", [skill.skillId]);
    if (skill.created) {
      await client.query(`UPDATE career_skills SET deleted_at=now(),updated_at=now() WHERE id=$1 AND deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM career_requirements r WHERE r.skill_id=$1 AND r.deleted_at IS NULL)`, [skill.skillId]);
    }
    await client.query(`INSERT INTO ad_comp_events(kind,entity_key,actor_id,snapshot,note) VALUES('skill',$1,$2,$3::jsonb,$4)`,
      [skill.skillId, batch.createdBy, JSON.stringify({ skillId: skill.skillId, name: skill.name ?? "", isActive: false }),
        "Bỏ kỹ năng AI đã thêm từ đề cương chi tiết vì không môn nào dùng"]);
  }
  await client.query("UPDATE ad_comp_syllabus_batches SET added_skills=$2::jsonb,updated_at=now() WHERE id=$1", [batch.id, JSON.stringify(kept)]);
}

/* ------------------------------------------------------------------ worker */

/** Claims the oldest runnable syllabus job (SKIP LOCKED, lease, at most AI_JOB_MAX_ATTEMPTS attempts). */
export async function claimSyllabusJob(db: Db, leaseToken: string): Promise<{ id: string; leaseToken: string; aiInput: Record<string, unknown> } | null> {
  const result = await db.query<{ id: string; leaseToken: string; aiInput: Record<string, unknown> }>(`WITH candidate AS (
      SELECT id FROM ad_comp_syllabus_jobs
      WHERE ai_input IS NOT NULL AND (status='queued' OR (status='processing' AND lease_until<now() AND attempts<$2))
      ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
    UPDATE ad_comp_syllabus_jobs j SET status='processing',lease_token=$1,lease_until=now()+make_interval(mins => $3),attempts=j.attempts+1,updated_at=now()
      FROM candidate c WHERE j.id=c.id RETURNING j.id,j.lease_token AS "leaseToken",j.ai_input AS "aiInput"`,
  [leaseToken, AI_JOB_MAX_ATTEMPTS, AI_JOB_LEASE_MINUTES]);
  return result.rows[0] ?? null;
}

export async function extendSyllabusJob(db: Db, id: string, leaseToken: string): Promise<Date | null> {
  const result = await db.query<{ leaseUntil: Date }>(`UPDATE ad_comp_syllabus_jobs SET lease_until=now()+make_interval(mins => $3),updated_at=now()
    WHERE id=$1 AND status='processing' AND lease_token=$2 AND lease_until>now() RETURNING lease_until AS "leaseUntil"`,
  [id, leaseToken, AI_JOB_LEASE_MINUTES]);
  return result.rows[0]?.leaseUntil ?? null;
}

type JobRow = { kind: Kind; batchId: string; courseId: string | null; syllabusId: string | null; requestedBy: string | null; status: string;
  leaseToken: string | null; valid: boolean | null; aiInput: Record<string, unknown> | null };

/** The syllabus the job read, when it is still the course's current one in the expected state. */
async function currentSyllabus(client: PoolClient, job: JobRow, state: string) {
  if (!job.courseId || !job.syllabusId) return null;
  const found = await client.query<{ id: string }>(`SELECT id FROM ad_comp_course_syllabi WHERE course_id=$1 AND id=$2 AND state=$3 FOR UPDATE`,
    [job.courseId, job.syllabusId, state]);
  return found.rows[0] ?? null;
}

/**
 * The catalog step's additions become skills of Cấu hình năng lực: a name the catalog already has (whitespace, case and
 * accents ignored, or only a variant of it) is that skill, given a profile in the chosen group if it had none; a new name
 * is added to the shared catalog (Kỹ năng) with its description, and gets its profile. A new name with an abbreviation the
 * catalog does not use and no Vietnamese meaning in brackets is left out (the user's naming rule); counted as unexplained.
 */
async function addCatalogSkills(client: PoolClient, repository: CompetencyRepository, actor: AuthenticatedUser, batchId: string, input: CatalogInput, output: unknown) {
  const additions = validateCatalog(output, input);
  if (!additions) return null;
  await lockSkillCatalog(client);
  const catalog = (await client.query<{ id: string; name: string }>("SELECT id,name FROM career_skills WHERE deleted_at IS NULL ORDER BY name,id")).rows;
  const codes = new Map(input.courses.map((course) => [course.courseId, course.code]));
  const groups = new Map(input.groups.map((group) => [group.id, group.name]));
  const added: { skillId: string; name: string; groupName: string | null; courseCodes: string[]; created: boolean }[] = [];
  const fold = (value: string) => foldText(value).replace(/\s+/g, " ").trim();
  let unexplained = 0;
  for (const addition of additions) {
    // Compared without the meaning in brackets, so "CI/CD (tích hợp và triển khai liên tục)" is the skill "CI/CD".
    const existing = catalog.find((skill) => fold(plainName(skill.name)) === fold(plainName(addition.name))) ?? similarSkill(plainName(addition.name), catalog);
    if (!existing && needsMeaning(addition.name, catalog.map((skill) => skill.name))) { unexplained += 1; continue; }
    let skillId = existing?.id ?? null;
    let created = false;
    if (!skillId) {
      skillId = randomUUID();
      await client.query("INSERT INTO career_skills(id,name,description) VALUES($1,$2,$3)", [skillId, addition.name, addition.description]);
      catalog.push({ id: skillId, name: addition.name });
      created = true;
    }
    const profiled = await repository.ensureProfile(client, skillId, addition.groupId, actor, "Thêm vào Cấu hình năng lực từ đề cương chi tiết (AI)");
    if (created || profiled) {
      added.push({ skillId, name: existing?.name ?? addition.name, groupName: groups.get(addition.groupId) ?? null,
        courseCodes: addition.courseIds.map((id) => codes.get(id) ?? "").filter(Boolean), created });
    }
  }
  await client.query(`UPDATE ad_comp_syllabus_batches SET added_skills=added_skills||$2::jsonb,updated_at=now() WHERE id=$1`, [batchId, JSON.stringify(added)]);
  return { proposed: additions.length, added: added.length, unexplained };
}

/**
 * AD-SYL-07, applied at once: the skills the AI gave a weight become the course's active configuration (a skill it put
 * at 0% leaves the course, except a skill of a vị trí nghề nghiệp no other course teaches, career-coverage.ts; the old
 * configuration stays in the history). A career skill without a profile gets one in the
 * group the AI chose. Nothing changes when no skill keeps a weight.
 */
async function applySyllabusLinks(client: PoolClient, repository: CompetencyRepository, actor: AuthenticatedUser, courseId: string, result: StoredCourseAiResult) {
  // The catalog lock first, as every other course write takes it (repository.write), so the last-course check below
  // never races another course's write.
  await lockSkillCatalog(client);
  const state = await repository.lockCourse(client, courseId);
  const kept: { skillId: string; skillName: string; percent: number; reason: string }[] = [];
  for (const item of result.items) {
    if (!item.skillId || !item.percent || kept.some((entry) => entry.skillId === item.skillId)) continue;
    const skill = await client.query("SELECT 1 FROM career_skills WHERE id=$1 AND deleted_at IS NULL", [item.skillId]);
    if (!skill.rowCount) continue;
    const profile = await client.query<{ active: boolean }>(`SELECT (cs.is_active AND g.is_active AND g.deleted_at IS NULL) AS active
      FROM ad_comp_skills cs JOIN ad_comp_groups g ON g.id=cs.group_id WHERE cs.skill_id=$1 AND cs.deleted_at IS NULL`, [item.skillId]);
    if (profile.rows[0]) { if (!profile.rows[0].active) continue; }
    else {
      if (!item.groupId) continue;
      const group = await client.query("SELECT 1 FROM ad_comp_groups WHERE id=$1 AND deleted_at IS NULL AND is_active", [item.groupId]);
      if (!group.rowCount) continue;
      await repository.ensureProfile(client, item.skillId, item.groupId, actor, "Tạo cấu hình năng lực từ đề cương chi tiết (AI)");
    }
    kept.push({ skillId: item.skillId, skillName: item.skillName, percent: item.percent, reason: item.reason });
  }
  if (!kept.length) return { status: "empty" as const, items: [] };
  let percents = normalizePercents(kept.map((entry) => entry.percent));
  // A skill of a vị trí nghề nghiệp that only this course teaches stays, at its old percent with the rest re-scaled
  // (2026-12-12: such a skill always keeps a course); the reason and the history note say so.
  const lastCourse = await careerSkillsLosingLastCourse(client, courseId, state.config?.id ?? null,
    { status: "active", links: kept.map((entry, index) => ({ skillId: entry.skillId, weight: percents[index]! / 100 })) });
  const keptNotes: string[] = [];
  if (lastCourse.length) {
    percents = percentsWithKept(percents, lastCourse.map((skill) => skill.weight * 100));
    for (const skill of lastCourse) {
      keptNotes.push(`${skill.name} ${percents[kept.length]}%`);
      kept.push({ skillId: skill.skillId, skillName: skill.name, percent: percents[kept.length]!,
        reason: `Giữ lại vì đây là học phần duy nhất có kỹ năng này của vị trí nghề nghiệp ${skill.careers.join(", ")}.` });
    }
  }
  await repository.writeCourse(client, courseId, state.config,
    { status: "active", links: kept.map((entry, index) => ({ skillId: entry.skillId, weight: percents[index]! / 100 })), note: state.config?.note ?? "" }, actor,
    keptNotes.length ? `Cập nhật kỹ năng và trọng số từ đề cương chi tiết (AI); giữ lại ${keptNotes.join(", ")} vì là kỹ năng của vị trí nghề nghiệp chưa có học phần nào khác`
      : "Cập nhật kỹ năng và trọng số từ đề cương chi tiết (AI)");
  return { status: "applied" as const, items: kept.map((entry, index) => ({ skillId: entry.skillId, skillName: entry.skillName, percent: percents[index]!, reason: entry.reason })) };
}

/**
 * Stores a worker's answer inside the worker router's transaction: 'missing' when no syllabus job has this id, 'expired'
 * for another or lost lease, 'ok' when handled (or handled before under the same lease).
 */
export async function completeSyllabusJob(client: PoolClient, id: string, input: WorkerCompletion, pool: DatabasePool): Promise<"ok" | "expired" | "missing"> {
  const locked = await client.query<JobRow>(`SELECT kind,batch_id AS "batchId",course_id AS "courseId",syllabus_id AS "syllabusId",requested_by AS "requestedBy",
    status,lease_token AS "leaseToken",lease_until>now() AS valid,ai_input AS "aiInput" FROM ad_comp_syllabus_jobs WHERE id=$1 FOR UPDATE`, [id]);
  const job = locked.rows[0];
  if (!job) return "missing";
  if ((job.status === "completed" || job.status === "failed") && job.leaseToken === input.leaseToken) return "ok";
  if (job.status !== "processing" || job.leaseToken !== input.leaseToken || job.valid !== true) return "expired";

  const model = "error" in input ? null : input;
  let errorCode: string | null = "error" in input ? input.error : null;
  let stored: unknown = null;
  const repository = new CompetencyRepository(pool);
  const actor = actorOf(job.requestedBy);

  if (job.kind === "outcomes") {
    const outcomes = model ? validateOutcomes(model.output) : null;
    if (model && !outcomes) errorCode = "invalid_ai_output";
    stored = outcomes;
    const syllabus = await currentSyllabus(client, job, "reading");
    if (syllabus) {
      if (outcomes && (outcomes.skills.length || outcomes.knowledge.length)) {
        await client.query("UPDATE ad_comp_course_syllabi SET outcomes=$2::jsonb,state='waiting',error_code=NULL,updated_at=now() WHERE id=$1", [syllabus.id, JSON.stringify(outcomes)]);
      } else {
        await failSyllabus(client, syllabus.id, errorCode ?? "no_outcomes");
      }
    }
  } else if (job.kind === "catalog") {
    if (model) {
      try {
        await client.query("SAVEPOINT syllabus_catalog");
        const summary = await addCatalogSkills(client, repository, actor, job.batchId, job.aiInput as unknown as CatalogInput, model.output);
        await client.query("RELEASE SAVEPOINT syllabus_catalog");
        if (!summary) errorCode = "invalid_ai_output";
        stored = summary;
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT syllabus_catalog");
        errorCode = error instanceof CompetencyError ? error.code : "invalid_competency_reference";
      }
    }
    if (errorCode) await client.query("UPDATE ad_comp_syllabus_batches SET catalog_error=$2,updated_at=now() WHERE id=$1", [job.batchId, errorCode]);
  } else {
    const context = job.aiInput ? courseAiContextFromInput(job.aiInput) : null;
    const checked = model && context ? validateCourseAiOutput(model.output, context) : null;
    if (model && !checked?.ok) errorCode = "invalid_ai_output";
    const syllabus = await currentSyllabus(client, job, "linking");
    if (syllabus && checked?.ok) {
      try {
        await client.query("SAVEPOINT syllabus_links");
        const applied = await applySyllabusLinks(client, repository, actor, job.courseId!, checked.result);
        await client.query("SET CONSTRAINTS ALL IMMEDIATE");
        await client.query("SET CONSTRAINTS ALL DEFERRED");
        await client.query("RELEASE SAVEPOINT syllabus_links");
        stored = applied;
        await client.query("UPDATE ad_comp_course_syllabi SET state='done',error_code=NULL,result=$2::jsonb,updated_at=now() WHERE id=$1", [syllabus.id, JSON.stringify(applied)]);
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT syllabus_links");
        errorCode = error instanceof CompetencyError ? error.code : "invalid_competency_reference";
        await failSyllabus(client, syllabus.id, errorCode);
      }
    } else if (syllabus) {
      await failSyllabus(client, syllabus.id, errorCode ?? "invalid_ai_output");
    }
    if (!stored && checked?.ok) stored = { status: "stale", proposal: checked.result };
  }

  await client.query(`UPDATE ad_comp_syllabus_jobs SET status=$2,error_code=$3,result=$4::jsonb,metrics=$5::jsonb,ai_model=$6,
      ai_input=NULL,lease_until=NULL,completed_at=now(),updated_at=now() WHERE id=$1`,
  [id, errorCode ? "failed" : "completed", errorCode, stored === null ? null : JSON.stringify(stored), model ? JSON.stringify(model.metrics) : null, model?.model ?? null]);
  await advanceSyllabusBatch(client, job.batchId);
  return "ok";
}

/* ------------------------------------------------------------------ housekeeping */

/**
 * Fails stuck jobs (queued for a day, or processing with an expired lease after the last attempt) and their syllabi,
 * moves on every batch that is not done, and deletes the previews nobody saved within a day.
 */
export async function syllabusHousekeeping(pool: DatabasePool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const expired = await client.query<{ syllabusId: string | null; kind: Kind }>(`UPDATE ad_comp_syllabus_jobs SET status='failed',error_code=$2,
        ai_input=NULL,lease_token=NULL,lease_until=NULL,completed_at=now(),updated_at=now()
      WHERE (status='queued' AND created_at<now()-interval '24 hours')
        OR (status='processing' AND lease_until<now() AND (attempts>=$1 OR created_at<now()-interval '24 hours'))
      RETURNING syllabus_id AS "syllabusId",kind`, [AI_JOB_MAX_ATTEMPTS, "worker_timeout"]);
    for (const row of expired.rows) {
      if (!row.syllabusId) continue;
      await client.query(`UPDATE ad_comp_course_syllabi SET state='failed',error_code=$3,updated_at=now()
        WHERE id=$1 AND state=$2`, [row.syllabusId, row.kind === "outcomes" ? "reading" : "linking", "worker_timeout"]);
    }
    const open = await client.query<{ id: string }>("SELECT id FROM ad_comp_syllabus_batches WHERE phase<>'done' ORDER BY created_at");
    for (const batch of open.rows) await advanceSyllabusBatch(client, batch.id);
    await client.query("DELETE FROM ad_comp_syllabus_uploads WHERE created_at<now()-interval '24 hours'");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Rate-limited housekeeping (at most once per interval per returned function), run from the worker router. */
export function createSyllabusHousekeeping(intervalMs: number = AI_HOUSEKEEPING_INTERVAL_MS) {
  let last = Number.NEGATIVE_INFINITY;
  return async (pool: DatabasePool): Promise<boolean> => {
    const now = Date.now();
    if (now - last < intervalMs) return false;
    last = now;
    await syllabusHousekeeping(pool);
    return true;
  };
}

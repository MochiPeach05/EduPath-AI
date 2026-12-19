// Worker API for the local AI commentary (contract C3, spec §8). Mounted at
// /api/worker/competency-assessments BEFORE the global JSON parser: the key is checked
// before any body is read, then this router parses JSON itself (512 kB).
// The same endpoints also serve career skill suggestions (careers/ai-suggestions/jobs.ts) to
// workers that advertise the "career_skill_suggestion" kind and graduation advice
// (graduation/advice/jobs.ts) to workers that advertise "graduation_advice", and AI proposals for
// the courses of a CTĐT (competencies/ai/jobs.ts) to workers that advertise
// "competency_course_suggestion_v2", and study roadmaps (roadmap/jobs.ts) to workers that advertise
// "study_roadmap"; extend/complete find the id in any of the job tables. Since 2026-10-28 they also serve the answers of
// Trợ lý AI ("assistant_chat", assistant/chat.ts, with /:id/prepare and /:id/progress) and the embeddings of its
// knowledge index ("knowledge_embedding", assistant/knowledge-jobs.ts); see assistant/protocol.ts.
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import express, { Router, type ErrorRequestHandler, type RequestHandler } from "express";
import { z } from "zod";
import type { DatabasePool } from "../../db/pool.js";
import {
  claimCareerSuggestion,
  completeCareerSuggestion,
  createCareerSuggestionExpiry,
  extendCareerSuggestion
} from "../../careers/ai-suggestions/jobs.js";
import {
  claimGraduationAdvice,
  completeGraduationAdvice,
  createGraduationAdviceExpiry,
  extendGraduationAdvice
} from "../../graduation/advice/jobs.js";
import {
  claimCourseSuggestion,
  completeCourseSuggestion,
  createCourseSuggestionExpiry,
  extendCourseSuggestion
} from "../../competencies/ai/jobs.js";
import { claimRoadmap, completeRoadmap, createRoadmapExpiry, extendRoadmap } from "../../roadmap/jobs.js";
import { claimSyllabusJob, completeSyllabusJob, createSyllabusHousekeeping, extendSyllabusJob } from "../../competencies/syllabus/jobs.js";
import { assessmentComment, notifyInTransaction } from "../../notifications/notify.js";
import {
  assistantWorkerJob,
  claimAssistantAnswer,
  completeAssistantAnswer,
  createAssistantExpiry,
  extendAssistantAnswer,
  prepareAssistantAnswer,
  progressAssistantAnswer
} from "../../assistant/chat.js";
import {
  claimKnowledgeEmbedding,
  completeKnowledgeEmbedding,
  createKnowledgeExpiry,
  enqueueKnowledgeEmbeddings,
  extendKnowledgeEmbedding,
  knowledgeWorkerJob
} from "../../assistant/knowledge-jobs.js";
import { KNOWLEDGE_REFRESH_INTERVAL_MS, createKnowledgeRefresh } from "../../assistant/knowledge.js";
import { CLAIM_WAIT_MS, EMBEDDING_DIMENSIONS, prepareBodySchema, progressBodySchema } from "../../assistant/protocol.js";
import { waitForAssistantWork } from "../../assistant/wakeup.js";
import { cleanAiOutputKeys, keyNamesFrom } from "./key-cleanup.js";
import { createDeferredPromotion, type DeferredPromotion } from "./deferred.js";
import { createCompetencyAiExpiry, expireCompetencyAiJobs } from "./expiry.js";
import { repairAiOutput, retryNote, validateAiOutput, validationContextFromAiInput } from "./validate.js";
import {
  AI_JOB_LEASE_MINUTES,
  AI_JOB_MAX_ATTEMPTS,
  AI_WORKER_ERROR_CODES,
  ASSISTANT_CHAT_KIND,
  CAREER_SKILL_SUGGESTION_KIND,
  COMPETENCY_ASSESSMENT_KIND,
  COMPETENCY_COURSE_SUGGESTION_KIND,
  GRADUATION_ADVICE_KIND,
  KNOWLEDGE_EMBEDDING_KIND,
  STUDY_ROADMAP_KIND,
  normalizeJobKinds,
  type AiJobKind
} from "./worker-protocol.js";

// 2026-12-19, the database's free 5.5 GB of answers a month: the idle worker's claims sent about 120 small statements a
// minute around the clock (each of the two loops claims every 13 seconds: a heartbeat, eight claim statements and, once a
// minute, the housekeeping), most of 3 million statements in 19 days. What follows cuts that to about 25 a minute
// without changing when a job starts.
/** Shortest time between two writes of the same heartbeat (each loop sends one every 20 s and one with every claim). */
export const HEARTBEAT_WRITE_MS = 15_000;
/**
 * How often a claim runs the expiry of a kind's stuck jobs (a job is stuck only once its lease of minutes ran out after its
 * last attempt, or after a day in the queue). The đề cương housekeeping keeps its minute: it also moves batches on.
 */
export const CLAIM_HOUSEKEEPING_MS = 5 * 60_000;
/** The job tables, one per claim statement of /claim. */
export const AI_JOB_TABLES = [
  "stu_chat_messages", "career_ai_suggestions", "stu_grad_advice", "stu_roadmaps", "stu_comp_ai_jobs",
  "ad_comp_ai_suggestions", "ad_comp_syllabus_jobs", "ai_knowledge_jobs",
] as const;
/**
 * Whether any job may be waiting: wider than every claim's own condition (queued, or processing with a lapsed lease and
 * attempts left, always with ai_input), so a claimable job always makes it true. worker-router.test.ts holds the claims to it.
 */
export const PENDING_JOBS_SQL = `SELECT (${AI_JOB_TABLES.map((table) =>
  `EXISTS(SELECT 1 FROM ${table} WHERE status IN ('queued','processing') AND ai_input IS NOT NULL)`).join(" OR ")}) AS pending`;

class WorkerError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}

const leaseBody = z.object({ leaseToken: z.uuid() }).strict();
/**
 * Optional on /heartbeat and /claim; workers released before career suggestions send {}. wait (2026-10-28): with no job,
 * hold the claim up to CLAIM_WAIT_MS for a question to answer.
 */
const kindsBody = z.object({ kinds: z.array(z.string().max(64)).max(16).optional(), wait: z.boolean().optional() });
const metricsSchema = z.record(z.string().max(64), z.union([z.number(), z.string().max(200), z.boolean(), z.null()]))
  .refine((value) => Object.keys(value).length <= 32, "too_many_metrics");
const completeBody = z.union([
  z.object({
    leaseToken: z.uuid(),
    model: z.string().min(1).max(200),
    digest: z.string().max(200),
    ollamaVersion: z.string().max(64),
    metrics: metricsSchema,
    output: z.unknown()
  }).strict(),
  z.object({ leaseToken: z.uuid(), error: z.enum(AI_WORKER_ERROR_CODES) }).strict()
]);

type JobRow = {
  status: string;
  lease_token: string | null;
  valid: boolean | null;
  assessment_id: string;
  user_id: string;
  ai_input: { schema?: unknown; user?: unknown; promptVersion?: unknown; checks?: unknown; retryNote?: unknown } | null;
};

// The comment jobs' expiry lives in expiry.ts (queue.ts uses it too); exported here as before.
export { createCompetencyAiExpiry, expireCompetencyAiJobs };

/** A connection from this machine (the in-process Cloudflare worker calls 127.0.0.1). */
export function isLoopbackAddress(address: string | undefined): boolean {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

/**
 * localOnly (AI_PROVIDER=cloudflare, 2026-11-08): the worker routes answer only connections from this machine, the
 * in-process worker of ai-worker/cloud.ts; a PC worker still polling gets 403 worker_moved.
 * promote (tests): the deferred requests' housekeeping run on /claim (deferred.ts createDeferredPromotion by default).
 * catalogStamp (2026-12-19): the write stamp of the catalog tables; with it the knowledge index is rebuilt only when a
 * catalog changed (assistant/knowledge.ts createKnowledgeRefresh), not every 10 minutes. app.ts passes readReferenceStamp (db/table-stamp.ts).
 * catalogWritten: called after a đề cương job committed (it writes skills of the catalog), for the reference cache.
 */
export function createCompetencyWorkerRouter(pool: DatabasePool | undefined, aiWorkerKey: string | undefined,
  options: { localOnly?: boolean; promote?: DeferredPromotion; catalogStamp?: (db: Pick<DatabasePool, "query">) => Promise<string>; catalogWritten?: () => void } = {}) {
  const router = Router();
  const hash = (value: string) => createHash("sha256").update(value).digest();
  const expected = aiWorkerKey ? hash(`Bearer ${aiWorkerKey}`) : null;
  const housekeeping = createCompetencyAiExpiry(CLAIM_HOUSEKEEPING_MS);
  // Comments, roadmaps and graduation advice asked for while the queue was full go back into it here, once a minute and
  // only from a worker's claim: a worker that claims is up and has neurons left (ai-worker/budget.ts), so nothing is
  // queued while the AI cannot run it, and a deferred request keeps waiting instead of failing (QA 2026-11-10).
  const promote = options.promote ?? createDeferredPromotion();
  const careerHousekeeping = createCareerSuggestionExpiry(CLAIM_HOUSEKEEPING_MS);
  const graduationHousekeeping = createGraduationAdviceExpiry(CLAIM_HOUSEKEEPING_MS);
  const courseHousekeeping = createCourseSuggestionExpiry(CLAIM_HOUSEKEEPING_MS);
  const syllabusHousekeeping = createSyllabusHousekeeping();
  const roadmapHousekeeping = createRoadmapExpiry(CLAIM_HOUSEKEEPING_MS);
  const assistantHousekeeping = createAssistantExpiry(CLAIM_HOUSEKEEPING_MS);
  const knowledgeHousekeeping = createKnowledgeExpiry(CLAIM_HOUSEKEEPING_MS);
  // The knowledge index is rebuilt from the catalogs at most every 10 minutes, in the background of a claim (it reads
  // every catalog), and with a catalog stamp only when a catalog changed; then its changed chunks are queued for
  // embedding. The queue is also looked at every 10 minutes without a rebuild (three small statements), so a batch that
  // failed is embedded again as it was when every rebuild queued them. Neither ever fails a claim.
  const refreshKnowledge = createKnowledgeRefresh(KNOWLEDGE_REFRESH_INTERVAL_MS, options.catalogStamp ? { stamp: options.catalogStamp } : {});
  let embeddingsQueuedAt = Number.NEGATIVE_INFINITY;
  const refreshInBackground = () => {
    void refreshKnowledge(db).then((ran) => {
      if (!ran && Date.now() - embeddingsQueuedAt < KNOWLEDGE_REFRESH_INTERVAL_MS) return 0;
      embeddingsQueuedAt = Date.now();
      return enqueueKnowledgeEmbeddings(db);
    }).catch(() => undefined);
  };

  const authenticate: RequestHandler = (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!expected || !pool) { res.status(503).json({ error: "worker_disabled" }); return; }
    if (options.localOnly && !isLoopbackAddress(req.socket.remoteAddress)) { res.status(403).json({ error: "worker_moved" }); return; }
    if (!timingSafeEqual(hash(req.get("authorization") ?? ""), expected)) { res.status(401).json({ error: "unauthorized" }); return; }
    next();
  };
  router.use(authenticate);
  router.use(express.json({ limit: "512kb" }));
  const db = pool!;

  // The worker's loops each send a heartbeat every 20 seconds and one with every claim; one write per HEARTBEAT_WRITE_MS
  // (so one at least every 35 s) keeps "online" (WORKER_ONLINE_SECONDS, 60 s) true. Other kinds are written at once.
  let beat = { at: Number.NEGATIVE_INFINITY, kinds: "" };
  const heartbeat = async (kinds: AiJobKind[]) => {
    const now = Date.now();
    const key = kinds.join(",");
    if (key === beat.kinds && now - beat.at < HEARTBEAT_WRITE_MS) return;
    await db.query(
      "INSERT INTO stu_comp_ai_worker_status(id,seen_at,kinds) VALUES(1,now(),$1::text[]) ON CONFLICT(id) DO UPDATE SET seen_at=now(),kinds=EXCLUDED.kinds",
      [kinds]);
    beat = { at: now, kinds: key };
  };
  const jobKinds = (body: unknown) => {
    const parsed = kindsBody.safeParse(body ?? {});
    if (!parsed.success) throw new WorkerError("invalid_input", 400);
    return normalizeJobKinds(parsed.data.kinds);
  };
  const jobId = (value: unknown) => {
    const parsed = z.uuid().safeParse(value);
    if (!parsed.success) throw new WorkerError("invalid_input", 400);
    return parsed.data;
  };

  router.post("/heartbeat", async (req, res) => {
    await heartbeat(jobKinds(req.body));
    res.json({ ok: true });
  });

  /**
   * Only what the worker needs: key maps (career catalog/linked, graduation keys) stay on the server.
   * `think` is sent only when the job asks for Gemma's thinking mode (course proposals, and the student
   * comment since comp-v7).
   */
  const workerJob = (kind: AiJobKind, claimed: { id: string; leaseToken: string; aiInput: Record<string, unknown> }) => ({
    kind,
    id: claimed.id,
    leaseToken: claimed.leaseToken,
    promptVersion: claimed.aiInput.promptVersion,
    system: claimed.aiInput.system,
    // A comment asked once more (comp-v13) carries what was wrong after the data block.
    user: typeof claimed.aiInput.retryNote === "string" ? `${String(claimed.aiInput.user)}\n\n${claimed.aiInput.retryNote}` : claimed.aiInput.user,
    schema: claimed.aiInput.schema,
    options: claimed.aiInput.options,
    ...(claimed.aiInput.think === true ? { think: true } : {})
  });

  /**
   * The first job a worker of these kinds may run, as it is sent to the worker; null: none. In the order people wait:
   * the claim statements themselves are the kinds' own (their modules), one per job table.
   */
  const claimJob = async (kinds: AiJobKind[]): Promise<object | null> => {
    // Answers of Trợ lý AI first: a student waits on the chat, and an answer takes seconds.
    if (kinds.includes(ASSISTANT_CHAT_KIND)) {
      const answer = await claimAssistantAnswer(db, randomUUID());
      if (answer) return assistantWorkerJob(answer);
    }
    // Career suggestions first: an admin is waiting on the page and these jobs are rare.
    if (kinds.includes(CAREER_SKILL_SUGGESTION_KIND)) {
      const career = await claimCareerSuggestion(db, randomUUID());
      if (career) return workerJob(CAREER_SKILL_SUGGESTION_KIND, career);
    }
    // Then graduation advice (a student may be waiting on the page), before the competency-only
    // return below: a worker that does not advertise this kind never receives it.
    if (kinds.includes(GRADUATION_ADVICE_KIND)) {
      const advice = await claimGraduationAdvice(db, randomUUID());
      if (advice) return workerJob(GRADUATION_ADVICE_KIND, advice);
    }
    // Then study roadmaps: the student pressed "Tạo lộ trình" and waits on the page.
    if (kinds.includes(STUDY_ROADMAP_KIND)) {
      const roadmap = await claimRoadmap(db, randomUUID());
      if (roadmap) return workerJob(STUDY_ROADMAP_KIND, roadmap);
    }
    if (kinds.includes(COMPETENCY_ASSESSMENT_KIND)) {
      const result = await db.query<{ id: string; leaseToken: string; aiInput: Record<string, unknown> }>(`WITH candidate AS (
          SELECT id FROM stu_comp_ai_jobs
          WHERE ai_input IS NOT NULL AND (status='queued' OR (status='processing' AND lease_until<now() AND attempts<$2))
          ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 1),
        claimed AS (
          UPDATE stu_comp_ai_jobs j SET status='processing',lease_token=$1,lease_until=now()+make_interval(mins => $3),attempts=j.attempts+1,updated_at=now()
          FROM candidate c WHERE j.id=c.id RETURNING j.id,j.assessment_id,j.lease_token,j.ai_input),
        marked AS (
          UPDATE stu_comp_assessments a SET ai_status='processing' FROM claimed c WHERE a.id=c.assessment_id AND a.ai_status='queued')
        SELECT id,lease_token AS "leaseToken",ai_input AS "aiInput" FROM claimed`,
        [randomUUID(), AI_JOB_MAX_ATTEMPTS, AI_JOB_LEASE_MINUTES]);
      const row = result.rows[0];
      // Same shape as the other kinds, so a comment that asks for thinking (comp-v7) gets think:true.
      if (row) return workerJob(COMPETENCY_ASSESSMENT_KIND, row);
    }
    // Course proposals last: a whole-program run queues one job per course, and no student should
    // wait behind it.
    if (kinds.includes(COMPETENCY_COURSE_SUGGESTION_KIND)) {
      const course = await claimCourseSuggestion(db, randomUUID());
      if (course) return workerJob(COMPETENCY_COURSE_SUGGESTION_KIND, course);
      // Đề cương chi tiết (2026-12-03): its outcomes, catalog and skills jobs, on the same kind.
      const syllabus = await claimSyllabusJob(db, randomUUID());
      if (syllabus) return workerJob(COMPETENCY_COURSE_SUGGESTION_KIND, syllabus);
    }
    // Embeddings of the knowledge index last: background work no one waits for.
    if (kinds.includes(KNOWLEDGE_EMBEDDING_KIND)) {
      const batch = await claimKnowledgeEmbedding(db, randomUUID());
      if (batch) return knowledgeWorkerJob(batch);
    }
    return null;
  };

  /**
   * One statement instead of eight when no job waits. Only an explicit "nothing" skips the claims: an error or any other
   * answer runs them as before.
   */
  const nothingPending = async (): Promise<boolean> => {
    try {
      return (await db.query<{ pending: boolean }>(PENDING_JOBS_SQL)).rows[0]?.pending === false;
    } catch {
      return false;
    }
  };

  router.post("/claim", async (req, res) => {
    const kinds = jobKinds(req.body);
    const wait = (req.body as { wait?: unknown } | undefined)?.wait === true;
    await heartbeat(kinds);
    await housekeeping(db);
    await careerHousekeeping(db);
    await graduationHousekeeping(db);
    await courseHousekeeping(db);
    await syllabusHousekeeping(db);
    await roadmapHousekeeping(db);
    // Never fails a claim: an error is logged by its code and the next run tries again.
    await promote(db, kinds);
    // The Trợ lý AI tables are touched only by workers that run its kinds (the student API expires answers too).
    if (kinds.includes(ASSISTANT_CHAT_KIND)) await assistantHousekeeping(db);
    if (kinds.includes(KNOWLEDGE_EMBEDDING_KIND)) {
      await knowledgeHousekeeping(db);
      refreshInBackground();
    }
    const job = (await nothingPending()) ? null : await claimJob(kinds);
    if (job) { res.json({ job }); return; }
    // Nothing to do: a worker that asks to wait is held until a question is queued in this process (or CLAIM_WAIT_MS).
    if (wait && kinds.includes(ASSISTANT_CHAT_KIND)) {
      const gone = new AbortController();
      res.on("close", () => gone.abort());
      if (await waitForAssistantWork(CLAIM_WAIT_MS, gone.signal)) {
        const answer = await claimAssistantAnswer(db, randomUUID());
        if (answer) { res.json({ job: assistantWorkerJob(answer) }); return; }
      }
    }
    res.json({ job: null });
  });

  // Trợ lý AI: the prompt of a claimed answer, built from the student's data and the knowledge search (the worker sends
  // the question's vector, or null when embedding failed).
  router.post("/:id/prepare", async (req, res) => {
    const id = jobId(req.params.id);
    const body = prepareBodySchema.safeParse(req.body);
    if (!body.success) throw new WorkerError("invalid_input", 400);
    const vector = body.data.vector?.length === EMBEDDING_DIMENSIONS ? body.data.vector : null;
    const prompt = await prepareAssistantAnswer(db, id, body.data.leaseToken, vector, body.data.standalone ?? null);
    if (prompt === "missing" || prompt === "expired") throw new WorkerError("job_expired", 409);
    res.json(prompt);
  });

  // Trợ lý AI: the answer so far, about once a second while Gemma writes.
  router.post("/:id/progress", async (req, res) => {
    const id = jobId(req.params.id);
    const body = progressBodySchema.safeParse(req.body);
    if (!body.success) throw new WorkerError("invalid_input", 400);
    const outcome = await progressAssistantAnswer(db, id, body.data.leaseToken, body.data.content);
    if (outcome !== "ok") throw new WorkerError("job_expired", 409);
    res.json({ ok: true });
  });

  router.post("/:id/extend", async (req, res) => {
    const id = jobId(req.params.id);
    const body = leaseBody.safeParse(req.body);
    if (!body.success) throw new WorkerError("invalid_input", 400);
    const result = await db.query<{ leaseUntil: Date }>(
      `UPDATE stu_comp_ai_jobs SET lease_until=now()+make_interval(mins => $3),updated_at=now()
        WHERE id=$1 AND status='processing' AND lease_token=$2 AND lease_until>now() RETURNING lease_until AS "leaseUntil"`,
      [id, body.data.leaseToken, AI_JOB_LEASE_MINUTES]);
    const leaseUntil = result.rows[0]?.leaseUntil ?? await extendCareerSuggestion(db, id, body.data.leaseToken)
      ?? await extendGraduationAdvice(db, id, body.data.leaseToken) ?? await extendCourseSuggestion(db, id, body.data.leaseToken)
      ?? await extendSyllabusJob(db, id, body.data.leaseToken)
      ?? await extendRoadmap(db, id, body.data.leaseToken) ?? await extendAssistantAnswer(db, id, body.data.leaseToken)
      ?? await extendKnowledgeEmbedding(db, id, body.data.leaseToken);
    if (!leaseUntil) throw new WorkerError("job_expired", 409);
    res.json({ leaseUntil: new Date(leaseUntil).toISOString() });
  });

  router.post("/:id/complete", async (req, res) => {
    const id = jobId(req.params.id);
    const body = completeBody.safeParse(req.body);
    if (!body.success) throw new WorkerError("invalid_input", 400);
    const input = body.data;
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query<JobRow>(
        `SELECT status,lease_token,lease_until>now() AS valid,assessment_id,user_id,ai_input FROM stu_comp_ai_jobs WHERE id=$1 FOR UPDATE`, [id]);
      const job = locked.rows[0];
      if (job && (job.status === "completed" || job.status === "failed") && job.lease_token === input.leaseToken) {
        await client.query("COMMIT");
        res.json({ ok: true });
        return;
      }
      if (!job) {
        // Not a competency job: the id may be a career skill suggestion, a graduation advice, a course proposal, a roadmap,
        // an answer of Trợ lý AI or a batch of knowledge embeddings.
        const career = await completeCareerSuggestion(client, id, input);
        const graduation = career === "missing" ? await completeGraduationAdvice(client, id, input) : career;
        const course = graduation === "missing" ? await completeCourseSuggestion(client, id, input) : graduation;
        const syllabus = course === "missing" ? await completeSyllabusJob(client, id, input, db) : course;
        const roadmap = syllabus === "missing" ? await completeRoadmap(client, id, input) : syllabus;
        const answer = roadmap === "missing" ? await completeAssistantAnswer(client, id, input) : roadmap;
        const outcome = answer === "missing" ? await completeKnowledgeEmbedding(client, id, input) : answer;
        if (outcome !== "ok") throw new WorkerError("job_expired", 409);
        await client.query("COMMIT");
        // A đề cương job writes skills of the catalog: the student pages read them again at once.
        if (course === "missing" && syllabus === "ok") options.catalogWritten?.();
        res.json({ ok: true });
        return;
      }
      if (job.status !== "processing" || job.lease_token !== input.leaseToken || job.valid !== true) {
        throw new WorkerError("job_expired", 409);
      }

      let errorCode: string | null = "error" in input ? input.error : null;
      let output: unknown = null;
      const retried = typeof job.ai_input?.retryNote === "string";
      let repaired = 0;
      if (!("error" in input)) {
        const context = job.ai_input ? validationContextFromAiInput({ schema: job.ai_input.schema, user: job.ai_input.user, checks: job.ai_input.checks }) : null;
        const checked = context ? validateAiOutput(input.output, context) : null;
        let accepted = checked?.ok ? checked.output : null;
        if (context && checked && !checked.ok && checked.problems && checked.output) {
          // comp-v13 (user review 2026-10-30): a comment whose schema holds is asked for once more with what was wrong;
          // after that the sentences and items at fault are dropped instead of failing the whole comment.
          if (!retried) {
            await client.query(
              `UPDATE stu_comp_ai_jobs SET status='queued',lease_token=NULL,lease_until=NULL,ai_input=ai_input||jsonb_build_object('retryNote',$2::text),updated_at=now() WHERE id=$1`,
              [id, retryNote(checked.problems, checked.output, context)]);
            await client.query("COMMIT");
            res.json({ ok: true });
            return;
          }
          accepted = repairAiOutput(checked.output, context);
          if (accepted) repaired = checked.problems.length;
        }
        if (accepted) {
          // Keys the model wrote into prose are replaced by names before storing (comp-v3).
          const names = await client.query<{ skills: unknown; groups: unknown }>(
            `SELECT computed->'skillDirectory' AS skills,computed->'groups' AS groups FROM stu_comp_assessments WHERE id=$1 AND user_id=$2`,
            [job.assessment_id, job.user_id]);
          const row = names.rows[0];
          output = cleanAiOutputKeys(accepted, keyNamesFrom(row?.skills, row?.groups));
        } else errorCode = "invalid_ai_output";
      }
      const promptVersion = typeof job.ai_input?.promptVersion === "string" ? job.ai_input.promptVersion : null;
      if (errorCode === null && !("error" in input)) {
        await client.query(
          `UPDATE stu_comp_assessments SET ai_status='completed',ai_output=$3::jsonb,ai_model=$4,ai_model_digest=$5,ollama_version=$6,
            prompt_version=$7,ai_error_code=NULL,ai_completed_at=now() WHERE id=$1 AND user_id=$2`,
          [job.assessment_id, job.user_id, JSON.stringify(output), input.model, input.digest || null, input.ollamaVersion || null, promptVersion]);
        // The comment comes minutes after the assessment: the bell tells the student (2026-10-30, STU-PROG-04).
        await notifyInTransaction(client, job.user_id, { ...assessmentComment(), sourceKey: `assessment:${job.assessment_id}` });
      } else {
        await client.query(
          `UPDATE stu_comp_assessments SET ai_status='failed',ai_error_code=$3,ai_output=NULL WHERE id=$1 AND user_id=$2`,
          [job.assessment_id, job.user_id, errorCode]);
      }
      await client.query(
        `UPDATE stu_comp_ai_jobs SET status=$2,error_code=$3,metrics=$4::jsonb,ai_input=NULL,lease_until=NULL,updated_at=now() WHERE id=$1`,
        [id, errorCode ? "failed" : "completed", errorCode,
          "metrics" in input ? JSON.stringify({ ...input.metrics, ...(retried ? { retried: true } : {}), ...(repaired ? { repairedProblems: repaired } : {}) }) : null]);
      await client.query("COMMIT");
      res.json({ ok: true });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });

  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (error instanceof WorkerError) { res.status(error.status).json({ error: error.code }); return; }
    const type = (error as { type?: unknown } | null)?.type;
    if (type === "entity.too.large") { res.status(413).json({ error: "payload_too_large" }); return; }
    if (type === "entity.parse.failed") { res.status(400).json({ error: "invalid_json" }); return; }
    next(error);
  };
  router.use(errors);
  return router;
}

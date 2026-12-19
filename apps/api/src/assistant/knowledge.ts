// The shared knowledge index of Trợ lý AI (STU-CHAT-01..05, 2026-10-28): the catalogs a student may ask about, written as
// short Vietnamese texts a small model can quote. One chunk per course code of the current CTĐT revisions, skill, career,
// career field, CTĐT, KHĐT (and each of its terms), graduation standard, portal guide (guides.ts) and self-study resource
// list (learning-resources.json); a text longer than MAX_CHUNK_CHARS is split into numbered parts ("key", "key#2", …).
// Shared knowledge only: never a student's data, name or score; the student's own results come from facts.ts when an
// answer is prepared. refreshKnowledge rebuilds every chunk from the catalog tables and writes only what changed: a new
// text gets a new content_hash and loses its embedding until the worker embeds it again (knowledge-jobs.ts, kind
// "knowledge_embedding"); rows no longer produced are deleted.
// 2026-10-28: only what students can see is indexed: active CTĐT, KHĐT and graduation standards (is_active, current
// revision), applied course configurations (status 'active', links with a weight, skills and groups in use, as the
// competency assessment reads them), live careers, career fields and skills. Course descriptions are written only when
// the CTĐT has one (none does yet); nothing is invented.
// 2026-11-10 ("dùng luôn mã thực tế"): a CTĐT course the file writes under a code students never register is written under
// the graduation standard's real code (curricula/real-codes.ts), in its CTĐT, its KHĐT and its course chunk, with the
// skills of that code's course, as the competency assessment reads it.
import { createHash, randomUUID } from "node:crypto";
import { careerChunks, fieldChunks, skillChunks, type CourseRef } from "./knowledge-careers.js";
import { readKnowledgeCatalog, type CourseSkillRow, type Db, type KnowledgeCatalog, type KnowledgeOptions } from "./knowledge-catalog.js";
import { arrayOf, clean, codeKey, recordOf, type KnowledgeChunkInput } from "./knowledge-chunks.js";
import { cohortNumber, courseChunks, curriculumChunks, graduationChunks, planChunks, programOrder, readProgram, type Occurrence } from "./knowledge-programs.js";
import { guideChunks, resourceChunks } from "./knowledge-resources.js";

export type KnowledgeRefreshResult = { inserted: number; updated: number; deleted: number; total: number };

/** How often createKnowledgeRefresh rebuilds the index at most. */
export const KNOWLEDGE_REFRESH_INTERVAL_MS = 10 * 60_000;
/** With a stamp: how often it is asked at most, and how long the index goes without a rebuild at most. */
export const KNOWLEDGE_STAMP_CHECK_MS = 60_000;
export const KNOWLEDGE_MAX_AGE_MS = 24 * 60 * 60_000;
/** With a stamp that cannot be read: how often the index is rebuilt anyway. */
export const KNOWLEDGE_UNSTAMPED_INTERVAL_MS = 6 * 60 * 60_000;

/* ------------------------------------------------------------------------ */
/* The index */

/** Every chunk of the catalogs (pure: readKnowledgeCatalog reads them), in KNOWLEDGE_SOURCE_KINDS order; a repeated key keeps its first chunk. */
export function knowledgeChunksFrom(catalog: KnowledgeCatalog): KnowledgeChunkInput[] {
  const realCodes = new Map<string, Map<string, string>>();
  for (const row of catalog.realCodes ?? []) realCodes.set(row.revisionId, (realCodes.get(row.revisionId) ?? new Map()).set(codeKey(row.code), codeKey(row.realCode)));
  const programs = catalog.curricula.map((row) => readProgram(row, realCodes.get(row.revisionId))).sort(programOrder);
  const skillsOf = new Map(catalog.courseSkills.map((row) => [`${row.revisionId}|${codeKey(row.code)}`, { ...row, skills: arrayOf(row.skills) as CourseSkillRow["skills"] }]));

  // Courses: every code of the current revisions, with each row that lists it (a code can repeat in other groups).
  const occurrences = new Map<string, Occurrence[]>();
  for (const program of programs) for (const course of program.courses) occurrences.set(course.code, [...(occurrences.get(course.code) ?? []), { program, course }]);
  const newestName = new Map([...occurrences].map(([code, list]) => [code,
    [...list].sort((a, b) => cohortNumber(b.program.cohort) - cohortNumber(a.program.cohort))[0]!.course.name]));
  const courses = [...occurrences.keys()].sort().flatMap((code) => courseChunks(code, occurrences.get(code)!, skillsOf));

  // Skills: the courses that build them (applied links of the current revisions) and the careers that ask for them.
  const coursesOf = new Map<string, Map<string, CourseRef>>();
  for (const row of skillsOf.values()) {
    const code = codeKey(row.code);
    for (const skill of row.skills) {
      const refs = coursesOf.get(skill.skillId) ?? new Map<string, CourseRef>();
      const weight = Number(skill.weight);
      if ((refs.get(code)?.weight ?? -1) < weight) refs.set(code, { code, name: newestName.get(code) ?? code, weight });
      coursesOf.set(skill.skillId, refs);
    }
  }
  const careersOf = new Map<string, { code: string; name: string; isRequired: boolean }[]>();
  for (const career of catalog.careers) {
    for (const requirement of arrayOf(career.requirements).map(recordOf)) {
      if (typeof requirement.skillId !== "string") continue;
      const list = careersOf.get(requirement.skillId) ?? [];
      if (!list.some((item) => item.code === career.code)) list.push({ code: clean(career.code, 40), name: clean(career.nameVi, 200), isRequired: requirement.isRequired === true });
      careersOf.set(requirement.skillId, list);
    }
  }
  const skills = catalog.skills.filter((skill) => skill.hasProfile || careersOf.has(skill.id)).flatMap((skill) => skillChunks(skill,
    [...(coursesOf.get(skill.id)?.values() ?? [])].sort((a, b) => b.weight - a.weight || a.code.localeCompare(b.code)),
    (careersOf.get(skill.id) ?? []).sort((a, b) => Number(b.isRequired) - Number(a.isRequired) || a.code.localeCompare(b.code))));

  const chunks = [
    ...guideChunks(),
    ...catalog.careers.flatMap(careerChunks),
    ...catalog.fields.flatMap((field) => fieldChunks(field, catalog.careers.filter((career) => career.fieldCode === field.code))),
    ...skills,
    ...courses,
    ...programs.flatMap(curriculumChunks),
    ...catalog.plans.flatMap((row) => planChunks(row, realCodes.get(row.curriculumRevisionId ?? ""))),
    ...catalog.standards.flatMap(graduationChunks),
    ...(catalog.resources ? resourceChunks(catalog.resources) : []),
  ].filter((chunk) => chunk.sourceKey && chunk.content);
  const seen = new Set<string>();
  return chunks.filter((chunk) => {
    const key = `${chunk.sourceKind}\u0000${chunk.sourceKey}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Every chunk of the shared knowledge index, from the catalog tables and the resources file. */
export async function buildKnowledgeChunks(db: Db, options: KnowledgeOptions = {}): Promise<KnowledgeChunkInput[]> {
  return knowledgeChunksFrom(await readKnowledgeCatalog(db, options));
}

/* ------------------------------------------------------------------------ */
/* Refresh */

type StoredChunk = { id: string; kind: string; key: string; hash: string };

/** sha256 (hex) of the chunk's title, content and link: what decides whether its embedding is still valid. */
export function chunkHash(chunk: Pick<KnowledgeChunkInput, "title" | "content" | "link">): string {
  return createHash("sha256").update(JSON.stringify([chunk.title, chunk.content, chunk.link])).digest("hex");
}

/** What a refresh writes: the chunks that are new or whose text changed, and the ids of stored rows no longer produced. */
export function planKnowledgeRefresh(chunks: readonly KnowledgeChunkInput[], stored: readonly StoredChunk[]):
  { writes: (KnowledgeChunkInput & { hash: string })[]; deletes: string[] } {
  const key = (kind: string, sourceKey: string) => `${kind}\u0000${sourceKey}`;
  const produced = new Map<string, KnowledgeChunkInput>();
  for (const chunk of chunks) if (!produced.has(key(chunk.sourceKind, chunk.sourceKey))) produced.set(key(chunk.sourceKind, chunk.sourceKey), chunk);
  const hashes = new Map(stored.map((row) => [key(row.kind, row.key), row.hash]));
  return {
    writes: [...produced.values()].map((chunk) => ({ ...chunk, hash: chunkHash(chunk) }))
      .filter((chunk) => hashes.get(key(chunk.sourceKind, chunk.sourceKey)) !== chunk.hash),
    deletes: stored.filter((row) => !produced.has(key(row.kind, row.key))).map((row) => row.id),
  };
}

/** New rows are inserted; a changed text replaces the row's and clears its embedding; an unchanged row is left as it is. */
const UPSERT_SQL = `INSERT INTO ai_knowledge_chunks(id,source_kind,source_key,title,content,link,content_hash)
  SELECT x.id,x.kind,x.key,x.title,x.content,x.link,x.hash
    FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,kind text,key text,title text,content text,link text,hash text)
  ON CONFLICT (source_kind,source_key) DO UPDATE SET title=EXCLUDED.title,content=EXCLUDED.content,link=EXCLUDED.link,
    content_hash=EXCLUDED.content_hash,embedding=NULL,embedding_model=NULL,updated_at=now()
    WHERE ai_knowledge_chunks.content_hash IS DISTINCT FROM EXCLUDED.content_hash
  RETURNING (xmax=0) AS inserted`;

/**
 * Rebuilds the index from the catalogs: inserts new chunks, rewrites changed ones (their embedding is cleared, so the next
 * enqueueKnowledgeEmbeddings embeds them again) and deletes rows no longer produced. Counts come from the database.
 */
export async function refreshKnowledge(db: Db, options: KnowledgeOptions = {}): Promise<KnowledgeRefreshResult> {
  const chunks = await buildKnowledgeChunks(db, options);
  const stored = await db.query<StoredChunk>("SELECT id,source_kind AS kind,source_key AS key,content_hash AS hash FROM ai_knowledge_chunks");
  const { writes, deletes } = planKnowledgeRefresh(chunks, stored.rows);
  let inserted = 0;
  let updated = 0;
  let deleted = 0;
  if (writes.length) {
    const rows = writes.map((chunk) => ({ id: randomUUID(), kind: chunk.sourceKind, key: chunk.sourceKey, title: chunk.title, content: chunk.content, link: chunk.link, hash: chunk.hash }));
    const result = await db.query<{ inserted: boolean }>(UPSERT_SQL, [JSON.stringify(rows)]);
    inserted = result.rows.filter((row) => row.inserted).length;
    updated = result.rows.length - inserted;
  }
  if (deletes.length) deleted = (await db.query("DELETE FROM ai_knowledge_chunks WHERE id=ANY($1::uuid[])", [deletes])).rowCount ?? 0;
  return { inserted, updated, deleted, total: chunks.length };
}

/** A database error by its SQLSTATE, any other error by its name: never its message, which can hold catalog text. */
function refreshErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
  return error instanceof Error ? error.name : "unknown";
}

export type KnowledgeRefreshOptions = KnowledgeOptions & {
  /**
   * The write stamp of the catalog tables (db/table-stamp.ts). With it the index is rebuilt only when the stamp changed
   * since the last rebuild that worked (2026-12-19, the Supabase egress warning: every rebuild reads all the catalogs,
   * 1.8 MB, and one every 10 minutes around the clock was 60% of what the database sent, for an index that changes a few
   * times a month).
   */
  stamp?: (db: Db) => Promise<string>;
  /** For tests. */
  now?: () => number;
};

/**
 * Rate-limited refresh (at most once per interval per returned function, never two at once), for the worker router or a
 * timer. Never throws: an error is logged by its code and reads false, as does a call that rebuilt nothing.
 *
 * With options.stamp, a call first asks the stamp (at most every KNOWLEDGE_STAMP_CHECK_MS) and rebuilds when it is the
 * first call of this process (a deploy can change the guides and the resources file), when the stamp is not the one read
 * before the last rebuild that worked, or when that rebuild is older than KNOWLEDGE_MAX_AGE_MS. A stamp that cannot be
 * read rebuilds every KNOWLEDGE_UNSTAMPED_INTERVAL_MS. The stamp is read before the catalogs, so a write during a rebuild
 * is seen by the next call.
 */
export function createKnowledgeRefresh(intervalMs: number = KNOWLEDGE_REFRESH_INTERVAL_MS, options: KnowledgeRefreshOptions = {}) {
  const { stamp: readStamp, now = () => Date.now(), ...knowledgeOptions } = options;
  let last = Number.NEGATIVE_INFINITY;
  let checked = Number.NEGATIVE_INFINITY;
  /** The stamp read before the last rebuild that worked (null: none yet, or it could not be read then). */
  let built: string | null = null;
  let rebuilt = false;
  let running = false;
  return async (db: Db): Promise<boolean> => {
    const started = now();
    if (running || started - last < intervalMs) return false;
    if (readStamp && started - checked < KNOWLEDGE_STAMP_CHECK_MS) return false;
    running = true;
    try {
      let stamp: string | null = null;
      if (readStamp) {
        checked = started;
        try { stamp = await readStamp(db); } catch { stamp = null; }
        const age = started - last;
        const due = !rebuilt || (stamp === null ? age >= KNOWLEDGE_UNSTAMPED_INTERVAL_MS : stamp !== built || age >= KNOWLEDGE_MAX_AGE_MS);
        if (!due) return false;
      }
      last = started;
      const result = await refreshKnowledge(db, knowledgeOptions);
      built = stamp;
      rebuilt = true;
      if (result.inserted || result.updated || result.deleted) {
        console.log(`[assistant] knowledge index: ${result.inserted} new, ${result.updated} changed, ${result.deleted} removed, ${result.total} chunks`);
      }
      return true;
    } catch (error) {
      console.error(`[assistant] knowledge refresh failed (${refreshErrorCode(error)})`);
      return false;
    } finally {
      running = false;
    }
  };
}

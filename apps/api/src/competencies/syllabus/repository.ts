// Đề cương chi tiết in the database (AD-SYL-01…05, 2026-12-03): the previews of uploaded files, saving them to their
// courses, the file of a course for download and what the pages show of a syllabus. A course is matched by the code read
// from the file (AD-SYL-03): one course with that code among the courses of the newest CTĐT revisions; of several with
// the same code, the one named like the file; none, "không tìm thấy môn học". The bytes of a file are read only to save
// or download it, never by a list.
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { AuthenticatedUser } from "../../auth/types.js";
import type { DatabasePool } from "../../db/pool.js";
import { fold } from "../../careers/shared.js";
import { CompetencyError } from "../model.js";
import { SYLLABUS_CONTENT_TYPES, type SyllabusReading } from "./extract.js";
import { advanceSyllabusBatch, cancelCourseJobs, enqueueOutcomes } from "./jobs.js";
import { storedOutcomes } from "./validate.js";

type Db = Pick<DatabasePool, "query">;
export type UploadStatus = "ready" | "unreadable" | "not_found" | "ambiguous" | "mismatch" | "duplicate" | "unsupported" | "too_large" | "broken";
/** The statuses whose file is kept and can be saved. */
const SAVEABLE: ReadonlySet<UploadStatus> = new Set(["ready", "unreadable"]);
export type CourseChoice = { id: string; code: string; name: string; cohorts: string[]; syllabusFilename: string | null };

export type UploadItem = {
  id: string;
  seq: number;
  filename: string;
  size: number;
  kind: "docx" | "pdf" | null;
  code: string | null;
  codeSource: "content" | "file_name" | null;
  detectedName: string | null;
  status: UploadStatus;
  message: string;
  saveable: boolean;
  /** The course already has a syllabus, which saving replaces (AD-SYL-04). */
  replaces: boolean;
  course: { id: string; code: string; name: string; cohorts: string[] } | null;
};

const nameKey = (value: string) => fold(value).replace(/[^a-z0-9]+/g, "");

/** The course a file is for (pure): by code, then by name among courses that share the code. */
export function matchCourse(courses: readonly CourseChoice[], code: string | null, name: string | null):
  { status: "ready"; course: CourseChoice } | { status: "not_found" } | { status: "ambiguous"; candidates: CourseChoice[] } {
  if (!code) return { status: "not_found" };
  const same = courses.filter((course) => course.code.toUpperCase() === code.toUpperCase());
  if (same.length === 1) return { status: "ready", course: same[0]! };
  if (!same.length) return { status: "not_found" };
  const named = name ? same.filter((course) => nameKey(course.name) === nameKey(name)) : [];
  return named.length === 1 ? { status: "ready", course: named[0]! } : { status: "ambiguous", candidates: same };
}

const MESSAGES: Record<UploadStatus, string> = {
  ready: "Sẽ lưu và gắn với môn học.",
  unreadable: "Không đọc được chữ trong file (PDF scan hoặc file lỗi): vẫn lưu file để tải về, nhưng AI không cập nhật kỹ năng.",
  not_found: "Không tìm thấy môn học.",
  ambiguous: "Có nhiều môn cùng mã.",
  mismatch: "File là đề cương của môn khác.",
  duplicate: "Trùng môn với một file khác trong lượt này.",
  unsupported: "Chỉ nhận file Word (.docx) hoặc PDF. File .doc cũ hãy lưu lại thành .docx rồi import.",
  too_large: "File lớn hơn 10 MB.",
  broken: "Không mở được file.",
};

/**
 * The preview of one uploaded file (AD-SYL-03), stored until it is saved: what the file is, the code it gives, the course
 * it goes to and whether it can be saved. `targetCourseId` is the course of "Import đề cương chi tiết" in a course's own row:
 * a file of another course is refused, a file without a code goes to it.
 */
export async function previewUpload(client: PoolClient, data: { uploadId: string; userId: string; seq: number; filename: string; file: Buffer;
  reading: SyllabusReading; courses: readonly CourseChoice[]; targetCourseId: string | null }): Promise<UploadItem> {
  const { reading } = data;
  let status: UploadStatus;
  let message = "";
  let course: CourseChoice | null = null;
  if (reading.status === "too_large" || reading.status === "unsupported") status = reading.status;
  else if (data.targetCourseId) {
    course = data.courses.find((item) => item.id === data.targetCourseId) ?? null;
    if (!course) throw new CompetencyError("course_not_found", 404);
    if (reading.code && reading.code.toUpperCase() !== course.code.toUpperCase()) {
      status = "mismatch";
      message = `File ghi mã môn ${reading.code}, không phải môn ${course.code}. Hãy chọn đúng đề cương của môn này.`;
      course = null;
    } else status = reading.status === "ok" ? "ready" : "unreadable";
  } else {
    const match = matchCourse(data.courses, reading.code, reading.name);
    if (match.status === "ready") { course = match.course; status = reading.status === "ok" ? "ready" : "unreadable"; }
    else if (match.status === "ambiguous") {
      status = "ambiguous";
      message = `Mã ${reading.code} có ${match.candidates.length} môn khác tên (${match.candidates.map((item) => item.name).join("; ")}). Hãy import từ dòng của đúng môn đó.`;
    } else {
      status = "not_found";
      message = reading.code ? `Không tìm thấy môn học có mã ${reading.code} trong các chương trình đào tạo đang dùng.`
        : reading.status === "ok" ? "Không tìm thấy môn học: file không ghi mã học phần." : "Không tìm thấy môn học: không đọc được chữ trong file và tên file không có mã học phần.";
    }
  }
  if (course && SAVEABLE.has(status)) {
    const earlier = await client.query<{ filename: string; seq: number }>(`SELECT filename,seq FROM ad_comp_syllabus_uploads
      WHERE upload_id=$1 AND uploaded_by=$2 AND course_id=$3 AND status IN ('ready','unreadable') ORDER BY seq LIMIT 1`, [data.uploadId, data.userId, course.id]);
    if (earlier.rows[0]) {
      status = "duplicate";
      message = `Trùng môn ${course.code} với file "${earlier.rows[0].filename}" (dòng ${earlier.rows[0].seq}); chỉ file đó được lưu.`;
    }
  }
  const saveable = SAVEABLE.has(status) && Boolean(course);
  const replaces = saveable && Boolean(course?.syllabusFilename);
  if (!message) {
    message = MESSAGES[status];
    if (status === "ready" && replaces) message = `Sẽ thay đề cương hiện có của môn ("${course!.syllabusFilename}").`;
    if (saveable && reading.codeSource === "file_name") message += " Mã môn lấy từ tên file.";
  }
  const id = randomUUID();
  const kind = reading.kind;
  await client.query(`INSERT INTO ad_comp_syllabus_uploads(id,upload_id,uploaded_by,seq,filename,content_type,file_data,file_size,sha256,detected_code,
      code_source,detected_name,excerpt,course_id,target_course_id,status,message)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
  [id, data.uploadId, data.userId, data.seq, data.filename, kind ? SYLLABUS_CONTENT_TYPES[kind] : null, saveable ? data.file : null, data.file.length,
    saveable ? createHash("sha256").update(data.file).digest("hex") : null, reading.code, reading.codeSource, reading.name,
    saveable ? reading.excerpt : "", saveable ? course!.id : null, data.targetCourseId, status, message]);
  return { id, seq: data.seq, filename: data.filename, size: data.file.length, kind, code: reading.code, codeSource: reading.codeSource, detectedName: reading.name,
    status, message, saveable, replaces, course: course ? { id: course.id, code: course.code, name: course.name, cohorts: course.cohorts } : null };
}

/** AD-SYL-03: cancelling a preview deletes it. */
export async function discardUpload(db: Db, uploadId: string, userId: string) {
  await db.query("DELETE FROM ad_comp_syllabus_uploads WHERE upload_id=$1 AND uploaded_by=$2", [uploadId, userId]);
}

/**
 * Saves the files of a preview that can be saved (AD-SYL-01, 02, 04): each course gets the syllabus (a former one is
 * replaced and its pending AI work cancelled), its history notes the import, and a readable syllabus is sent to the AI.
 * The preview is then deleted. syllabus_upload_empty (409) when nothing can be saved.
 */
export async function confirmUpload(client: PoolClient, actor: AuthenticatedUser, uploadId: string, aiEnabled: boolean) {
  const rows = (await client.query<{ id: string; courseId: string; filename: string; excerpt: string; status: UploadStatus; code: string; name: string; credits: number }>(
    `SELECT u.id,u.course_id AS "courseId",u.filename,u.excerpt,u.status,c.code,c.name,c.credits::float8 AS credits
      FROM ad_comp_syllabus_uploads u JOIN ad_comp_courses c ON c.id=u.course_id
      WHERE u.upload_id=$1 AND u.uploaded_by=$2 AND u.status IN ('ready','unreadable') AND u.file_data IS NOT NULL ORDER BY u.seq FOR UPDATE OF u`,
    [uploadId, actor.userId])).rows;
  if (!rows.length) throw new CompetencyError("syllabus_upload_empty", 409);
  const batchId = randomUUID();
  await client.query("INSERT INTO ad_comp_syllabus_batches(id,created_by) VALUES($1,$2)", [batchId, actor.userId]);
  let reading = 0, unreadable = 0;
  for (const row of rows) {
    await cancelCourseJobs(client, row.courseId);
    const syllabusId = randomUUID();
    const state = row.status === "unreadable" || !row.excerpt ? "unreadable" : aiEnabled ? "reading" : "stored";
    await client.query(`INSERT INTO ad_comp_course_syllabi(course_id,id,batch_id,filename,content_type,file_data,file_size,sha256,detected_code,code_source,
        detected_name,excerpt,state,imported_by)
      SELECT course_id,$2,$3,filename,content_type,file_data,file_size,sha256,detected_code,code_source,detected_name,excerpt,$4,$5
        FROM ad_comp_syllabus_uploads WHERE id=$1
      ON CONFLICT (course_id) DO UPDATE SET id=EXCLUDED.id,batch_id=EXCLUDED.batch_id,filename=EXCLUDED.filename,content_type=EXCLUDED.content_type,
        file_data=EXCLUDED.file_data,file_size=EXCLUDED.file_size,sha256=EXCLUDED.sha256,detected_code=EXCLUDED.detected_code,code_source=EXCLUDED.code_source,
        detected_name=EXCLUDED.detected_name,excerpt=EXCLUDED.excerpt,state=EXCLUDED.state,error_code=NULL,outcomes=NULL,result=NULL,
        imported_by=EXCLUDED.imported_by,imported_at=now(),updated_at=now()`, [row.id, syllabusId, batchId, state, actor.userId]);
    await client.query(`INSERT INTO ad_comp_events(kind,entity_key,actor_id,snapshot,note) VALUES('course',$1,$2,$3::jsonb,$4)`,
      [row.courseId, actor.userId, JSON.stringify({ syllabus: { filename: row.filename, batchId } }), `Import đề cương chi tiết: ${row.filename}`]);
    if (state === "reading") {
      await enqueueOutcomes(client, { batchId, courseId: row.courseId, syllabusId, requestedBy: actor.userId,
        course: { code: row.code, name: row.name, credits: row.credits }, excerpt: row.excerpt });
      reading += 1;
    } else if (state === "unreadable") unreadable += 1;
  }
  await client.query("DELETE FROM ad_comp_syllabus_uploads WHERE upload_id=$1 AND uploaded_by=$2", [uploadId, actor.userId]);
  await advanceSyllabusBatch(client, batchId);
  return { batchId, saved: rows.length, reading, unreadable, courses: rows.map((row) => ({ code: row.code, name: row.name })) };
}

/** AD-SYL-05: the file of a course's syllabus. */
export async function syllabusFile(db: Db, courseId: string) {
  const found = await db.query<{ filename: string; contentType: string; data: Buffer }>(
    `SELECT filename,content_type AS "contentType",file_data AS data FROM ad_comp_course_syllabi WHERE course_id=$1`, [courseId]);
  const row = found.rows[0];
  if (!row) throw new CompetencyError("syllabus_not_found", 404);
  return row;
}

/** What "Xem chi tiết học phần" shows of a course's syllabus (no file bytes); null without one. */
export async function syllabusDetail(db: Db, courseId: string, courseCode: string) {
  const found = await db.query<{ filename: string; contentType: string; fileSize: number; importedAt: Date; updatedAt: Date; state: string; errorCode: string | null;
    detectedCode: string | null; codeSource: string | null; detectedName: string | null; outcomes: unknown; result: unknown; importedBy: string | null; addedSkills: unknown }>(
    `SELECT s.filename,s.content_type AS "contentType",s.file_size AS "fileSize",s.imported_at AS "importedAt",s.updated_at AS "updatedAt",s.state,
      s.error_code AS "errorCode",s.detected_code AS "detectedCode",s.code_source AS "codeSource",s.detected_name AS "detectedName",s.outcomes,s.result,
      u.display_name AS "importedBy",b.added_skills AS "addedSkills"
      FROM ad_comp_course_syllabi s LEFT JOIN users u ON u.id=s.imported_by LEFT JOIN ad_comp_syllabus_batches b ON b.id=s.batch_id
      WHERE s.course_id=$1`, [courseId]);
  const row = found.rows[0];
  if (!row) return null;
  const added = (Array.isArray(row.addedSkills) ? row.addedSkills : []) as { name?: unknown; groupName?: unknown; courseCodes?: unknown }[];
  const result = row.result && typeof row.result === "object" ? row.result as { status?: string; items?: unknown[] } : null;
  return {
    filename: row.filename, contentType: row.contentType, fileSize: row.fileSize, importedAt: new Date(row.importedAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString(),
    state: row.state, errorCode: row.errorCode, detectedCode: row.detectedCode, codeSource: row.codeSource, detectedName: row.detectedName, importedBy: row.importedBy,
    outcomes: storedOutcomes(row.outcomes),
    applied: result ? { status: result.status === "empty" ? "empty" : "applied", items: (Array.isArray(result.items) ? result.items : []).flatMap((item) => {
      const entry = item as { skillName?: unknown; percent?: unknown; reason?: unknown };
      return typeof entry.skillName === "string" ? [{ skillName: entry.skillName, percent: Number(entry.percent) || 0, reason: typeof entry.reason === "string" ? entry.reason : "" }] : [];
    }) } : null,
    // The skills the course's import added to Cấu hình năng lực for this course.
    addedSkills: added.filter((skill) => Array.isArray(skill.courseCodes) && skill.courseCodes.includes(courseCode))
      .map((skill) => ({ name: String(skill.name ?? ""), groupName: typeof skill.groupName === "string" ? skill.groupName : null })),
  };
}

/** The newest import and how far its AI work is, for the page's progress line. */
export async function latestBatch(db: Db) {
  const found = await db.query<{ id: string; phase: string; createdAt: Date; finishedAt: Date | null; addedSkills: unknown; catalogError: string | null; createdBy: string | null }>(
    `SELECT b.id,b.phase,b.created_at AS "createdAt",b.finished_at AS "finishedAt",b.added_skills AS "addedSkills",b.catalog_error AS "catalogError",
      u.display_name AS "createdBy" FROM ad_comp_syllabus_batches b LEFT JOIN users u ON u.id=b.created_by ORDER BY b.created_at DESC,b.id DESC LIMIT 1`);
  const batch = found.rows[0];
  if (!batch) return null;
  const states = await db.query<{ state: string; count: number }>(
    "SELECT state,count(*)::int AS count FROM ad_comp_course_syllabi WHERE batch_id=$1 GROUP BY state", [batch.id]);
  const count = (state: string) => states.rows.find((row) => row.state === state)?.count ?? 0;
  const added = Array.isArray(batch.addedSkills) ? batch.addedSkills as { name?: unknown }[] : [];
  return {
    id: batch.id, phase: batch.phase, createdAt: new Date(batch.createdAt).toISOString(), finishedAt: batch.finishedAt ? new Date(batch.finishedAt).toISOString() : null,
    createdBy: batch.createdBy, catalogError: batch.catalogError,
    total: states.rows.reduce((sum, row) => sum + row.count, 0),
    reading: count("reading"), waiting: count("waiting"), linking: count("linking"), done: count("done"), failed: count("failed"),
    unreadable: count("unreadable"), stored: count("stored"),
    addedSkills: added.map((skill) => String(skill.name ?? "")).filter(Boolean),
  };
}

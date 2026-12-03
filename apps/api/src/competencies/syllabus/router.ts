// Admin API of đề cương chi tiết (AD-SYL-01…05, 2026-12-03), mounted by the competencies router at /syllabi (after its
// admin session, role and Origin checks; the writes re-check the role in their transaction):
//   POST   /uploads?upload=&seq=&course=   one file (raw body, name in X-File-Name): read, matched and kept as a preview
//   POST   /uploads/:uploadId/confirm      saves the preview's files to their courses and starts the AI
//   DELETE /uploads/:uploadId               drops a preview
//   GET    /batches/latest                  the newest import and its AI progress
// The file of a course (AD-SYL-05) is GET /competencies/courses/:id/syllabus (competencies/router.ts).
import { raw, Router } from "express";
import { z } from "zod";
import type { DatabasePool } from "../../db/pool.js";
import type { CompetencyRepository } from "../repository.js";
import { readSyllabus, SYLLABUS_MAX_BYTES } from "./extract.js";
import { confirmUpload, discardUpload, latestBatch, previewUpload } from "./repository.js";

const uuid = z.uuid();
const uploadQuery = z.object({ upload: uuid, seq: z.coerce.number().int().min(1).max(500), course: uuid.optional() }).strict();
/** A file name as the browser sent it (URI-encoded): no folders, no control characters, at most 200 characters. */
export function uploadName(header: string | undefined): string {
  let name = "";
  try { name = decodeURIComponent(header ?? ""); } catch { name = header ?? ""; }
  name = name.normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu, "").split(/[\\/]/).pop()!.replace(/\s+/g, " ").trim();
  return Array.from(name).slice(0, 200).join("") || "de-cuong.docx";
}

export function createSyllabusRouter(pool: DatabasePool, repository: CompetencyRepository, options: { aiEnabled: boolean }) {
  const router = Router();
  const upload = raw({ type: "application/octet-stream", limit: SYLLABUS_MAX_BYTES });

  router.post("/uploads", upload, async (req, res) => {
    const query = uploadQuery.parse(req.query);
    const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const filename = uploadName(req.get("x-file-name"));
    // Read before any transaction: a PDF takes up to 30 seconds.
    const reading = await readSyllabus(file, filename);
    const courses = (await repository.courses({ cohort: "", q: "", status: "" })).map((course) => ({
      id: course.id, code: course.code, name: course.name, cohorts: course.cohorts, syllabusFilename: course.syllabus?.filename ?? null }));
    const item = await repository.transaction(req.session.user!, (client) => previewUpload(client, {
      uploadId: query.upload, userId: req.session.user!.userId, seq: query.seq, filename, file, reading, courses, targetCourseId: query.course ?? null }));
    res.status(201).json({ item });
  });

  router.post("/uploads/:uploadId/confirm", async (req, res) => {
    const uploadId = uuid.parse(req.params.uploadId);
    z.object({}).strict().parse(req.body ?? {});
    const result = await repository.transaction(req.session.user!, (client) => confirmUpload(client, req.session.user!, uploadId, options.aiEnabled));
    res.status(201).json({ ...result, batch: await latestBatch(pool) });
  });

  router.delete("/uploads/:uploadId", async (req, res) => {
    const uploadId = uuid.parse(req.params.uploadId);
    await repository.transaction(req.session.user!, (client) => discardUpload(client, uploadId, req.session.user!.userId));
    res.json({ ok: true });
  });

  router.get("/batches/latest", async (req, res) => {
    z.object({}).strict().parse(req.query);
    res.json({ batch: await latestBatch(pool) });
  });

  return router;
}

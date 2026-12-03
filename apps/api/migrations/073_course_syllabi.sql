-- Đề cương chi tiết (AD-SYL-01…07, user 2026-12-03: "Giờ tôi muốn làm phần Quản lý đề cương chi tiết").
-- 1. ad_comp_course_syllabi: the one syllabus of a shared course (ad_comp_courses: one code, name and credits), so every
--    cohort with the course uses it and a later cohort never imports it again. The original Word or PDF file is kept for
--    download (AD-SYL-05); excerpt is the part the AI reads (mô tả, mục tiêu, chuẩn đầu ra). Importing the course again
--    replaces the row (AD-SYL-04) and the course history notes it.
-- 2. ad_comp_syllabus_uploads: files read but not saved yet (AD-SYL-03, "xem trước"); saving moves them, and whatever is
--    left is deleted after a day.
-- 3. ad_comp_syllabus_batches and ad_comp_syllabus_jobs: one saved import and its AI work, run by the worker kind of the
--    course proposals: 'outcomes' per course (AD-SYL-06: kiến thức, kỹ năng, thái độ), one 'catalog' job per batch (the
--    skills the syllabi need that Cấu hình năng lực lacks, one shared name each: user 2026-12-03 "tên kỹ năng phải đúng với
--    thực tế và đồng bộ với các môn"), then 'links' per course (AD-SYL-07: skills and weights, applied at once).
-- Only course documents are stored: no student data.
SET LOCAL lock_timeout = '10s';

CREATE TABLE public.ad_comp_syllabus_batches (
  id UUID PRIMARY KEY,
  phase TEXT NOT NULL DEFAULT 'reading' CHECK (phase IN ('reading','catalog','linking','done')),
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  -- The skills the catalog step added: [{ skillId, name, groupName, courseCodes }].
  added_skills JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(added_skills) = 'array'),
  catalog_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE public.ad_comp_course_syllabi (
  course_id UUID PRIMARY KEY REFERENCES public.ad_comp_courses(id) ON DELETE CASCADE,
  -- A new id with every import: the AI jobs name the version they read, so a job of a replaced file changes nothing.
  id UUID NOT NULL UNIQUE,
  batch_id UUID REFERENCES public.ad_comp_syllabus_batches(id) ON DELETE SET NULL,
  filename VARCHAR(200) NOT NULL CHECK (btrim(filename) <> ''),
  content_type TEXT NOT NULL CHECK (content_type IN ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  file_data BYTEA NOT NULL CHECK (octet_length(file_data) BETWEEN 8 AND 10485760),
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 8 AND 10485760),
  sha256 CHAR(64) NOT NULL,
  detected_code TEXT,
  code_source TEXT CHECK (code_source IN ('content','file_name')),
  detected_name TEXT,
  excerpt TEXT NOT NULL DEFAULT '' CHECK (length(excerpt) <= 20000),
  -- stored: kept without AI (AI off); unreadable: no text to read; reading: outcomes asked; waiting: outcomes read, the
  -- batch's catalog step runs; linking: skills asked; done; failed (error_code).
  state TEXT NOT NULL CHECK (state IN ('stored','unreadable','reading','waiting','linking','done','failed')),
  error_code TEXT,
  outcomes JSONB,
  -- What the AI gave the course: { status: 'applied'|'empty', items: [{ skillId, skillName, percent, reason }] }.
  result JSONB,
  imported_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ad_comp_course_syllabi_batch ON public.ad_comp_course_syllabi(batch_id) WHERE batch_id IS NOT NULL;

CREATE TABLE public.ad_comp_syllabus_uploads (
  id UUID PRIMARY KEY,
  -- One preview of one admin: the files chosen together.
  upload_id UUID NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  filename VARCHAR(200) NOT NULL,
  content_type TEXT,
  -- Only a file that can be saved keeps its bytes.
  file_data BYTEA CHECK (file_data IS NULL OR octet_length(file_data) BETWEEN 8 AND 10485760),
  file_size INTEGER NOT NULL,
  sha256 CHAR(64),
  detected_code TEXT,
  code_source TEXT CHECK (code_source IN ('content','file_name')),
  detected_name TEXT,
  excerpt TEXT NOT NULL DEFAULT '' CHECK (length(excerpt) <= 20000),
  course_id UUID REFERENCES public.ad_comp_courses(id) ON DELETE CASCADE,
  -- For one course's own import ("Import đề cương chi tiết" in its row): that course.
  target_course_id UUID REFERENCES public.ad_comp_courses(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('ready','unreadable','not_found','ambiguous','mismatch','duplicate','unsupported','too_large','broken')),
  message TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (upload_id, seq)
);
CREATE INDEX ad_comp_syllabus_uploads_created ON public.ad_comp_syllabus_uploads(created_at);

CREATE TABLE public.ad_comp_syllabus_jobs (
  id UUID PRIMARY KEY,
  batch_id UUID NOT NULL REFERENCES public.ad_comp_syllabus_batches(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('outcomes','catalog','links')),
  course_id UUID REFERENCES public.ad_comp_courses(id) ON DELETE CASCADE,
  -- The syllabus version the job read (ad_comp_course_syllabi.id); NULL for the catalog job.
  syllabus_id UUID,
  requested_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','completed','failed','cancelled')),
  lease_token UUID, lease_until TIMESTAMPTZ, attempts INTEGER NOT NULL DEFAULT 0,
  ai_input JSONB, result JSONB, error_code TEXT, metrics JSONB, ai_model TEXT, prompt_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ,
  CHECK ((kind = 'catalog') = (course_id IS NULL)),
  CHECK ((kind = 'catalog') = (syllabus_id IS NULL))
);
CREATE INDEX ad_comp_syllabus_jobs_queue ON public.ad_comp_syllabus_jobs(status, created_at);
CREATE INDEX ad_comp_syllabus_jobs_batch ON public.ad_comp_syllabus_jobs(batch_id, kind, status);
CREATE INDEX ad_comp_syllabus_jobs_course ON public.ad_comp_syllabus_jobs(course_id) WHERE course_id IS NOT NULL;
CREATE UNIQUE INDEX ad_comp_syllabus_jobs_one_catalog ON public.ad_comp_syllabus_jobs(batch_id) WHERE kind = 'catalog';

-- Like the other tables: no access for the API roles of Supabase (the app connects as the owner).
DO $$ DECLARE t TEXT; r TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['ad_comp_syllabus_batches','ad_comp_course_syllabi','ad_comp_syllabus_uploads','ad_comp_syllabus_jobs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON public.%I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;

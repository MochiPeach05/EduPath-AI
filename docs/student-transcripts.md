# Student profiles and PDF transcripts (STU-PROF-01–05)

> OCR update: see [OCR demo setup](ocr-demo.md). When `OCR_WORKER_KEY` is configured, upload returns 202 and a persistent job; the local Python worker reads PDF text first and falls back to OCR. The synchronous native-only behavior below remains the fallback for deployments without a worker key.

> **Server-side text layer (2026-11-07).** In OCR mode the API first reads every queued PDF on its own server, using the OCR worker's own code in text-only mode (`services/ocr/worker.py --parse --text-only`: PyMuPDF, with numpy and OpenCV for the result marks; never OCR, never Paddle; `apps/api/src/student/text-layer.ts`). A PDF whose every page has a usable text layer is finished there with exactly the worker's result (`completeTranscriptJob`). A PDF that needs OCR, or any failure of the reader, goes back to the queue unchanged for the worker on the PC. While that worker is off, the page says so, as before. The web page is unchanged: `GET /transcript` reports `workerOnline: true` while the server holds or will read a job.
> - **Install:** on Render, `scripts/python-text-layer.mjs` (run by the root `build`) installs `services/ocr/requirements-text.txt` into `services/ocr/.pydeps`. Elsewhere the reader is off unless `TEXT_LAYER_PYTHON` names a Python with those packages.
> - **Health check:** `GET /api/health` reports `textLayer: off | checking | ready`.
> - **Limits:** one PDF at a time; about 95 MB and 1–2 CPU seconds per transcript, measured on 12 test PDFs.

> **Other specialty's courses (2026-11-14).** `GET /transcript` also returns `otherSpecialty`: the passed courses of another specialty that the specialty electives group of the student's standard counts, with that group's label (graduation-standards.md, comp-calc-v24); their rows read "Môn của chuyên ngành khác: được tính vào Nhóm tự chọn …". `convertible` below keeps only those no group can take.

> **Other specialty's mandatory courses (2026-11-08).** `GET /transcript` also returns `convertible` (see [graduation-standards.md](graduation-standards.md)): the passed mandatory courses of another specialty of the cohort's CTĐT. The page marks those rows and notes that the school can convert them into specialty electives; they count in no group.

Students can import, replace, view and delete their own transcript from **Hồ sơ & bảng điểm**, and edit class, current semester, interests and career goal. Identity fields remain read-only.

## Storage and deployment

Migration `007_student_transcripts.sql` adds `student_profiles.interests` and `student_transcripts`. Each user has one current transcript: original PDF in `BYTEA`, parsed document in `JSONB`, filename, byte count, SHA-256, version UUID and timestamps. No files depend on Render's local disk. Keep `DATABASE_AUTO_MIGRATE=true` for migration on server startup, or run `npm run db:migrate --workspace @edupath/api` against the intended database.

The table has RLS enabled and no public/Data API grants. Access goes through the authenticated backend database connection. Every endpoint derives the owner from the session, never from a client-supplied user ID. Mutations check the request Origin and lock/recheck the active student account.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/student/profile` | Read own profile |
| PATCH | `/api/student/profile` | Save allowed personal fields |
| GET | `/api/student/transcript` | Read metadata and parsed JSON |
| POST | `/api/student/transcript` | Import or replace a PDF |
| GET | `/api/student/transcript/file` | Download own original PDF |
| DELETE | `/api/student/transcript` | Delete own PDF and parsed data |
| GET | `/api/admin/students/:id/transcript` | Admin portal: a student's parsed transcript (no PDF) |

Upload uses an `application/pdf` body, `X-File-Name` (URI-encoded), `X-Confirm-Own-Transcript: true` and, for replacement, the current `X-Transcript-Version`. Delete uses JSON `{ "version": "<current UUID>", "confirmed": true }`. Stale versions return 409. Parsing and validation finish before an atomic database replacement; invalid imports preserve existing data.

## Admin view (policy 2026-10-26)

User, 2026-10-25: "ở trong phần xem chi tiết sinh viên của quản trị viên có thể xem thêm bảng điểm của sinh viên định dạng giống như của bên sinh viên". The policy then said only the student sees the scores, so policy 2026-10-26 lets the Khoa's admins see the scores and results (never the PDF). User, 2026-10-26: "Những bảng điểm trước đó auto duyệt hết đi bảng điểm sau này mới cần phải đồng ý, không để lại ghi chú gì hết": every stored transcript is shown, those imported earlier included, and no one is asked again; a new import agrees to the current policy as before.

- `GET /api/admin/students/:id/transcript` (admin portal roles): `{ transcript: { updatedAt, data } }`, or `{ transcript: null }` when none is stored.
- `consent.ts` `CONSENT_VALID_SINCE = "2026-10-25"` (= web `consentValidSince`; `isValidConsent`): consents given under 2026-10-25 still count for the survey, the AI roadmap, career guidance and a new competency assessment; new consents are recorded under 2026-10-26.
- Web: the tables of the student page are `TranscriptTables.tsx` (term and search filters, eight columns, printed summaries, notes), shared by `StudentTranscript.tsx` and the admin student details (`StudentProfiles.tsx`, section **Bảng điểm**).

## Extraction and display

PDF.js extracts positioned text in a worker. The parser targets the university eight-column native PDF layout: ordinal, course code, name, credits, score /10, score /4, letter and result. It preserves transfer credits ("Điểm bảo lưu"), semester groupings, multiline course names and the printed semester summaries. Empty grades stay null. In the native PDF the result column is an icon with no text layer, so those cells are stored as blank (`result: null`); the parser itself does not guess. Its warning reads: "Ô Kết quả chỉ có biểu tượng (không có lớp chữ) được đọc là trống; khi ô Kết quả trống, Đạt/Không đạt được xác định theo điểm chữ chính thức: A+ đến D là Đạt, F là Không đạt." Transcripts imported earlier keep their stored warning. The OCR worker reads the icons and stores "Đạt"/"Không đạt".

**Course codes.** Both code formats are accepted (`COURSE_CODE_PATTERN`): the current one (`71ITBS10103`), and the old one of three letters and four digits that K26 courses and the GDTC courses of K27/K28 carry (`DIT0070`, `DGT0010`). The OCR adapter uses the same pattern. Before 2026-10-23 only the current format was read, and a numbered row whose code did not match made the parser refuse the whole file (`unreadable_rows`). So no K26 transcript, and no K27/K28 transcript with GDTC (1)/(2), could be imported. The OCR worker (`services/ocr`, which production uses) kept its own current-format-only pattern until the afternoon of 2026-10-23, so real K26 and K27 exports were still refused (`unreadable_grades`: every old-code row was flagged). It now uses the same two formats, and its semester GPA cross-check leaves out the old GDTC/GDQP codes (`DGT…`, `DQP…`) like `71PE…`/`71NAD…`.

**Rows kept as printed (2026-10-23, user: "khung bảng điểm vẫn như cũ thì lưu hết … ký hiệu mới lạ cũng lấy luôn").** Only the frame can refuse a transcript now: a file that is not a readable PDF, no text layer without OCR (`scanned_pdf`), no 8-column header or no numbered course row at all (`unsupported_layout`), the portal's "Xem điểm theo CTĐT" table, known by its column "Môn tương đương" (`curriculum_view`, 2026-11-05: it lists the whole curriculum under planned terms and has no hệ 10), more than 1,000 rows, or an OCR result that breaks the worker contract (`invalid_ocr_result`: wrong types or sizes, `course_count` or page numbers that do not add up). Every numbered row inside the frame is saved with its values as printed:

- a code of another format (`71ITBS10203A`, `AB123`), an empty code or name;
- a letter mark the pages do not know (`P`, `CT` …) and a result text they do not know (`Miễn` …);
- a score or credit cell that is not a number: the score is null and the credit 0, and `printed.score10` / `printed.score4` / `printed.credits` keep the text, which the page shows in place of the value;
- a row before any term heading (section `unknown`, "Chưa rõ học kỳ"), a term heading outside consecutive years and HK01–HK03, and a repeated ordinal in one term.

Such a row carries `review` (`invalid_course_code`, `unrecognized_letter_grade`, `invalid_score_10`, `missing_credits`, `missing_semester_context`, `unusual_term`, `duplicate_row`, the OCR worker's issue names …). The transcript page tints it and writes "Cần kiểm tra: …" under the course name (`reviewLabels` in `apps/web/src/student/transcript/transcript-results.ts`), and the transcript gets the warning "Có n dòng có mã môn, ký hiệu hoặc ô khác dạng thường gặp …". Rows of the PDF that are not numbered course rows (the OCR worker's `unparsed_rows`, a code without an ordinal in the native PDF) are not saved and get their own warning "Có n dòng trong PDF không đọc được thành dòng môn học …" with the pages. Before, any of these refused the whole file (`unreadable_rows`, `unreadable_grades`, `missing_semester`, `duplicate_rows`, `invalid_ocr_result`); the messages stay for old jobs. The rest of the system needed no change: an unknown mark with a printed result follows the result, without one the course is "graded, result unknown" (`graded_unknown`) like an unreadable result before; a row without a code is shown but not matched to any course.

The page shows `sections[].courses[]` as one table per term, with term and course filters. `GET /api/student/transcript/file` returns the original PDF; the page has no download button.

JSON contains `schemaVersion`, `parserVersion`, `pageCount`, `courseCount`, `sections` and `warnings`. Sections contain academic year, semester, courses and source summary labels/values. Course rows retain source page and the conditional-course marker. Printed totals are not recalculated from filtered rows.

## Pass/fail from the letter grade

`apps/web/src/student/transcript/transcript-results.ts` decides each row for the transcript, curriculum and training-plan pages. The graduation page receives every course state from the API instead (`apps/api/src/competency-assessment/course-state.ts`, same rules, see below):

- A printed result always wins: "Đạt…" or ✓ is a pass; "Không đạt…", "Chưa đạt…" or ✗ is a fail; any other text stays unknown.
- Letter MT is an exemption and passes.
- **VT** (vắng thi, absent from the exam; 2026-10-21) is printed in the score and letter columns alike. It is read as a failed attempt without a score; the page shows it in red like an F. The VLU semester GPA counts it at 0 (for example (7.2 + 6.72 + 7.92 + 0) / 12 = 1.82 on a real export), and so do the OCR cross-check and the graduation page's calculated GPA.
- **CT** (cấm thi, barred from the exam; user 2026-10-26: "CT … là chữ cấm thi cũng là không đạt") is read exactly like VT: printed in all three columns, a failed attempt without a score, red like an F, 0 in the GPA (`NO_SCORE_LETTERS` in `transcript-parser.ts` and `services/ocr/test_ocr.py`). Transcripts stored before carry "điểm hệ 10/hệ 4 không phải số, ký hiệu điểm chữ lạ" on their CT rows; `withoutSettledReviews` drops these marks and the printed "CT" cells when a transcript is served (student and admin pages), so no one has to upload again.
- Only when the result cell is blank: A+, A, B+, B, C+, C, D+ and D pass, and F, VT and CT fail. This is the same `PASS_LETTERS` set as the OCR pipeline (`services/ocr/test_ocr.py`). Since 2026-11-16 the pages show these results without a note under them (user: "Xóa cái chữ suy ra từ điểm chữ đi"); the warnings that count them stay.
- Without a letter, a row with scores is graded but unknown; a row without scores is a registration that has no grade yet.
- Across retakes any pass wins. A course counts as inferred only when no attempt printed or exempted its result.

The cases are shared with the API in `apps/api/src/competency-assessment/fixtures/result-cases.json`; `transcript-results.test.ts` reads that file at test time.

**Credit cross-check (transcript page).** Passed credits are compared with the "Tổng số tín chỉ tích lũy" printed for the latest graded term. Condition-only courses are left out (GDTC/GDQP: codes 71NAD/71PE or rows marked (*)), and each course counts once. Passes from regular terms always count. The transcript page has no programme list, so transferred passes ("Điểm bảo lưu") widen the accepted range instead; for example, preparatory English is transferred but not accumulated. When the printed total falls outside the range, the page warns "Tổng tín chỉ chưa khớp với bảng điểm". The sample transcript matches its printed total. The graduation page runs its own check on the server (below).

## Graduation check (reference only)

The graduation page (`/dashboard#graduation`) no longer computes anything in the browser and no longer has a selected-standard combobox: the web engine (`apps/web/src/graduation-assessment.ts`, `graduation-scores.ts`) and its tests were deleted. `GET /api/student/graduation` resolves the student's own standard on the server from the cohort in the account and the specialty in the profile (`apps/api/src/graduation/resolve.ts`) and returns it with a server evaluation (`apps/api/src/graduation/evaluation.ts`) built on the same engine as the competency assessment (`apps/api/src/competency-assessment/graduation.ts`, `comp-calc-v5`). The page only displays that evaluation. Response, page layout and unresolved states: [graduation standards](graduation-standards.md).

- Course states follow the rules above (a printed result first, then the letter grade; MT passes; across retakes any pass wins). A registration without a grade after an F counts as in progress.
- Each group has a lower bound (passed or MT) and an upper bound (plus graded courses whose result cannot be read). A group passes once the lower bound meets the requirement, even when the upper bound is unknown; it fails when even the upper bound cannot, and is otherwise "Chưa xác định". Mandatory groups count courses, (*) included; elective groups count credits (the standard's credit, else the CTĐT credit, else the transcript credit of the selected attempt). Groups are matched by their member courses, never by name; groups that share a name are labelled with their course count and first code (`<name> · n học phần, gồm <first code>`).
- Total credits use the printed "Tổng số tín chỉ tích lũy" (or "Số tín chỉ tích lũy") of the latest graded term. Without one, they are estimated from passed courses of the programme (standard ∪ CTĐT, each code once, condition-only courses left out); courses outside the programme, such as preparatory English, are not accumulated. An unreadable or conflicting printed value falls back to the estimate with a `printed_credits_unreadable` warning.
- Credit cross-check: the printed total matches when it lies within the estimate's bounds (lower = passed credits, upper = plus unclear results, tolerance 1e-6); otherwise the evaluation carries a `credits_mismatch` warning with both numbers.
- A missing `gpaScale` reads as 4. The synthetic cases in `apps/api/src/competency-assessment/fixtures/graduation-cases.json` now feed the shared engine's test (`graduation.test.ts`). The school's decision is the official result.

**Graduation advice and transcript changes.** Replacing or deleting the transcript (native upload, OCR job or `DELETE`) deletes the student's competency results and AI graduation advice (`stu_grad_advice`) in the same transaction. After a native upload or an OCR job has committed a new transcript, and only when `AI_WORKER_KEY` is configured, a best-effort hook queues AI graduation advice for it once the response is sent, so the advice is usually ready when the student opens the graduation page. The hook never fails or delays the import and logs only an error code. It does not run for a rejected upload, an OCR enqueue, a failed OCR job or a deletion. See [graduation advice](graduation-advice.md).

## Limits and testing

Limits: 5 MB, 20 pages, 1,000 course rows, 25-second extraction timeout, one extraction worker at a time per server instance. Without `OCR_WORKER_KEY`, scanned/image-only PDFs are rejected (`scanned_pdf`); with it, uploads go to the OCR worker (see [OCR demo setup](ocr-demo.md)). Encrypted files and unsupported layouts are rejected. The supplied three-page PDF extracted 50 course rows (3 transfer rows and 47 rows across 9 semesters). The source file contains no usable student identity for ownership verification, so upload requires the student's explicit confirmation. Uploaded records are not institution-verified.

The sample PDF and extracted personal data are not committed or automatically assigned to a user. Unit tests use synthetic rows only: `apps/web/src/student/transcript/transcript-results.test.ts`, `student-plan-results.test.ts`, `student-graduation-data.test.ts` and `StudentGraduation.test.tsx`; on the API, `apps/api/src/graduation/*.test.ts` (resolver, evaluation and the student graduation API) and `apps/api/src/student/competency-cascade.test.ts` (results and advice deleted with the transcript, post-import hook).

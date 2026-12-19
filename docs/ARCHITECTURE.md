# Kiến trúc EduPath AI

Tài liệu mô tả cách mã nguồn được chia thành module, cách các phần nói chuyện với nhau và các quy ước khi thêm chức năng mới. Chi tiết nghiệp vụ của từng chức năng nằm ở các tài liệu riêng trong `docs/`; bảng ở mục 3 và mục 4 trỏ tới chúng.

Cập nhật lần cuối: 07/12/2026 cho các mục 3.3, 4.2–4.4 và 9 (tổ chức lại mã nguồn); các mục còn lại theo trạng thái ngày 20/10/2026.

## 1. Tổng quan

EduPath AI là một monorepo npm (`workspaces: apps/*`). Hệ thống gồm:
- hai ứng dụng: API Express và web React;
- hai worker chạy cục bộ trên máy của nhóm: AI và OCR;
- các script kiểm tra tích hợp.

```mermaid
flowchart LR
  B[Trình duyệt<br/>sinh viên / quản trị viên] -->|HTTPS| API[apps/api<br/>Express 5 + TypeScript]
  API -->|phục vụ bản build| WEB[apps/web<br/>React 19 + Vite]
  API --> DB[(PostgreSQL<br/>Supabase trên production)]
  API -->|OAuth| ENTRA[Microsoft Entra ID]
  AIW[services/ai<br/>worker AI cục bộ] -->|kéo việc: /api/worker/competency-assessments| API
  AIW --> OLL[Ollama<br/>gemma4:e4b]
  OCRW[services/ocr<br/>worker OCR Python] -->|kéo việc: /api/worker/transcripts| API
```

- **Một tiến trình phục vụ tất cả.** Trên Render, `npm run build` build cả hai app; `npm start` chạy API. API vừa trả `/api/*` vừa phục vụ `apps/web/dist`, và mọi đường dẫn còn lại trả `index.html`.
- **Không có máy AI trên server.** Worker AI chạy trên laptop của nhóm. Worker tự kéo việc từ hàng đợi trong PostgreSQL bằng khóa `AI_WORKER_KEY`, nên API không bao giờ gọi ra máy AI. Thiếu khóa thì các chức năng AI tắt, phần còn lại vẫn chạy.
- **Code tính số liệu, AI chỉ diễn giải và gợi ý.** Điểm năng lực, khoảng trống kỹ năng và xét tốt nghiệp do code tính (hàm thuần, có test). Gemma chỉ viết nhận xét và đề xuất trong danh sách do code dựng sẵn. Server kiểm tra lại mọi câu trả lời của AI trước khi lưu.

## 2. Thư mục

| Thư mục | Nội dung |
| --- | --- |
| `apps/api` | API: `src/` (mã nguồn theo module), `migrations/` (SQL đánh số), `workers/` (worker thread đọc Excel), `data/` (tệp CTĐT/KHĐT mẫu dùng cho seed). |
| `apps/web` | Giao diện: `src/` chia theo cổng và chức năng (mục 4.2), `public/` (ảnh, logo). |
| `services/ai` | Cấu hình và script khởi động worker AI (mã worker nằm trong `apps/api/src/ai-worker`). |
| `services/ocr` | Worker OCR bằng Python (PaddleOCR) đọc PDF bảng điểm. |
| `scripts` | `verify-*.mjs` (kiểm tra tích hợp trên PostgreSQL thật, schema tạm), `setup-*-worker.mjs`, seed tài khoản demo. |
| `data/demo-accounts` | Danh sách tài khoản demo (không có dữ liệu sinh viên thật). |
| `docs` | Tài liệu từng chức năng và tài liệu này. |
| `requirements` | Danh sách chức năng (Excel) của nhóm. |

Dữ liệu sinh viên thật (bảng điểm, kết quả OCR) không bao giờ nằm trong repo: `output/` và `.env*` đã nằm trong `.gitignore`.

## 3. API (`apps/api/src`)

### 3.1 Đường đi của một request

`app.ts` dựng toàn bộ pipeline theo thứ tự:

1. `helmet` và các header bảo mật.
2. Router của worker (`/api/worker/transcripts`, `/api/worker/competency-assessments`). Các router này nằm trước bộ đọc JSON chung, tự xác thực bằng `Authorization: Bearer <khóa>` (so sánh SHA-256 + `timingSafeEqual`) và tự giới hạn kích thước body.
3. Bộ đọc JSON: 2 MB cho `/api/admin/graduation` và `/api/admin/competencies`, 100 kB cho phần còn lại.
4. `correlationId`; kiểm tra Origin cho `/api/auth` và `/api/admin`.
5. Session (`express-session` + bảng session PostgreSQL), rồi kiểm tra tài khoản còn hoạt động.
6. Router của từng module (bảng 3.2). Quyền được kiểm tra trong router bằng `middleware/authorization.ts` và lại trong transaction ghi (`access(..., true)`).
7. Static web + fallback `index.html`; 404 JSON cho `/api/*`; `errorHandler`.

`server.ts` đọc cấu hình (`config.ts`), chạy migration khi `DATABASE_AUTO_MIGRATE=true` rồi mới mở cổng. Không có `DATABASE_URL` thì chạy chế độ xem thử: người dùng và session lưu trong bộ nhớ.

### 3.2 Module

| Đường dẫn API | Module | Trách nhiệm | Tài liệu |
| --- | --- | --- | --- |
| `/api/auth` | `auth/` | Đăng nhập Microsoft Entra ID (MSAL), session, nhật ký đăng nhập | `SPRINT_2_ADMIN_AUTH.md` |
| — | `users/` | Kho người dùng: PostgreSQL hoặc bộ nhớ (chế độ xem thử) | |
| `/api/admin/accounts`, `/api/admin/students` | `admin/` | Tài khoản quản trị, phân quyền, khóa/mở; hồ sơ sinh viên | `ADMIN_GLOBAL_SCOPE.md`, `SPRINT_2_STUDENT_PROFILES.md` |
| `/api/student` | `student/` | Hồ sơ, khảo sát định hướng và thành tích (migration 048), bảng điểm (PDF → OCR → JSON), đồng ý xử lý dữ liệu | `student-transcripts.md`, `profile-survey.md`, `STUDENT_WORKSPACE.md` |
| `/api/admin/curricula`, `/api/student/curricula` | `curricula/` | Chương trình đào tạo: nhập Excel, phiên bản, học phần, quan hệ tiên quyết | `curriculum-guide.md` |
| `/api/admin/plans`, `/api/student/plans` | `plans/` | Kế hoạch đào tạo theo khóa | `training-plan-guide.md`, `student-plans.md` |
| `/api/admin/graduation`, `/api/student/graduation` | `graduation/` | Tiêu chuẩn xét tốt nghiệp; đánh giá cho từng sinh viên (`evaluation.ts`, thuần) | `graduation-standards.md` |
| `/api/student/graduation/advice` | `graduation/advice/` | Lời khuyên tốt nghiệp do AI viết, tự xếp hàng theo dấu vân tay dữ liệu | `graduation-advice.md` |
| `/api/student/study-plan` | `study-plan/` | Lộ trình học tập (theo Stellic): theo dõi tiến độ theo tiêu chuẩn tốt nghiệp, kế hoạch học tập thủ công theo học kỳ, kiểm tra tiên quyết/học kỳ mở môn/giới hạn tín chỉ (migration 046) | `study-roadmap.md` |
| `/api/student/roadmap` | `roadmap/` | Lộ trình học tập 3 tháng do AI soạn như cố vấn học tập: môn cần học, môn cần cải thiện, kỹ năng nên tự học, lời khuyên theo khảo sát định hướng (job `study_roadmap`, migration 047) | `study-roadmap.md`, `profile-survey.md` |
| `/api/admin/careers`, `/api/student/careers` | `careers/` | Lĩnh vực, kỹ năng (danh mục dùng chung), nghề nghiệp, yêu cầu kỹ năng | `career-positions.md` |
| `/api/student/career-guidance` | `career-guidance/` | Định hướng nghề nghiệp: mức phù hợp với từng nghề của danh mục (cùng phép tính với Khoảng trống kỹ năng), nghề khớp Khảo sát định hướng | `career-guidance.md` |
| `/api/admin/careers/requirements/ai-suggestions` | `careers/ai-suggestions/` | AI đề xuất kỹ năng cho nghề nghiệp | `career-ai-suggestions.md` |
| `/api/admin/competencies` | `competencies/` | Nhóm năng lực, cấu hình năng lực, cấu hình môn học (môn học dùng chung cho mọi khóa, migration 038; liên kết + trọng số) | `competency-management.md` |
| `/api/admin/competencies/ai` | `competencies/ai/` | AI tạo liên kết kỹ năng kèm trọng số; chạy AI cho các môn chưa có liên kết | `competency-management.md` |
| `/api/student/competency-assessments` | `competency-assessment/` | Đánh giá năng lực, khoảng trống kỹ năng, tiến độ, lịch sử theo học kỳ | `competency-assessment.md` |
| `/api/worker/competency-assessments` | `competency-assessment/ai/` | Nhận xét AI cho sinh viên; **cửa chung của worker AI** cho mọi loại việc | `competency-assessment.md` |
| — | `ai-worker/` | Mã worker AI chạy trên máy cục bộ (`npm run ai-worker`): client, Ollama, vòng lặp | `services/ai/README.md` |
| — | `db/`, `session/`, `middleware/` | Pool PostgreSQL, migration, session store, phân quyền | |

### 3.3 Cấu trúc bên trong một module

Mỗi module nghiệp vụ dùng cùng một khuôn:

| Tệp | Vai trò |
| --- | --- |
| `router.ts` | HTTP: kiểm tra input bằng `zod` (`.strict()`), quyền, mã lỗi; chuyển `ZodError` và lỗi riêng của module thành JSON `{ error: "<mã>" }`. |
| `repository.ts` | SQL qua `pg`, transaction, khóa (`FOR UPDATE`, advisory lock), token phiên bản `x-version` chống ghi đè. |
| `model.ts` | Schema `zod`, kiểu dữ liệu, lớp lỗi (`CompetencyError`, `CareerError`…). |
| `parser.ts`, `seed.ts`, `seed-cli.ts` | Nhập Excel (chạy trong `apps/api/workers/*.mjs` để không chặn event loop) và seed. |
| `ai/prompt.ts` | Dựng prompt và JSON schema cho Gemma; hàm thuần, có test. Chỉ gửi dữ liệu cần thiết, không gửi dữ liệu cá nhân. |
| `ai/validate.ts` | Kiểm tra câu trả lời của AI: schema, khóa hợp lệ, không bịa số, không link/HTML; hàm thuần, có test. |
| `ai/jobs.ts` | Hàng đợi: xếp việc, claim, gia hạn lease, hoàn tất, hết hạn (SQL). |

Ranh giới quan trọng nhất là **tính toán thuần tách khỏi I/O**:

```mermaid
flowchart LR
  I[inputs.ts<br/>đọc DB trong 1 snapshot<br/>REPEATABLE READ READ ONLY] --> C[calculate.ts<br/>hàm thuần, CALC_VERSION]
  C --> R[repository.ts<br/>lưu kết quả]
  R --> Q[ai/queue.ts<br/>xếp việc nhận xét]
  Q -.->|worker kéo việc| W[ai-worker]
  W -.->|câu trả lời| V[ai/validate.ts + key-cleanup.ts]
  V --> R
```

`calculate.ts`, `graduation/evaluation.ts`, `competency-assessment/graduation.ts`, `plan-progress.ts` và mọi `ai/prompt.ts`, `ai/validate.ts` không đọc DB hay mạng. Nhờ vậy test được bằng dữ liệu tổng hợp (`fixtures/`, `test-fixture.ts`) và kết quả lặp lại được. Mỗi lần đổi cách tính phải tăng `CALC_VERSION`; mỗi lần đổi prompt phải tăng `PROMPT_VERSION` hoặc `COURSE_AI_PROMPT_VERSIONS`. Phiên bản được lưu kèm kết quả.

Phần nhiều module cùng cần nằm ở một chỗ (gom lại ngày 07/12/2026). Trước khi viết mới, dùng lại:

| Cần | Dùng |
| --- | --- |
| Transaction ghi: `BEGIN` … `COMMIT`, `ROLLBACK` khi lỗi, trả kết nối về pool | `db/transaction.ts`: `inTransaction(pool, work)` |
| Đọc nhiều bảng trong một ảnh chụp nhất quán (`REPEATABLE READ READ ONLY`) | `db/transaction.ts`: `inReadOnlySnapshot(pool, work)` |
| Router sinh viên đọc dữ liệu dùng chung (CTĐT, KHĐT, tiêu chuẩn xét tốt nghiệp, cấu hình năng lực, nghề nghiệp) mà không tải lại từ database mỗi lần | `db/reference-pool.ts`: `referenceReads(pool, cache)`; `app.ts` đã bọc sẵn `studentPool` cho mọi router `/api/student`. Không dùng cho router quản trị hay route của AI worker (chúng ghi các bảng này) |
| Biết các bảng danh mục có vừa bị sửa hay không mà không đọc lại bảng (một truy vấn nhỏ trên thống kê của PostgreSQL) | `db/table-stamp.ts`: `readTableStamp(db, tables)`, `readReferenceStamp(db)` |
| Đọc bảng điểm đã lưu và kết quả đánh giá năng lực mới nhất của sinh viên (hai dòng lớn, 24 kB và 156 kB) mà database chỉ gửi lại khi dòng đã đổi | Dùng đúng hai câu lệnh `TRANSCRIPT_SQL`, `NEWEST_ASSESSMENT_SQL` của `db/student-rows.ts` qua `studentPool`; ngoài `studentPool` thì bọc kết nối bằng `db/student-row-cache.ts`: `rows.reads(client)` |
| Tính số liệu cho mọi sinh viên trong một lượt (báo cáo quản trị, tác vụ chạy nền) mà không đọc lại danh mục và hai dòng lớn cho từng sinh viên | Làm như `computeRow` trong `admin/reports/cache.ts`: `await reference.validate()`, `reference.reader()`, rồi trong `inReadOnlySnapshot` đọc qua `snapshotReads(rows.reads(client), reader)`; `app.ts` truyền sẵn `referenceCache` và `studentRows` |
| Cửa vào của router sinh viên: `no-store`, 503 khi không có database, kiểm tra Origin khi ghi, tài khoản còn hoạt động, chế độ chỉ đọc | `middleware/student-access.ts`: `studentAccess(pool, options)` |
| Chuỗi: thoát ký tự regex, so mã, bỏ trùng, viết hoa chữ đầu, gộp khoảng trắng, bỏ dấu để so sánh (`fold`) | `text.ts` |
| Mốc thời gian của database sang chuỗi ISO | `db/timestamp.ts`: `iso` |
| Khóa so khớp mã học phần | `competency-assessment/course-state.ts`: `courseKey` |
| `GET /status` của các router AI quản trị | `competency-assessment/ai/suggestion-status.ts`: `suggestionStatusRoute` |

Một tệp quá lớn được chia thành các tệp cùng thư mục, cùng tiền tố tên: `assistant/knowledge.ts` + `knowledge-*.ts`, `competency-assessment/ai/prompt.ts` + `prompt-*.ts`, `advisors/import.ts` + `import-*.ts`, `overview/overview.ts` + `overview-*.ts`. Tệp gốc giữ phần điều phối và hằng phiên bản; tệp con không import ngược lại tệp gốc, và nơi dùng import thẳng từ tệp đang chứa hàm (không để re-export).

### 3.4 Worker AI và hàng đợi

- **Bốn loại việc** (`AI_JOB_KINDS` trong `competency-assessment/ai/worker-protocol.ts`):
  - `competency_assessment`: nhận xét năng lực;
  - `career_skill_suggestion`: kỹ năng cho nghề nghiệp;
  - `graduation_advice`: lời khuyên tốt nghiệp;
  - `competency_course_suggestion_v2`: liên kết kỹ năng và trọng số cho học phần.
- **Một cửa chung.** Mỗi loại việc có bảng hàng đợi riêng trong module của nó (`*/ai/jobs.ts`). Worker chỉ gọi `/api/worker/competency-assessments/{heartbeat,claim,:id/extend,:id/complete}`. Router chung hỏi lần lượt từng hàng đợi theo thứ tự ưu tiên: đề xuất kỹ năng, lời khuyên tốt nghiệp, nhận xét năng lực, rồi việc của học phần.
- **Worker báo loại việc nó biết** trong `heartbeat`/`claim`. Thêm loại việc mới hoặc đổi giao thức thì phải khởi động lại worker trên laptop. Đổi prompt hay schema thì không cần, vì worker chỉ chuyển nguyên prompt sang Ollama.
- **Lease 15 phút, tối đa 2 lần thử.** Việc chờ quá 24 giờ thành `worker_timeout`. `ai_input` bị xóa khi việc kết thúc. Câu trả lời sai định dạng thành `invalid_ai_output` và không bao giờ hiển thị.
- **Chế độ suy luận.** Job gửi `think: true` cho các việc cần chất lượng (nhận xét năng lực, việc của học phần). Ollama luôn nhận `num_ctx` 16384 để không phải nạp lại mô hình.

### 3.5 Phụ thuộc giữa các module

Mũi tên A → B nghĩa là A import B (đo bằng import tương đối, không tính test):

```mermaid
flowchart TB
  app[app.ts / config] --> auth & admin & student & curricula & plans & graduation & careers & competencies & ca[competency-assessment]
  admin --> auth
  users --> auth
  student --> ca
  student --> gadv[graduation/advice]
  curricula --> auth
  plans --> curricula
  graduation --> curricula & ca & student & gadv
  gadv --> graduation & ca & caai[competency-assessment/ai]
  careers --> csug[careers/ai-suggestions]
  csug --> careers & caai
  competencies --> careers & curricula & cai[competencies/ai]
  cai --> competencies & careers & curricula & csug & caai
  ca --> curricula & graduation & plans & student
  caai --> ca & cai & csug & gadv
  aiw[ai-worker] --> caai
```

Mọi module đều dùng `db/` và `middleware/` (không vẽ). Có các vòng phụ thuộc đã biết, đều chạy được vì import ở mức hàm chứ không chạy lúc nạp module:
- `competency-assessment` ↔ `graduation`, vì cả hai dùng chung lõi xét tốt nghiệp;
- `student` → `competency-assessment`, vì xóa bảng điểm phải xóa kết quả đánh giá;
- `competency-assessment/ai` ↔ các `*/ai`, vì đây là cửa chung của worker.

Khi thêm code, không tạo thêm vòng mới. Phần dùng chung nên tách thành hàm thuần ở module thấp hơn.

### 3.6 Cơ sở dữ liệu và migration

- `apps/api/migrations/NNN_ten.sql` chạy theo số. Runner (`db/migrate.ts`) ghi checksum từng tệp vào `schema_migrations` và **từ chối khởi động nếu một tệp đã chạy bị sửa**.
- Không bao giờ sửa migration đã lên production. Muốn thay đổi thì thêm số tiếp theo (hiện là 065).
- Production tự chạy migration khi deploy (`DATABASE_AUTO_MIGRATE=true`); server chỉ mở cổng sau khi chạy xong.
- Bảng mới bật Row Level Security và thu quyền của `anon`/`authenticated`/`service_role`, theo mẫu ở `034_competency_ai_suggestions.sql`.
- Có phần được **giữ lại dù không còn dùng**, vì production đã chạy và xóa sẽ làm lệch lịch sử migration:
  - cột của 033 (`runner`, `scoring_mode`, `ai_scoring`);
  - chế độ `skills` của 035/036.
- Bốn bảng không còn dùng đã được **064** xóa (12/11/2026), nên database còn 55 bảng:
  - `ad_comp_imports`, `ad_comp_import_aliases` của phần nhập Excel đã xóa;
  - `ad_comp_skill_field_groups` của 037 (nhóm theo lĩnh vực, đã hoàn tác);
  - `ad_comp_skill_majors` của 054 (ngành áp dụng, đã hoàn tác).
  File 026/037/054 giữ nguyên; trên database mới, 064 xóa các bảng ngay sau khi chúng được tạo.

## 4. Web (`apps/web/src`)

### 4.1 Định tuyến và cổng

`main.tsx` → `App.tsx`; `core/routing.ts` chọn trang theo đường dẫn:

| Đường dẫn | Thành phần | Ghi chú |
| --- | --- | --- |
| `/` | `LandingPage` | Trang giới thiệu công khai; FAQ và chính sách ở `PublicInformationPage`. |
| `/login` | `App.tsx` | Đăng nhập Microsoft. |
| `/dashboard#<trang>` | `StudentWorkspace` | Cổng sinh viên. Các trang chọn bằng hash: tổng quan, hồ sơ và bảng điểm, đánh giá năng lực, khoảng trống kỹ năng, nghề nghiệp, CTĐT, kế hoạch, tốt nghiệp. `StudentCompetency` được nạp lười (`lazy`). |
| `/quantri/*` | `AdminPortal` → `AdminWorkspace` | Cổng quản trị. Thanh bên và tiêu đề trang lấy từ `admin/admin-navigation.ts` (nhóm Quản lý nghề nghiệp, Quản lý năng lực). |

Vai trò quyết định cổng duy nhất của mỗi người dùng; email `@vlu.edu.vn` chỉ vào cổng quản trị khi đã được cấp quyền.

### 4.2 Thư mục

Mã web chia theo cổng, rồi theo chức năng (tổ chức lại ngày 06/12/2026; trước đó `src/` là một thư mục phẳng 245 tệp). Test, CSS và kiểu API nằm cạnh tệp chúng phục vụ; tên tệp không đổi.

| Thư mục | Nội dung |
| --- | --- |
| `src/` | `main.tsx` (điểm vào), `App.tsx` (chọn cổng theo địa chỉ và phiên đăng nhập). |
| `core/` | Nền của mọi cổng: `routing.ts`, `auth-api.ts`, `types.ts` (phiên, vai trò), `page-scale.ts` (tỉ lệ trang), `page-errors.tsx`, CSS toàn cục (`styles.css`, `ui-controls.css`). |
| `shared/` | Dùng chung cho nhiều cổng: `display-format.ts`, `ui-icon.tsx`, `EduPathBrand.tsx`, `use-live-data.ts`, `use-live-filters.ts`, `ai-model.ts`, `chart-labels.ts`, `person-name.ts`, `majors.ts` và các kiểu API hai cổng cùng đọc (`notification-types.ts`, `advisor-types.ts`, `plan-types.ts`, `competency-assessment-types.ts`). |
| `public-pages/` | Trang công khai: giới thiệu, chính sách, FAQ, 404; `public-information.ts` (phiên bản chính sách, ngày hiệu lực của sự đồng ý), `information-policies.ts` (nội dung chính sách), `frequently-asked-questions.ts` (FAQ), `public-links.ts` (liên kết, email hỗ trợ). |
| `admin/` | Cổng quản trị: `AdminPortal`, `AdminWorkspace`, `admin-navigation.ts`. `common/` là phần dùng chung của cổng (`admin-ui.tsx`, `CheckedForm.tsx`, `table-sort.tsx`, `admin-errors.ts`…). Mỗi nhóm chức năng một thư mục: `accounts/`, `student-profiles/`, `advisors/`, `announcements/`, `careers/`, `competencies/`, `curricula/`, `plans/`, `graduation/`, `reports/`. |
| `student/` | Cổng sinh viên: `StudentWorkspace`. `common/` là phần dùng chung của cổng (`student-icons.tsx`, `advisor-view.ts`, `acting-confirm.tsx`, `SpecialtyChoice.tsx`). Mỗi trang một thư mục: `overview/`, `transcript/`, `graduation/`, `competency/`, `career/`, `survey/`, `roadmap/`, `curriculum/` (CTĐT và KHĐT), `assistant/`, `notifications/`. |

### 4.3 Các lớp trong mã web

| Lớp | Tệp | Quy ước |
| --- | --- | --- |
| Trang / component | `*Management.tsx` (quản trị), `Student*.tsx` (sinh viên), `Competency*.tsx`, `Career*.tsx` | Chỉ hiển thị và gọi API. Không tự tính nghiệp vụ. Trang lớn gồm một tệp trang (danh sách, điều phối) và các tệp theo phần cùng thư mục: trang chi tiết, bảng, từng hộp thoại, module request của chức năng. Ví dụ `CurriculaManagement.tsx` + `CurriculumView.tsx`, `CurriculumCourseDialog.tsx`, `curriculum-admin.ts`. |
| Hàm dữ liệu thuần | `student-competency-data.ts` + `competency-*.ts`, `student-graduation-data.ts` + `student-graduation-*.ts`, `study-plan-data.ts` + `study-plan-*.ts`, `student-overview-data.ts`, `student-plan-results.ts`, `transcript-results.ts`, `competency-ai.ts`, `competency-weights.ts`, `form-checks.ts`, `curriculum-credits.ts` | Không đụng DOM; mọi câu chữ và phép đổi số cho người dùng nằm ở đây, có unit test. |
| Kiểu API | `*-types.ts` | Đi kèm hình dạng JSON của API tương ứng; trường mới để tùy chọn (`?`) khi kết quả cũ chưa có. |
| Hook | `use-live-data.ts` (tải và tải lại theo khóa), `use-live-filters.ts` (bộ lọc + phân trang), `use-modal-dialog.ts` (mở `<dialog>` dạng modal, đóng, trả focus về nút đã mở), `use-elapsed.ts` (đồng hồ chờ của việc AI), `use-frame-width.ts` (bề rộng khung biểu đồ), `admin/common/use-ai-suggestion.ts` (theo dõi một đề xuất AI) | Hook dùng cho cả hai cổng nằm ở `shared/`. |
| UI dùng chung | `admin-ui.tsx` (`Modal`, `ActionMenu`, `Status`, `Pagination`), `CheckedForm.tsx` (kiểm tra form, thông báo tiếng Việt), `AiJobParts.tsx` (dòng trạng thái worker, đồng hồ chờ), `student/common/DeleteConfirmDialog.tsx` (hộp thoại xóa của cổng sinh viên), `ui-icon.tsx`, `EduPathBrand.tsx` | Form quản trị dùng `CheckedForm` thay cho `<form>` (xem `admin-form-checks.md`). |
| CSS | một tệp cho mỗi chức năng (`competencies.css`, `student-competency.css`…) + `ui-controls.css` (nút, ô nhập, thông báo dùng chung) + `styles.css` (nền chung) | Tên lớp có tiền tố theo chức năng: `cm-` quản trị chung, `comp-` năng lực, `scomp-` năng lực sinh viên, `sg-` tốt nghiệp, `sw-`/`sr-` cổng sinh viên, `am-` khung quản trị, `lp-` trang giới thiệu, `cai-` hộp thoại AI. |

Test web chạy trong môi trường node: hàm thuần được test trực tiếp, component được render bằng `renderToStaticMarkup` với dữ liệu giả lập (`*.fixture.ts`). Hành vi trong trình duyệt thật (form, bảng) được kiểm tra thêm bằng Edge headless khi cần.

### 4.4 Hướng phụ thuộc và mã dùng chung

Hướng import giữa các thư mục: `core/`, `shared/` ← `public-pages/` ← `student/` ← `admin/` ← `App.tsx`.

- `student/` không bao giờ import `admin/`. Chiều ngược lại được phép: trang Hồ sơ sinh viên của quản trị hiện bảng điểm bằng chính component của cổng sinh viên.
- Ngoại lệ duy nhất của lớp nền: `core/routing.ts` đọc `admin/admin-navigation.ts` để biết địa chỉ nào thuộc cổng quản trị.
- Trong một cổng, thư mục chức năng dùng `common/` của cổng. Thứ gì hai thư mục chức năng cùng cần thì chuyển vào `common/`; hai cổng cùng cần thì chuyển vào `shared/`.
- Không có vòng import giữa các tệp (đo ngày 07/12/2026: 0 vòng ở cả web và API). Tệp tách ra từ một tệp lớn không import ngược lại tệp gốc; phần cả hai cùng cần nằm ở tệp thứ ba.

Trước khi viết mới, dùng lại:

| Cần | Dùng |
| --- | --- |
| Gửi JSON lên API | `shared/json-request.ts`: `jsonPost(body)`, `jsonWrite(method, body, headers)` |
| Lưu hoặc xóa một bản ghi quản trị có token phiên bản `x-version` | `admin/common/versioned-request.ts`: `saveRequest(current, body)` (PATCH khi sửa, POST khi tạo), `confirmedDelete(version)` |
| GET và POST rỗng không đọc bộ nhớ đệm HTTP (trang sinh viên theo dõi một việc AI) | `student/common/uncached-request.ts`: `getUncached(url, signal)`, `postUncached(url)` |
| Hộp thoại | Quản trị: `Modal` trong `admin/common/admin-ui.tsx`. Sinh viên: `useModalDialog` (`shared/use-modal-dialog.ts`); hộp thoại xóa: `DeleteConfirmDialog` (`student/common/`). |
| Bỏ dấu, tìm kiếm, khóa mã, nối danh sách tiếng Việt | `shared/text.ts`: `foldText`, `searchTerm`, `foldName`, `codeKey`, `joinVi`, `upperFirst`, `escapeRegExp` |
| Ngày giờ, điểm, số thập phân dấu phẩy, tên học kỳ | `shared/display-format.ts` |
| Thời gian chờ của một việc AI | `shared/use-elapsed.ts`, `formatElapsed` trong `shared/display-format.ts` |
| Theo dõi một việc AI ở trang quản trị: hỏi lại 3 giây một lần, trạng thái worker 15 giây một lần, câu báo lỗi | `admin/common/ai-jobs.ts`, `AiJobParts.tsx`, `use-ai-suggestion.ts` |
| Tải tệp về máy | `admin/common/download-file.ts`: `saveFile`, `fileNameFrom` |
| Phiên đăng nhập hết hạn | `core/auth-api.ts`: `announceSessionExpired()`, `SESSION_EXPIRED_EVENT` |
| Liên kết `#trang` trong thông báo và câu trả lời của Trợ lý AI | `student/common/portal-link.ts` |
| Lỗi API của cổng quản trị thành câu tiếng Việt | `admin/common/admin-errors.ts` |
| Kiểm tra tệp nhập (đuôi tệp, dung lượng) | `admin/common/import-file.ts` |

**Thứ tự CSS.** Bản build gộp CSS theo thứ tự import; hai luật cùng độ ưu tiên thì luật nạp sau thắng. `main.tsx` nạp `student/common/student-records.css` đầu tiên có chủ ý: production luôn áp nhóm luật `.sr-…` trước mọi CSS khác, và chỗ quản trị hiện bảng điểm của sinh viên dựa vào thứ tự đó. Khi thêm, bớt hoặc dời một dòng `import "….css"`, so thứ tự luật của bản build trước và sau.

## 5. Kiểm thử và kiểm tra

| Loại | Lệnh | Phạm vi |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | Cả hai app. |
| Unit | `npm test` | Vitest: `apps/api/src/**/*.test.ts`, `apps/web/src/**/*.test.ts(x)`. |
| Tích hợp | `npm run build -w @edupath/api && node scripts/verify-<tên>.mjs` | Router thật trên PostgreSQL cục bộ trong một schema tạm, tự xóa khi xong; schema `public` không đổi. `verify-competency-assessment.mjs --with-ollama` chạy thêm một việc AI thật. |
| Code thừa | `npx knip` (cấu hình đặt trong lệnh, không lưu trong repo) | Tệp, export, phụ thuộc không dùng. |

Các script `verify-*.mjs` import từ `apps/api/dist` nên phải build API trước. Script dùng `dotenv`, `pg`, `express` có sẵn trong workspace sau `npm install` ở thư mục gốc.

## 6. Triển khai

- `render.yaml`: một Web Service Node 22.
  - build: `npm ci --include=dev && npm run build`;
  - start: `npm start`;
  - health check: `/api/health`.
- Biến bí mật (`DATABASE_URL`, `ENTRA_*`, `AI_WORKER_KEY`, `OCR_WORKER_KEY`, `SESSION_SECRET`) đặt trên Render với `sync: false`, không bao giờ nằm trong repo.
- Mỗi commit đẩy lên `main` được Render deploy tự động.
- Worker AI và OCR chạy trên máy cục bộ và trỏ `AI_API_URL` / `OCR_API_URL` về production.

## 7. Thêm một chức năng mới

1. Đặt code vào module có sẵn nếu đúng nghiệp vụ. Nếu không, tạo thư mục mới trong `apps/api/src` theo khuôn `router.ts` / `repository.ts` / `model.ts`, rồi gắn router trong `app.ts` với tiền tố `/api/admin/...` hoặc `/api/student/...`.
2. Phần tính toán viết thành hàm thuần, kèm test và hằng phiên bản nếu kết quả được lưu.
3. Thay đổi bảng thì thêm migration số tiếp theo, một lần, đầy đủ, có RLS.
4. Việc AI mới:
   - thêm hàng đợi `ai/jobs.ts` trong module;
   - thêm loại việc vào `worker-protocol.ts` và router chung;
   - prompt/validate thuần, có test;
   - ghi trong tài liệu rằng worker phải khởi động lại.
5. Web: kiểu API trong `*-types.ts`, logic hiển thị trong hàm thuần có test, component chỉ ghép lại; form dùng `CheckedForm`.
6. Thêm hoặc cập nhật tài liệu trong `docs/` và bảng ở mục 3.2.

## 8. Dọn dẹp ngày 20/10/2026

- **Tìm bằng knip** (tệp, export, phụ thuộc) **và `tsc --noUnusedLocals`.** Không còn tệp nguồn nào thừa.
  - Xóa 9 khai báo không được dùng ở đâu cả. Ví dụ: `NOT_APPLICABLE_LABELS`, `numberSet`, các kiểu `SkillInput`/`GroupInput`/`ConfigurationInput`.
  - Bỏ từ khóa `export` của khoảng 175 hằng, hàm và kiểu chỉ dùng trong chính tệp của chúng.
  - Xóa một re-export không ai dùng trong `worker-router.ts`, import `Response` thừa trong `auth/router.ts`, và hàm `exportJson` của trang bảng điểm (không gắn với nút nào).
- **Xóa 513 dòng CSS** của 37 lớp không còn component nào dùng: khung dashboard cũ, thương hiệu cũ của trang quản trị và trang giới thiệu, `ep-text-action`… Các danh sách selector chỉ bớt đúng lớp thừa.
- **Xóa** `apps/web/public/favicon.svg`, `apps/web/public/vlu-logo.png` (không trang nào dùng) **và** cấu hình coverage của vitest (gói `@vitest/coverage-v8` chưa từng được cài, không lệnh nào chạy coverage).
- **Sửa `scripts/verify-career-ai-suggestions.mjs`.** Script thiếu migration 033–036 nên `/claim` báo lỗi bảng `ad_comp_ai_suggestions`. Lỗi này có từ khi thêm 034. Kết quả sau khi sửa: 16/16.
- **Giữ lại có chủ ý:**
  - các migration và cột, bảng không dùng ở mục 3.6;
  - chế độ AI `weights` (đề xuất cũ vẫn mở được);
  - tài liệu Sprint 2 (lịch sử).

## 9. Tổ chức lại mã nguồn ngày 06–07/12/2026

Mục tiêu: mã gọn hơn, chia module rõ hơn, dùng lại nhiều hơn. Hành vi không đổi: không đổi prompt, schema gửi cho mô hình, hằng phiên bản, SQL, mã lỗi hay phản hồi HTTP; giao diện giữ nguyên.

- **Web chia theo cổng rồi theo chức năng** (mục 4.2). `src/` từ một thư mục phẳng 245 tệp thành `core/`, `shared/`, `public-pages/`, `admin/`, `student/`; tên tệp giữ nguyên.
- **Gom mã lặp về một chỗ.** Chỉ gộp những đoạn giống hệt nhau hoặc chứng minh được là tương đương.
  - Web: hàm chữ và ngày giờ, hook hộp thoại, đồng hồ chờ, bề rộng khung biểu đồ, lệnh ghi JSON, theo dõi việc AI của quản trị, tải tệp, hộp thoại xóa của sinh viên. Bảng "Trước khi viết mới, dùng lại" ở mục 4.4.
  - API: transaction, cửa vào của router sinh viên, hàm chuỗi, mốc thời gian, `GET /status` của các router AI quản trị. Bảng ở mục 3.3.
- **Tách 15 tệp lớn thành tệp theo phần**, chỉ di chuyển mã nguyên văn; nơi dùng import thẳng từ tệp mới.
  - Web quản trị: `CurriculaManagement.tsx` (1.806 → 210 dòng), `PlansManagement.tsx` (1.289 → 204), `AnnouncementsManagement.tsx` (1.154 → 26), `GraduationManagement.tsx` (1.077 → 182), `AdminReports.tsx` (1.035 → 63).
  - Web sinh viên và trang công khai: `StudentCompetency.tsx` (1.155 → 342), `student-competency-data.ts` (1.102 → 153), `StudentAssistant.tsx` (1.077 → 468), `student-graduation-data.ts` (1.169 → 179), `study-plan-data.ts` (863 → 248), `public-information.ts` (909 → 33).
  - API: `assistant/knowledge.ts` (933 → 180), `competency-assessment/ai/prompt.ts` (812 → 172), `advisors/import.ts` (768 → 137), `overview/overview.ts` (843 → 510).
- **Cách kiểm tra từng bước:**
  - typecheck và toàn bộ test (web 955, API 2.162);
  - so từng dòng mã trước và sau khi tách: chỉ câu lệnh import được khác;
  - đếm vòng import giữa các tệp: 0 ở cả web và API;
  - so bộ luật CSS và thứ tự áp dụng của bản build;
  - mở 43 trang và 6 hộp thoại bằng Chrome headless với dữ liệu giả, so DOM, kiểu hiển thị và các lệnh gọi API với bản trước.
- **Giữ lại có chủ ý:**
  - các tệp CSS không tách (tách sẽ đổi thứ tự luật, xem mục 4.4);
  - `competency-assessment/calculate.ts` (1.043 dòng) và `types.ts` (775 dòng): bộ máy tính điểm và bộ kiểu dữ liệu của nó chưa tách;
  - `useAssistant` ở lại `StudentAssistant.tsx`: khung chat nhỏ nhận CSS của Trợ lý AI qua tệp này;
  - khung hộp thoại và mẫu bận/lỗi của các trang quản trị (khoảng 50 chỗ) gần giống nhau nhưng không chứng minh được là tương đương nên chưa gộp;
  - bản build chia tệp JS khởi động theo cách của bundler (hiện 3 tệp JS và 2 tệp CSS nạp song song); thứ tự luật CSS vẫn như trước.

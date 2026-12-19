import { createCareersRouter } from "./careers/router.js";
import { createCompetenciesRouter } from "./competencies/router.js";
import { createGraduationRouter } from "./graduation/router.js";
import { createStudentGraduationRouter } from "./graduation/student-router.js";
import { createGraduationAdviceRouter } from "./graduation/advice/router.js";
import { ensureGraduationAdviceAfterImport } from "./graduation/advice/jobs.js";
import { createStudentPlansRouter } from "./plans/student-router.js";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express, {
  type ErrorRequestHandler,
  type RequestHandler
} from "express";
import session from "express-session";
import type { Store } from "express-session";
import helmet from "helmet";
import type { DatabasePool } from "./db/pool.js";
import { createReferenceCache } from "./db/reference-cache.js";
import { referenceReads } from "./db/reference-pool.js";
import { createStudentRowCache } from "./db/student-row-cache.js";
import { readReferenceStamp } from "./db/table-stamp.js";
import { createStudentDataRouter } from "./student/router.js";
import { createRoadmapRouter } from "./roadmap/router.js";
import { createAssistantRouter } from "./assistant/router.js";
import { createCareerGuidanceRouter } from "./career-guidance/router.js";
import { createOverviewRouter, refreshWarningNotifications } from "./overview/router.js";
import { createStudentNotificationsRouter } from "./notifications/student-router.js";
import { createAnnouncementsRouter } from "./notifications/admin-router.js";
import { createStudyPlanRouter } from "./study-plan/router.js";
import { createAssessmentRunner, createCompetencyAssessmentRouter } from "./competency-assessment/router.js";
import { createCompetencyAiQueue } from "./competency-assessment/ai/queue.js";
import { PROMPT_VERSION } from "./competency-assessment/ai/prompt.js";
import { createCompetencyWorkerRouter } from "./competency-assessment/ai/worker-router.js";
import { createCurriculaRouter } from "./curricula/router.js";
import { createPlansRouter } from "./plans/router.js";
import { createStudentCurriculaRouter } from "./curricula/student-router.js";
import { createTranscriptWorkerRouter } from "./student/transcript-jobs.js";
import { postgresTextLayerJobs, startTextLayerReader, textLayerPython } from "./student/text-layer.js";
import { createNeuronBudget } from "./ai-worker/budget.js";
import type { AppConfig } from "./config.js";
import { createAuthRouter } from "./auth/router.js";
import type { MicrosoftAuthClient } from "./auth/types.js";
import type { UserRepository } from "./users/user-repository.js";
import type { AuthActivity } from "./auth/activity.js";
import { createStudentProfilesRouter, type StudentProfileRepository } from "./admin/student-profiles.js";
import { createAdminAccountsRouter, type AdminAccountRepository } from "./admin/accounts.js";
import { auditAdminMutations } from "./admin/audit/middleware.js";
import { recordAudit } from "./admin/audit/record.js";
import type { GmailService } from "./mail/gmail.js";
import { createAuditLogRouter } from "./admin/audit/router.js";
import { createReportsRouter } from "./admin/reports/router.js";
import { advisorActing, advisorReadOnly, studentUser } from "./advisors/access.js";
import { createAdvisorsRouter } from "./advisors/router.js";
import { createAdvisorPortalRouter } from "./advisors/portal-router.js";
import {
  requireAuthentication,
  requireAdminAccess
} from "./middleware/authorization.js";

interface CreateAppDependencies {
  databasePool?: DatabasePool;
  studentProfileRepository?: StudentProfileRepository;
  authActivity?: AuthActivity;
  config: AppConfig;
  microsoftAuthClient: MicrosoftAuthClient;
  userRepository: UserRepository;
  sessionStore?: Store;
  adminAccountRepository?: AdminAccountRepository;
  /** Gmail (2026-11-29, mail/gmail.ts): every email leaves from its one connected mailbox; without it, bell only. */
  gmail?: GmailService;
}

const webDistPath = fileURLToPath(new URL("../../web/dist/", import.meta.url));

export function createApp({
  databasePool,
  config,
  microsoftAuthClient,
  userRepository,
  sessionStore,
  adminAccountRepository,
  authActivity,
  studentProfileRepository,
  gmail
}: CreateAppDependencies) {
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  // Content-Security-Policy (LỖI-04 of the 2026-12-07 test run): scripts only from this site, no plugins, no framing by
  // other sites. Styles may be inline (React style props) and come from Google Fonts with its font files; the 3D robot's
  // GLTF loader reads its textures from blob: URLs (img-src, and connect-src for createImageBitmap's fetch). No
  // upgrade-insecure-requests: the local test server is plain http, and Render already sends HSTS.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'self'"],
          formAction: ["'self'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: ["'self'", "data:", "blob:"],
          connectSrc: ["'self'", "blob:"],
          workerSrc: ["'self'", "blob:"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-site" }
    })
  );
  // Graduation advice is AI work: queued only when AI_WORKER_KEY is configured. A committed
  // transcript import (native upload or OCR) queues it best-effort for the new transcript.
  const graduationAdviceEnabled = Boolean(config.aiWorkerKey);
  // The new transcript's "Cần chú ý" warnings also reach the bell at once (each one once, 2026-10-30).
  const afterTranscriptImport = databasePool
    ? async (userId: string) => {
      await refreshWarningNotifications(databasePool, userId);
      if (graduationAdviceEnabled) await ensureGraduationAdviceAfterImport(databasePool, userId);
    }
    : undefined;
  // A PDF with a text layer is read on this server with the OCR worker's own code (text-layer.ts, 2026-11-07); the PC
  // worker keeps the PDFs that need OCR. Only with the OCR queue (OCR_WORKER_KEY) and a Python (on Render, python3).
  // On Cloudflare (AI_PROVIDER=cloudflare, 2026-11-08) Gemma reads the scans here too and the PC worker is refused.
  const gemmaOcr = config.ai?.provider === "cloudflare" ? config.ai.cloudflare : null;
  const textLayer = startTextLayerReader(config.ocrWorkerKey ? textLayerPython() : null,
    config.ocrWorkerKey && databasePool ? postgresTextLayerJobs(databasePool, { afterTranscriptImport }) : null, {
      gemma: gemmaOcr,
      // Scans count against the same account's neurons as the AI jobs (ai-worker/budget.ts, migration 061).
      budget: gemmaOcr ? createNeuronBudget({ limit: config.ai?.dailyNeurons ?? null, account: gemmaOcr.accountId, db: databasePool }) : null,
    });
  app.use("/api/worker/transcripts", createTranscriptWorkerRouter(databasePool,config.ocrWorkerKey, {
    afterTranscriptImport, refuseWorker: () => gemmaOcr !== null && textLayer.status() === "ready" }));
  // The AI worker router authenticates before parsing its own body, so it must come before express.json.
  // On Cloudflare (AI_PROVIDER=cloudflare) only this process's own worker may claim AI jobs: a PC worker still running is
  // refused, so every job runs on the same models.
  // The reference rows (CTĐT, KHĐT, standards, skill configuration, careers) the student pages share between requests
  // (db/reference-cache.ts). Every admin write request empties the cache (below), as does a đề cương job of the AI worker;
  // a write from outside the app is seen through the tables' write stamp (db/table-stamp.ts, 2026-12-19), which also
  // tells the knowledge index of Trợ lý AI when to rebuild.
  const referenceCache = createReferenceCache(databasePool ? { stamp: () => readReferenceStamp(databasePool) } : {});
  app.use("/api/worker/competency-assessments", createCompetencyWorkerRouter(databasePool, config.aiWorkerKey, {
    localOnly: config.ai?.provider === "cloudflare", catalogStamp: readReferenceStamp, catalogWritten: () => referenceCache.invalidate() }));
  app.use("/api/admin/graduation", express.json({ limit: "2mb" }));
  app.use("/api/admin/competencies", express.json({ limit: "2mb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));

  const correlationId: RequestHandler = (request, response, next) => {
    const id = request.get("x-correlation-id") ?? randomUUID();
    response.setHeader("x-correlation-id", id);
    next();
  };
  app.use(correlationId);

  app.use(["/api/auth", "/api/admin"], (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  app.use(
    session({
      ...(sessionStore ? { store: sessionStore } : {}),
      name: "edupath.sid",
      secret: config.session.secret,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        secure: config.session.secure,
        sameSite: "lax",
        maxAge: config.session.maxAgeMs,
        path: "/"
      }
    })
  );

  app.use("/api", async (request, response, next) => {
    const user = request.session.user;
    if (authActivity && user && !await authActivity.current(user)) {
      await new Promise<void>((resolve, reject) => request.session.destroy((err) => err ? reject(err) : resolve()));
      response.clearCookie("edupath.sid", { path: "/", httpOnly: true, secure: config.session.secure, sameSite: "lax" });
      response.status(401).json({ error: "authentication_required" });
      return;
    }
    // The session's account was just found active in its tenant: a router may skip asking again (studentAccountChecked).
    if (authActivity && user) response.locals.checkedAccount = user;
    next();
  });

  // Admin-portal roles and staff mailboxes live in the admin portal only; their
  // session must not reach any student endpoint, even through a link or a
  // restored tab, except as the cố vấn học tập of the student named by the tab
  // (X-Advisor-Student, advisors/access.ts; AD-AST-05…08, 2026-11-03).
  app.use("/api/student", advisorActing(databasePool, config.staffEmailDomains));

  app.get("/api/health", (_request, response) => {
    // textLayer: whether this server reads transcripts with a text layer itself (off, checking, ready).
    // ai: where the AI jobs run (ollama = the PC worker, cloudflare = this server on Workers AI); no secret, no state.
    response.json({ status: "ok", service: "edupath-api", textLayer: textLayer.status(), ai: config.ai?.provider ?? "ollama" });
  });

  app.use(
    "/api/auth",
    createAuthRouter({
      config, microsoftAuthClient, userRepository, ...(authActivity ? { authActivity } : {}),
      ...(gmail ? { gmail, audit: (actor, entry) => recordAudit(databasePool, actor, entry) } : {})
    })
  );

  app.get(
    "/api/student/summary",
    requireAuthentication,
    (request, response) => {
      response.json({
        message: `Xin chào ${request.session.user?.name ?? "sinh viên"}`,
        role: request.session.user?.role
      });
    }
  );

  app.get("/api/admin/summary", requireAdminAccess, (request, response) => {
    response.json({
      message: `Xin chào quản trị viên ${request.session.user?.name ?? ""}`.trim(),
      role: request.session.user?.role
    });
  });

  app.get("/api/student/profile", requireAuthentication, async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    if (!studentProfileRepository) {
      response.status(503).json({ error: "database_required" });
      return;
    }
    const user = studentUser(request);
    response.json({ student: await studentProfileRepository.detail(user, user.userId) });
  });

  app.get("/api/admin/me", requireAdminAccess, (request, response) => {
    response.json({ authenticated: true, user: request.session.user });
  });

  // Every admin write request empties the reference cache (created above, before the worker router).
  app.use("/api/admin", referenceCache.invalidateOnWrite);
  // The student API reads the reference tables through the cache on every route (db/reference-pool.ts, 2026-12-19); it
  // never writes them. Tổng quan and Định hướng nghề nghiệp keep their own snapshot readers on the plain pool.
  // A student's stored transcript and newest competency result, the two big rows every page reads, are sent by the database
  // only when they changed (db/student-row-cache.ts).
  const studentRows = createStudentRowCache();
  const studentPool = databasePool ? referenceReads(databasePool, referenceCache, studentRows) : undefined;
  // Cố vấn học tập (role 'advisor') only reads the admin portal; it must run before the log and the admin routers.
  app.use("/api/admin", advisorReadOnly);
  // Nhật ký thao tác (AD-REPORT-11): every successful admin change is logged; it must run before the admin routers.
  app.use("/api/admin", auditAdminMutations(databasePool));
  app.use("/api/admin/audit-log", createAuditLogRouter(databasePool));
  // The report rows are computed from what the student pages already hold (admin/reports/cache.ts, 2026-12-19).
  app.use("/api/admin/reports", createReportsRouter(databasePool, { reference: referenceCache, rows: studentRows }));
  app.use("/api/admin/accounts", createAdminAccountsRouter(adminAccountRepository, config.webOrigin));
  app.use("/api/admin/curricula", createCurriculaRouter(databasePool, config.webOrigin));
  app.use("/api/admin/careers", createCareersRouter(databasePool, config.webOrigin, false, { aiSuggestions: Boolean(config.aiWorkerKey) }));
  app.use("/api/admin/competencies", createCompetenciesRouter(databasePool, config.webOrigin, { aiSuggestions: Boolean(config.aiWorkerKey) }));
  app.use("/api/student/careers", createCareersRouter(studentPool, config.webOrigin, true));
  app.use("/api/admin/graduation", createGraduationRouter(databasePool, config.webOrigin));
  app.use("/api/admin/plans", createPlansRouter(databasePool, config.webOrigin));
  app.use("/api/student/plans", createStudentPlansRouter(studentPool));
  // Before the read-only graduation router, which answers every non-GET with 405.
  app.use("/api/student/graduation/advice", createGraduationAdviceRouter(studentPool, config.webOrigin, { enabled: graduationAdviceEnabled }));
  app.use("/api/student/graduation", createStudentGraduationRouter(studentPool));
  app.use("/api/student/curricula", createStudentCurriculaRouter(studentPool));
  // "Lộ trình học tập": progress against the graduation standard and the manual plan, then the AI 3-month roadmap.
  app.use("/api/student/study-plan", createStudyPlanRouter(studentPool, config.webOrigin));
  // The 3-month study roadmap is AI work too: it is created only when AI_WORKER_KEY is configured.
  app.use("/api/student/roadmap", createRoadmapRouter(studentPool, config.webOrigin, { enabled: Boolean(config.aiWorkerKey) }));
  // "Trợ lý AI" (STU-CHAT-01..05): answers come from the local AI worker too, so questions are queued only with AI_WORKER_KEY.
  app.use("/api/student/assistant", createAssistantRouter(studentPool, config.webOrigin, { enabled: Boolean(config.aiWorkerKey) }));
  // "Định hướng nghề nghiệp": every catalog career against the student's competencies and survey (read only, no AI).
  app.use("/api/student/career-guidance", createCareerGuidanceRouter(databasePool, { reference: referenceCache, rows: studentRows }));
  // Tổng quan (STU-PROG-01…03): the student dashboard in one read-only snapshot, warnings included.
  app.use("/api/student/overview", createOverviewRouter(databasePool, { reference: referenceCache, rows: studentRows }));
  // The bell of the student portal (STU-PROG-04…09) and the faculty's announcements to it (AD-NOTI-01/02).
  app.use("/api/student/notifications", createStudentNotificationsRouter(studentPool, config.webOrigin));
  app.use("/api/admin/announcements", createAnnouncementsRouter(databasePool, config.webOrigin, {
    staffEmailDomains: config.staffEmailDomains,
    ...(gmail ? { gmail } : {})
  }));
  // AI comments are queued only when AI_WORKER_KEY is configured; otherwise ai_status is 'disabled'.
  const competencyAiQueue = createCompetencyAiQueue({ enabled: Boolean(config.aiWorkerKey) });
  const assessmentOptions = { promptVersion: PROMPT_VERSION };
  app.use("/api/student/competency-assessments", createCompetencyAssessmentRouter(studentPool, config.webOrigin, competencyAiQueue, assessmentOptions));
  // A new target career re-assesses a student who already has a result (2026-11-14, student/router.ts PATCH /profile).
  app.use("/api/student", createStudentDataRouter(studentPool, config.webOrigin, Boolean(config.ocrWorkerKey), {
    afterTranscriptImport, textLayer, reassess: studentPool ? createAssessmentRunner(studentPool, competencyAiQueue, assessmentOptions) : undefined }));
  app.use("/api/admin/students", createStudentProfilesRouter(studentProfileRepository, adminAccountRepository));
  // Quản lý cố vấn học tập (AD-ADV-01…05) and an advisor's Lớp phụ trách (AD-AST-01…05, 09), 2026-11-03.
  app.use("/api/admin/advisors", createAdvisorsRouter(databasePool, config.webOrigin, config.staffEmailDomains));
  app.use("/api/admin/advisor-portal", createAdvisorPortalRouter(databasePool, config.webOrigin));

  if (config.nodeEnv === "production") {
    app.use(
      express.static(webDistPath, {
        index: false,
        maxAge: "1h"
      })
    );

    // Every other address gets the web app, which shows Không tìm thấy trang for one it does not know
    // (apps/web/src/core/routing.ts): an address not listed here answers 404, so link previews and crawlers do not take
    // it for a page. Under /quantri the app decides (its pages are in apps/web/src/admin/admin-navigation.ts).
    const webAppPath = /^\/(?:login|dashboard|auth\/callback|chinh-sach-va-dieu-khoan|chinh-sach-bao-mat|dieu-khoan-su-dung|cau-hoi-thuong-gap|quantri(?:\/.*)?)?\/*$/;
    app.get(/^(?!\/api(?:\/|$)).*/, (request, response, next) => {
      response.setHeader("Cache-Control", "no-cache");
      if (!webAppPath.test(request.path)) response.status(404);
      response.sendFile("index.html", { root: webDistPath }, (error) => {
        if (error) next(error);
      });
    });
  }

  app.use((_request, response) => {
    response.status(404).json({ error: "not_found" });
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
    // A body that is not JSON, or larger than the route's limit, is the client's mistake (LỖI-02, LỖI-03 of the
    // 2026-12-07 test run): 400 and 413 as body-parser classifies them, never 500.
    const bodyError = (error as { type?: unknown } | null)?.type;
    if (bodyError === "entity.parse.failed" || bodyError === "entity.too.large") {
      if (!response.headersSent) {
        if (bodyError === "entity.parse.failed") response.status(400).json({ error: "invalid_json" });
        else response.status(413).json({ error: "payload_too_large" });
      }
      return;
    }
    const message = error instanceof Error ? error.message : "Unknown server error";
    console.error(`[SERVER] ${message}`);
    if (!response.headersSent) {
      response.status(500).json({ error: "internal_server_error" });
    }
  };
  app.use(errorHandler);

  return app;
}

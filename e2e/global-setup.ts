// Before the first test: build the test schema, start the fake model, the API and the AI worker, and give three test
// students a transcript and a competency assessment (through the API, as the web app does), so the pages that need
// results have them. Returns the teardown that stops everything it started.
import { chromium } from "@playwright/test";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildTestDatabase } from "./support/database.js";
import { BASE_URL, FIXTURES_DIR, LOG_DIR, MODEL_PORT, RUN_FILE, type AccountState, type RunState } from "./support/environment.js";
import { startFakeModel } from "./support/fake-model.js";
import { randomSecret, startServers } from "./support/servers.js";
import { buildTranscript } from "./support/transcripts.js";

const POLICY_VERSION = "2026-11-29";
const SETUP_LOG = join(LOG_DIR, "setup.log");
const note = (line: string) => appendFileSync(SETUP_LOG, `${new Date().toISOString()} ${line}\n`);

async function call(account: AccountState, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { cookie: account.cookie, origin: BASE_URL, ...(body !== undefined && !(body instanceof Uint8Array) ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 200) }; }
  return { status: response.status, json };
}

async function until<T>(what: string, check: () => Promise<T | null | undefined | false>, timeoutMs = 90_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

export default async function globalSetup() {
  writeFileSync(SETUP_LOG, "");
  const sessionSecret = randomSecret();
  const workerKey = randomSecret();
  const started = Date.now();
  const database = await buildTestDatabase(sessionSecret, BASE_URL);
  note(`schema ready: ${database.migrations} migrations, catalog ${JSON.stringify(database.counts)}`);
  const model = await startFakeModel(MODEL_PORT);
  const servers = await startServers({ sessionSecret, workerKey, modelUrl: model.url });
  note(`servers up after ${Math.round((Date.now() - started) / 1000)} s`);

  const browser = await chromium.launch();
  try {
    // sv_moi gets a PDF only: the profile tests import it through the page (STU-PROF-01).
    const moi = database.accounts.sv_moi!;
    const fresh = await buildTranscript(browser, { cohort: "K29", admissionYear: 2023, specialty: "CNPM", label: "sv_moi",
      studentCode: moi.studentCode!, className: moi.className!, fullName: moi.name.split(" - ")[1]! });
    writeFileSync(join(FIXTURES_DIR, "bang-diem-sv_moi.pdf"), fresh.pdf);
    const seeded = [["sv_k29", 2023], ["sv_k30", 2024], ["sv_k31", 2025], ["sv_khoa", 2023]] as const;
    for (const [key, year] of seeded) {
      const account = database.accounts[key]!;
      const transcript = await buildTranscript(browser, { cohort: account.cohort!, admissionYear: year, specialty: account.specialty ?? null,
        label: key, studentCode: account.studentCode!, className: account.className!, fullName: account.name.split(" - ")[1]! });
      writeFileSync(join(FIXTURES_DIR, `bang-diem-${key}.pdf`), transcript.pdf);
      const upload = await call(account, "POST", "/api/student/transcript", new Uint8Array(transcript.pdf), {
        "content-type": "application/pdf", "x-confirm-own-transcript": "true", "x-consent-policy-version": POLICY_VERSION, "x-file-name": `bang-diem-${key}.pdf` });
      note(`${key}: transcript ${transcript.rows} rows, ${transcript.terms} terms → HTTP ${upload.status}${upload.status >= 300 ? ` ${JSON.stringify(upload.json)}` : ""}`);
      if (upload.status >= 300) throw new Error(`Transcript upload failed for ${key}: ${upload.status}`);
      if (key === "sv_khoa") continue;
      const assessment = await call(account, "POST", "/api/student/competency-assessments", {}, { "x-consent-policy-version": POLICY_VERSION });
      note(`${key}: assessment → HTTP ${assessment.status}${assessment.status >= 300 ? ` ${JSON.stringify(assessment.json)}` : ""}`);
      if (assessment.status >= 300) throw new Error(`Assessment failed for ${key}: ${assessment.status}`);
    }
    for (const [key] of seeded.filter(([key]) => key !== "sv_khoa")) {
      const account = database.accounts[key]!;
      const status = await until(`AI comments of ${key}`, async () => {
        const result = await call(account, "GET", "/api/student/competency-assessments/latest/status");
        const value = JSON.stringify(result.json);
        return /"(completed|failed|ready)"/.test(value) && !/"(queued|processing|running)"/.test(value) ? result.json : null;
      }, 120_000).catch((error) => ({ error: String(error.message) }));
      note(`${key}: AI status ${JSON.stringify(status).slice(0, 300)}`);
    }
  } finally {
    await browser.close();
  }

  const state: RunState = { baseUrl: BASE_URL, modelUrl: model.url, startedAt: new Date(started).toISOString(), accounts: database.accounts };
  writeFileSync(RUN_FILE, JSON.stringify(state, null, 1));
  note(`setup done in ${Math.round((Date.now() - started) / 1000)} s`);

  return async () => {
    note(`fake model calls: ${JSON.stringify(model.calls())}`);
    await servers.stop();
    await model.close();
  };
}

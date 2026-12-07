// The processes of the run: the real API (apps/api/dist/server.js, serving the built web app like on Render) and the real
// AI worker (apps/api/dist/ai-worker/cli.js) pointed at the fake model. Neither inherits this shell's environment beyond
// what a Node process needs, and the API is told to read an empty .env, so no real key, mailbox or database is reachable.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { API_PORT, BASE_URL, CLIENT_ID, LOG_DIR, ROOT, STATE_DIR, TENANT_ID, schemaDatabaseUrl } from "./environment.js";

export const randomSecret = () => randomBytes(36).toString("base64url");

/** Only what Node needs to run on this machine (no keys, no DATABASE_URL of the shell). */
function baseEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["PATH", "Path", "SYSTEMROOT", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "COMSPEC", "PATHEXT", "WINDIR"]) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return env;
}

function startProcess(name: string, script: string, env: NodeJS.ProcessEnv): ChildProcess {
  const log = createWriteStream(join(LOG_DIR, `${name}.log`), { flags: "w" });
  const child = spawn(process.execPath, [join(ROOT, script)], { cwd: STATE_DIR, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  return child;
}

async function waitFor(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error(`${url} did not answer within ${timeoutMs / 1000} s (see the logs folder)`);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

export interface RunningServers {
  api: ChildProcess;
  worker: ChildProcess;
  stop(): Promise<void>;
}

export async function startServers(options: { sessionSecret: string; workerKey: string; modelUrl: string }): Promise<RunningServers> {
  for (const script of ["apps/api/dist/server.js", "apps/api/dist/ai-worker/cli.js", "apps/web/dist/index.html"]) {
    if (!existsSync(join(ROOT, script))) throw new Error(`${script} is missing: run npm run build first`);
  }
  const emptyEnv = join(STATE_DIR, "empty.env");
  writeFileSync(emptyEnv, "# The end-to-end API reads no .env: every value comes from e2e/support/servers.ts\n");
  const api = startProcess("api", "apps/api/dist/server.js", {
    ...baseEnvironment(),
    DOTENV_CONFIG_PATH: emptyEnv,
    NODE_ENV: "production",
    // As on Render (render.yaml): behind a proxy that says the request came over HTTPS. The browser of the tests sends no
    // such header, so its session cookie is never re-set over plain HTTP; the security spec sends it to read the flags.
    TRUST_PROXY: "true",
    PORT: String(API_PORT),
    WEB_ORIGIN: BASE_URL,
    SESSION_SECRET: options.sessionSecret,
    DATABASE_URL: schemaDatabaseUrl(),
    DATABASE_AUTO_MIGRATE: "false",
    DATABASE_POOL_MAX: "8",
    ENTRA_CLIENT_ID: CLIENT_ID,
    ENTRA_CLIENT_SECRET: "e2e-not-a-real-secret",
    ENTRA_TENANT_ID: TENANT_ID,
    STAFF_EMAIL_DOMAINS: "vlu.edu.vn",
    AI_PROVIDER: "ollama",
    AI_WORKER_KEY: options.workerKey,
    OCR_WORKER_KEY: "",
    CLOUDFLARE_ACCOUNT_ID: "",
    CLOUDFLARE_API_TOKEN: "",
    GOOGLE_MAIL_CLIENT_ID: "",
    GOOGLE_MAIL_CLIENT_SECRET: "",
  });
  await waitFor(`${BASE_URL}/api/health`, 60_000);
  const worker = startProcess("ai-worker", "apps/api/dist/ai-worker/cli.js", {
    ...baseEnvironment(),
    AI_API_URL: BASE_URL,
    AI_WORKER_KEY: options.workerKey,
    OLLAMA_URL: options.modelUrl,
    OLLAMA_MODEL: "gemma4:e4b",
    AI_TIMEOUT_MS: "120000",
  });
  const stop = async () => {
    for (const child of [worker, api]) {
      if (child.exitCode === null) child.kill();
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  };
  return { api, worker, stop };
}

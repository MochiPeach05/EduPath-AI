// Where the end-to-end run lives: ports, folders and the LOCAL database it is allowed to use.
// The run never touches production: it refuses any DATABASE_URL whose host is not this machine, builds its own schema
// (e2e_test, or E2E_SCHEMA so that several runs can work side by side) there, and gives the servers it starts a fresh
// random secret for each run.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const SCHEMA = process.env.E2E_SCHEMA ?? "e2e_test";
if (!/^e2e_[a-z0-9_]{1,40}$/.test(SCHEMA)) throw new Error("E2E_SCHEMA must start with e2e_ (lower-case letters, digits, _)");
/** Marker written on the schema: only a schema carrying it is ever dropped and rebuilt. */
export const SCHEMA_MARKER = "EduPath E2E: synthetic data only, rebuilt by every run";
export const API_PORT = Number(process.env.E2E_PORT ?? 4317);
export const MODEL_PORT = Number(process.env.E2E_MODEL_PORT ?? 4318);
export const BASE_URL = `http://127.0.0.1:${API_PORT}`;
/** Results, screenshots, logs and the run's session files (git-ignored: output/). */
export const OUT_DIR = resolve(ROOT, process.env.E2E_OUT ?? "output/e2e");
export const STATE_DIR = join(OUT_DIR, "state");
export const LOG_DIR = join(OUT_DIR, "logs");
export const SHOTS_DIR = join(OUT_DIR, "screenshots");
export const FIXTURES_DIR = join(OUT_DIR, "fixtures");
for (const dir of [STATE_DIR, LOG_DIR, SHOTS_DIR, FIXTURES_DIR]) mkdirSync(dir, { recursive: true });

export const TENANT_ID = "00000000-0000-4000-8000-0000000e2e00";
export const CLIENT_ID = "00000000-0000-4000-8000-0000000e2e01";

const require = createRequire(join(ROOT, "apps/api/package.json"));
export const pg = require("pg") as typeof import("pg");
const dotenv = require("dotenv") as typeof import("dotenv");

/** DATABASE_URL of apps/api/.env, read without loading the rest of the file; refused unless it is this machine. */
export function localDatabaseUrl(): string {
  const file = join(ROOT, "apps/api/.env");
  if (!existsSync(file)) throw new Error("apps/api/.env with a local DATABASE_URL is required for the end-to-end run");
  const url = dotenv.parse(readFileSync(file, "utf8")).DATABASE_URL ?? "";
  let host = "";
  try { host = new URL(url).hostname; } catch { /* reported below */ }
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("The end-to-end run only uses a PostgreSQL on this machine");
  return url;
}

/** The same database with every connection pinned to the test schema. */
export function schemaDatabaseUrl(): string {
  const url = new URL(localDatabaseUrl());
  url.searchParams.set("options", `-c search_path=${SCHEMA}`);
  return url.toString();
}

export interface RunState {
  baseUrl: string;
  modelUrl: string;
  startedAt: string;
  accounts: Record<string, AccountState>;
}
export interface AccountState {
  key: string;
  userId: string;
  role: string;
  name: string;
  email: string;
  studentCode?: string;
  cohort?: string;
  className?: string;
  specialty?: string | null;
  storageState: string;
  cookie: string;
}

export const RUN_FILE = join(STATE_DIR, "run.json");
export const readRunState = (): RunState => JSON.parse(readFileSync(RUN_FILE, "utf8")) as RunState;

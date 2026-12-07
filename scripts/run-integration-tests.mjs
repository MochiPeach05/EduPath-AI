// Runs every integration check (scripts/verify-*.mjs) one after another and sums them up:
//   npm run build -w @edupath/api && node scripts/run-integration-tests.mjs [--out <file.json>]
// Each check builds a disposable schema in the LOCAL PostgreSQL of apps/api/.env, mounts the real compiled routers and
// drops the schema at the end; the script refuses any other database. Prints one line per script and, with --out,
// writes every script's described checks, duration and exit code as JSON (for the test report).
import { spawn } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const outIndex = process.argv.indexOf("--out");
const out = outIndex > 0 ? process.argv[outIndex + 1] : null;
const scripts = readdirSync(new URL(".", import.meta.url)).filter((name) => /^verify-.+\.mjs$/.test(name)).sort();

/** The last JSON object the script printed ({ passed, checks }), or null. */
function summaryOf(stdout) {
  const start = stdout.lastIndexOf('{\n  "passed"');
  if (start < 0) return null;
  try {
    let depth = 0;
    for (let index = start; index < stdout.length; index += 1) {
      if (stdout[index] === "{") depth += 1;
      if (stdout[index] === "}" && --depth === 0) return JSON.parse(stdout.slice(start, index + 1));
    }
  } catch { /* not JSON */ }
  return null;
}

const results = [];
for (const name of scripts) {
  const started = Date.now();
  const { code, stdout, stderr } = await new Promise((done) => {
    const child = spawn(process.execPath, [`scripts/${name}`], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (exitCode) => done({ code: exitCode, stdout, stderr }));
  });
  // Two report formats: a final JSON { passed, checks } or one "PASS …" / "FAIL …" line per check ("SKIP n checks …"
  // when a check needs files that are not on this machine).
  const summary = summaryOf(stdout);
  const lines = stdout.split(/\r?\n/);
  const lineChecks = lines.filter((line) => line.startsWith("PASS ")).map((line) => line.slice(5).trim());
  const failures = lines.filter((line) => line.startsWith("FAIL ")).map((line) => line.slice(5).trim());
  const skipped = lines.filter((line) => line.startsWith("SKIP ")).reduce((sum, line) => sum + Number(/^SKIP (\d+)/.exec(line)?.[1] ?? 1), 0);
  const checks = Array.isArray(summary?.checks) ? summary.checks.map((check) => typeof check === "string" ? check : JSON.stringify(check)) : lineChecks;
  const passed = code === 0 && !failures.length && (summary ? summary.passed === true : lineChecks.length > 0);
  const result = {
    script: name, passed, exitCode: code, ms: Date.now() - started, checks, failures, skipped,
    error: passed ? null : (failures.join(" | ") || stderr.trim().split("\n").filter(Boolean).slice(-3).join(" | ") || "no summary printed").slice(0, 400),
  };
  results.push(result);
  console.log(`${passed ? "PASS" : "FAIL"}  ${name.padEnd(40)} ${String(checks.length).padStart(3)} checks${skipped ? ` (${skipped} skipped)` : ""}  ${(result.ms / 1000).toFixed(1)} s${passed ? "" : `  ${result.error}`}`);
}
const total = results.reduce((sum, result) => sum + result.checks.length, 0);
const skippedTotal = results.reduce((sum, result) => sum + result.skipped, 0);
const failed = results.filter((result) => !result.passed);
console.log(`\n${results.length - failed.length}/${results.length} scripts passed, ${total} checks passed${skippedTotal ? `, ${skippedTotal} skipped` : ""}`);
if (out) writeFileSync(out, JSON.stringify({ finishedAt: new Date().toISOString(), results }, null, 2));
process.exitCode = failed.length ? 1 : 0;

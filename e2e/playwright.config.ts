// EduPath AI end-to-end tests. From the repository root, after npm run build:
//   npm run test:e2e -- --project=chromium  functional (every function code of the function list), security, accessibility
//                                           and UI tests on Chromium
//   npm run test:e2e -- --project=compat-*  the compatibility pass on Firefox, WebKit, Chrome and Edge
//   npm run test:e2e -- --project=perf      the performance pass, alone on an otherwise idle machine
// With no --project, every project below runs, the compatibility and performance passes included.
// The run builds its own schema in the LOCAL PostgreSQL (e2e/support/database.ts), starts the API, the AI worker and a
// fake model (e2e/global-setup.ts), and writes reports, screenshots and logs to output/e2e (E2E_OUT to change it).
import { defineConfig, devices } from "@playwright/test";
import { join } from "node:path";
import { BASE_URL, OUT_DIR } from "./support/environment.js";

const desktop = { viewport: { width: 1366, height: 768 }, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" };

export default defineConfig({
  testDir: "./specs",
  outputDir: join(OUT_DIR, "test-results"),
  globalSetup: "./global-setup.ts",
  // The tests share one database and run one after another, in file order (the numbers in the file names).
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["json", { outputFile: join(OUT_DIR, "results.json") }],
    ["html", { outputFolder: join(OUT_DIR, "report"), open: "never" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "chromium",
      testIgnore: /compat|perf/,
      use: { ...devices["Desktop Chrome"], ...desktop },
    },
    { name: "compat-chrome", testMatch: /compat\.spec/, use: { ...devices["Desktop Chrome"], channel: "chrome", ...desktop } },
    { name: "compat-edge", testMatch: /compat\.spec/, use: { ...devices["Desktop Edge"], channel: "msedge", ...desktop } },
    { name: "compat-firefox", testMatch: /compat\.spec/, use: { ...devices["Desktop Firefox"], ...desktop } },
    { name: "compat-webkit", testMatch: /compat\.spec/, use: { ...devices["Desktop Safari"], ...desktop } },
    { name: "perf", testMatch: /perf\.spec/, use: { ...devices["Desktop Chrome"], ...desktop } },
  ],
});

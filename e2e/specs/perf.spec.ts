// Kiểm thử hiệu năng (phi chức năng) trên máy chủ thử nghiệm cục bộ: thời gian phản hồi của các API chính (p50, p95), tải
// đồng thời nhiều yêu cầu, thời gian tải trang (TTFB, DOMContentLoaded, LCP, lúc tiêu đề trang hiện ra, thời gian luồng chính
// bị chặn) và ảnh hưởng của robot 3D Trợ lý AI. Số đo ghi vào <E2E_OUT>/hieu-nang/perf-results.json cho báo cáo.
// Chạy riêng, khi máy không chạy việc khác: npm run test:e2e -- --project=perf
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "@playwright/test";
import { BASE_URL, OUT_DIR } from "../support/environment.js";
import { account, expect, signedInAs, test, type AccountKey } from "../support/fixtures.js";
import { ADMIN_PAGES, PUBLIC_PAGES, STUDENT_PAGES, type SitePage } from "../support/pages.js";

test.describe.configure({ mode: "serial" });

/** Acceptance thresholds of the report (local server, synthetic data). */
const LIMITS ={ apiP95Ms: 1000, burstP95Ms: 3000, lcpMs: 2500, headingMs: 3000 };
const RESULTS_DIR = join(OUT_DIR, "hieu-nang");
const results: Record<string, unknown> = { limits: LIMITS, measuredAt: new Date().toISOString() };
const save = () => {
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(join(RESULTS_DIR, "perf-results.json"), JSON.stringify(results, null, 2));
};

const API_CASES: { name: string; account: AccountKey; path: string }[] = [
  { name: "Tổng quan sinh viên", account: "sv_k29", path: "/api/student/overview" },
  { name: "Hồ sơ sinh viên", account: "sv_k29", path: "/api/student/profile" },
  { name: "Đánh giá năng lực mới nhất", account: "sv_k29", path: "/api/student/competency-assessments/latest" },
  { name: "Định hướng nghề nghiệp", account: "sv_k29", path: "/api/student/career-guidance" },
  { name: "Xét tốt nghiệp", account: "sv_k29", path: "/api/student/graduation" },
  { name: "Theo dõi tiến độ và kế hoạch học kỳ", account: "sv_k29", path: "/api/student/study-plan" },
  { name: "Lộ trình AI đề xuất", account: "sv_k29", path: "/api/student/roadmap" },
  { name: "Thông báo", account: "sv_k29", path: "/api/student/notifications?filter=all&limit=20" },
  { name: "Thống kê (quản trị)", account: "admin", path: "/api/admin/reports/dashboard" },
  { name: "Danh sách tài khoản", account: "admin", path: "/api/admin/accounts" },
  { name: "Danh mục vị trí nghề nghiệp", account: "admin", path: "/api/admin/careers" },
  { name: "Nhật ký thao tác", account: "admin", path: "/api/admin/audit-log" },
];
const RUNS = 20;

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!;
};
const round = (value: number) => Math.round(value * 10) / 10;

/** One timed GET with the account's session, straight from Node (no browser in between). */
async function timedGet(key: AccountKey, path: string): Promise<{ ms: number; status: number; bytes: number }> {
  const started = performance.now();
  const response = await fetch(`${BASE_URL}${path}`, { headers: { cookie: account(key).cookie } });
  const body = await response.arrayBuffer();
  return { ms: performance.now() - started, status: response.status, bytes: body.byteLength };
}

test("Hiệu năng · Thời gian phản hồi của API chính (20 lần mỗi API)", async () => {
  test.setTimeout(180_000);
  const rows = [];
  for (const item of API_CASES) {
    for (let warm = 0; warm < 2; warm += 1) await timedGet(item.account, item.path);
    const times: number[] = [];
    let bytes = 0;
    for (let run = 0; run < RUNS; run += 1) {
      const result = await timedGet(item.account, item.path);
      expect(result.status, `${item.path}`).toBe(200);
      times.push(result.ms);
      bytes = result.bytes;
    }
    const row = { name: item.name, path: item.path, runs: RUNS, p50: round(percentile(times, 50)), p95: round(percentile(times, 95)), max: round(Math.max(...times)), kb: round(bytes / 1024) };
    rows.push(row);
    expect.soft(row.p95, `${item.name}: p95 ${row.p95} ms`).toBeLessThanOrEqual(LIMITS.apiP95Ms);
  }
  results.api = rows;
  save();
  test.info().annotations.push({ type: "perf-api", description: JSON.stringify(rows) });
});

test("Hiệu năng · Tải đồng thời: 50 yêu cầu cùng lúc", async () => {
  test.setTimeout(120_000);
  const bursts = [];
  for (const burst of [
    { name: "50 yêu cầu Tổng quan của một sinh viên", requests: Array.from({ length: 50 }, () => ["sv_k29", "/api/student/overview"] as const) },
    { name: "50 yêu cầu trộn của 4 sinh viên và quản trị viên", requests: Array.from({ length: 50 }, (_, index) => [
      (["sv_k29", "sv_k30", "sv_k31", "sv_khoa", "admin"] as const)[index % 5]!,
      index % 5 === 4 ? "/api/admin/reports/dashboard" : ["/api/student/overview", "/api/student/career-guidance", "/api/student/study-plan", "/api/student/notifications?filter=all&limit=20"][index % 4]!,
    ] as const) },
  ]) {
    const started = performance.now();
    const answers = await Promise.all(burst.requests.map(([key, path]) => timedGet(key, path)));
    const wall = performance.now() - started;
    const times = answers.map((answer) => answer.ms);
    const failed = answers.filter((answer) => answer.status !== 200).length;
    const row = { name: burst.name, requests: answers.length, failed, wallMs: round(wall), p50: round(percentile(times, 50)), p95: round(percentile(times, 95)), max: round(Math.max(...times)),
      perSecond: round(answers.length / (wall / 1000)) };
    bursts.push(row);
    expect(failed, `${burst.name}: yêu cầu lỗi`).toBe(0);
    expect.soft(row.p95, `${burst.name}: p95 ${row.p95} ms`).toBeLessThanOrEqual(LIMITS.burstP95Ms);
  }
  results.burst = bursts;
  save();
  test.info().annotations.push({ type: "perf-burst", description: JSON.stringify(bursts) });
});

const LOAD_PAGES: SitePage[] = [
  PUBLIC_PAGES[0]!, PUBLIC_PAGES[1]!,
  ...STUDENT_PAGES.filter((page) => /#(overview|competency|skill-gap|career|roadmap|assistant|graduation)$/.test(page.url)),
  ...ADMIN_PAGES.filter((page) => /\/(tong-quan|tai-khoan|vi-tri-nghe-nghiep|chuong-trinh|cau-hinh-mon-hoc)$/.test(page.url)),
];

/** Window after the navigation in which main-thread blocking is summed (the corner robot loads once the page is idle). */
const BLOCKING_WINDOW_MS = 4000;

type LoadRun = { ttfb: number; dcl: number; load: number; lcp: number | null; heading: number; kb: number; blocking: number; longest: number };

/**
 * Opens `url` in a new context (nothing cached, as on a first visit) and measures it. `blocking` is the time the main thread
 * was blocked in the first BLOCKING_WINDOW_MS (sum of each long task's part above 50 ms, as Total Blocking Time counts it);
 * `longest` the longest task. `withoutRobot` aborts the 3D robot's files, to see what the robot itself costs.
 */
async function loadOnce(browser: Browser, site: SitePage, withoutRobot = false): Promise<LoadRun> {
  const context = await browser.newContext({ ...(site.account ? signedInAs(site.account) : {}), viewport: { width: 1366, height: 768 }, locale: "vi-VN" });
  if (withoutRobot) await context.route(/assistant-robot(\.glb|-scene-[^/]*\.js)/, (route) => route.abort());
  const page = await context.newPage();
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number | null; __long: { start: number; duration: number }[] };
    w.__lcp = null;
    w.__long = [];
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      w.__lcp = entries[entries.length - 1]!.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__long.push({ start: entry.startTime, duration: entry.duration });
    }).observe({ type: "longtask", buffered: true });
  });
  const started = Date.now();
  await page.goto(site.url);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  const heading = Date.now() - started;
  if (site.area === "Sinh viên") await expect(page.getByRole("button", { name: "Mở Trợ lý AI" }).or(page.getByRole("heading", { name: "Trợ lý AI", level: 1 })).first()).toBeVisible();
  await page.waitForLoadState("load");
  await page.waitForTimeout(Math.max(800, BLOCKING_WINDOW_MS + 200 - (Date.now() - started)));
  const timing = await page.evaluate((windowMs) => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const bytes = resources.reduce((sum, entry) => sum + (entry.transferSize || entry.encodedBodySize || 0), navigation.transferSize || 0);
    const w = window as unknown as { __lcp: number | null; __long: { start: number; duration: number }[] };
    const early = w.__long.filter((task) => task.start < windowMs);
    return { ttfb: navigation.responseStart, dcl: navigation.domContentLoadedEventEnd, load: navigation.loadEventEnd, lcp: w.__lcp, bytes,
      blocking: early.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0), longest: early.reduce((max, task) => Math.max(max, task.duration), 0) };
  }, BLOCKING_WINDOW_MS);
  await context.close();
  return { ttfb: timing.ttfb, dcl: timing.dcl, load: timing.load, lcp: timing.lcp, heading, kb: timing.bytes / 1024, blocking: timing.blocking, longest: timing.longest };
}

const medianOf = (runs: LoadRun[], pick: (run: LoadRun) => number | null) => {
  const values = runs.map(pick).filter((value): value is number => value !== null);
  return values.length ? round(percentile(values, 50)) : null;
};
const summary = (runs: LoadRun[]) => ({ ttfb: medianOf(runs, (run) => run.ttfb), dcl: medianOf(runs, (run) => run.dcl), load: medianOf(runs, (run) => run.load),
  lcp: medianOf(runs, (run) => run.lcp), heading: medianOf(runs, (run) => run.heading), kb: medianOf(runs, (run) => run.kb),
  blocking: medianOf(runs, (run) => run.blocking), longest: medianOf(runs, (run) => run.longest) });

test("Hiệu năng · Thời gian tải trang (3 lần mỗi trang, bộ nhớ đệm trống)", async ({ browser }) => {
  test.setTimeout(900_000);
  const rows = [];
  for (const site of LOAD_PAGES) {
    const runs: LoadRun[] = [];
    for (let run = 0; run < 3; run += 1) runs.push(await loadOnce(browser, site));
    const row = { name: site.name, area: site.area, url: site.url, ...summary(runs) };
    rows.push(row);
    if (row.lcp !== null) expect.soft(row.lcp, `${site.name}: LCP ${row.lcp} ms`).toBeLessThanOrEqual(LIMITS.lcpMs);
    expect.soft(row.heading!, `${site.name}: tiêu đề hiện sau ${row.heading} ms`).toBeLessThanOrEqual(LIMITS.headingMs);
  }
  results.pages = rows;
  save();
  test.info().annotations.push({ type: "perf-pages", description: JSON.stringify(rows) });
});

// The robot of Trợ lý AI (three.js and a 2.9 MB model) loads once a student page is idle. This case opens Tổng quan with
// and without the robot's files: the page must work without them (the round button stays), and the difference in main-thread
// blocking is what the robot costs. Headless Chromium draws WebGL in software, so a computer with a graphics card pays less.
test("Hiệu năng · Ảnh hưởng của robot 3D Trợ lý AI đến trang sinh viên", async ({ browser }) => {
  test.setTimeout(300_000);
  const site = STUDENT_PAGES.find((page) => page.url.endsWith("#overview"))!;
  const withRobot: LoadRun[] = [], withoutRobot: LoadRun[] = [];
  for (let run = 0; run < 3; run += 1) {
    withRobot.push(await loadOnce(browser, site));
    withoutRobot.push(await loadOnce(browser, site, true));
  }
  const robot = { page: site.name, withRobot: summary(withRobot), withoutRobot: summary(withoutRobot) };
  results.robot = robot;
  save();
  test.info().annotations.push({ type: "perf-robot", description: JSON.stringify(robot) });
});

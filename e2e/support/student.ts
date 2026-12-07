// Helpers of the student specs that wait for the server: the 60-second pause between two Đánh giá năng lực, the AI
// comment of the newest one, and the target vị trí nghề nghiệp a page needs. The requests carry the Origin the browser
// sends on writes (the student API refuses a write from another origin).
import type { APIRequestContext } from "@playwright/test";
import { BASE_URL } from "./environment.js";
import { expect, POLICY_VERSION } from "./fixtures.js";

export const WRITE_HEADERS = { origin: BASE_URL };
const ASSESSMENTS = "/api/student/competency-assessments";

export type LatestAssessment = {
  assessment: null | {
    id: string; createdAt: string;
    result: { overall: { score: number | null; levelLabel: string }; groups: { name: string; score: number | null }[];
      career: null | { nameVi: string; fitScore: number | null } };
  };
};

export async function latestAssessment(request: APIRequestContext): Promise<LatestAssessment> {
  return (await request.get(`${ASSESSMENTS}/latest`)).json();
}

/** The server refuses a new assessment within 60 s of the previous one: wait out that window. */
export async function waitOutCooldown(request: APIRequestContext) {
  const created = Date.parse((await latestAssessment(request)).assessment?.createdAt ?? "");
  if (!Number.isFinite(created)) return;
  const wait = created + 62_000 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

/** Waits until the AI comment of the newest assessment is written (queue → AI worker → mô hình giả lập). */
export async function aiSettled(request: APIRequestContext) {
  await expect.poll(async () => (await (await request.get(`${ASSESSMENTS}/latest/status`)).json()).aiStatus, { timeout: 60_000 })
    .toBe("completed");
}

/** A new Đánh giá năng lực, as "Đánh giá lại" sends it. */
export async function assess(request: APIRequestContext) {
  await waitOutCooldown(request);
  const created = await request.post(ASSESSMENTS, { data: {}, headers: { ...WRITE_HEADERS, "x-consent-policy-version": POLICY_VERSION } });
  expect(created.status()).toBe(201);
  await aiSettled(request);
}

/** A completed Lộ trình AI đề xuất for the student (made once if there is none), as "Tạo lộ trình" does. */
export async function ensureRoadmap(request: APIRequestContext) {
  const status = async () => (await (await request.get("/api/student/roadmap/status")).json()).status as string | null;
  if (await status() !== "completed") {
    const created = await request.post("/api/student/roadmap", { data: {}, headers: WRITE_HEADERS });
    expect([200, 201]).toContain(created.status());
  }
  await expect.poll(status, { timeout: 60_000 }).toBe("completed");
}

/**
 * Makes `name` the student's target vị trí nghề nghiệp and its newest assessment one computed for it, as "Chọn làm mục tiêu"
 * does (the server re-assesses a student who already has a result).
 */
export async function ensureTarget(request: APIRequestContext, name: string) {
  if ((await latestAssessment(request)).assessment?.result.career?.nameVi === name) return;
  const careers = ((await (await request.get("/api/student/careers")).json()).items ?? []) as { id: string; nameVi: string }[];
  const career = careers.find((item) => item.nameVi === name);
  if (!career) throw new Error(`Danh mục thử nghiệm không có vị trí nghề nghiệp ${name}`);
  await waitOutCooldown(request);
  const saved = await request.patch("/api/student/profile", { data: { careerPositionId: career.id }, headers: WRITE_HEADERS });
  expect(saved.ok()).toBeTruthy();
  if ((await saved.json()).reassessed !== true) await assess(request);
  else await aiSettled(request);
}

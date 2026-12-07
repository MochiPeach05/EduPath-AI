// Lộ trình học tập (STU-PLAN-01…09): Theo dõi tiến độ, Lộ trình AI đề xuất cho học kỳ tới và Kế hoạch học kỳ (thêm, chuyển,
// bỏ học phần; môn tiên quyết; tín chỉ từng học kỳ). Kế hoạch tự lưu (PUT /api/student/study-plan) sau mỗi thay đổi.
// Sinh viên K31 (đang học HK1 2026–2027) có Anh văn 5, 6, 7 nối nhau bằng môn tiên quyết.
import type { Page } from "@playwright/test";
import { expect, openStudent, shot, signedInAs, test } from "../support/fixtures.js";

type SavedPlan = { plan: null | { data: { roadmapId: string | null; aiAdded: unknown; terms: { code: string; courses: { code: string }[] }[] } } };
const AV6 = { name: "Anh văn 6 (AV6)", code: "71ENG610063" };
const AV7 = { name: "Anh văn 7 (AV7)", code: "71ENG710073" };

async function savedPlan(page: Page): Promise<SavedPlan> {
  return (await page.request.get("/api/student/study-plan")).json();
}
/** The term a course is saved in ("HK262" = HK2 2026–2027), null when it is not in the saved plan. */
async function savedTerm(page: Page, course: string) {
  const plan = await savedPlan(page);
  return plan.plan?.data.terms.find((term) => term.courses.some((item) => item.code === course))?.code ?? null;
}
async function openPlanner(page: Page) {
  await openStudent(page, "roadmap");
  await page.getByRole("tab", { name: "Kế hoạch học kỳ" }).click();
  await expect(page.getByRole("region", { name: "HK1 2026–2027" })).toBeVisible();
}
/** The credits a term of the planner adds up ("12 TC"). */
async function credits(page: Page, term: string) {
  const text = await page.getByRole("region", { name: term }).getByText(/^\d+ TC$/).first().textContent();
  return Number(text!.match(/\d+/)![0]);
}

test.describe("Theo dõi tiến độ và Kế hoạch học kỳ (sinh viên K31)", () => {
  test.describe.configure({ mode: "serial" });
  test.use(signedInAs("sv_k31"));

  test("STU-PLAN-01 · Xem lộ trình học tập tổng quát", async ({ page }) => {
    await openStudent(page, "roadmap");
    await expect(page.getByRole("heading", { name: "Lộ trình học tập", level: 1 })).toBeVisible();
    const tabs = page.getByRole("tablist", { name: "Lộ trình học tập" });
    await expect(tabs.getByRole("tab")).toHaveText(["Theo dõi tiến độ", "Lộ trình AI đề xuất", "Kế hoạch học kỳ"]);
    await expect(tabs.getByRole("tab", { name: "Theo dõi tiến độ" })).toHaveAttribute("aria-selected", "true");
    await shot(page, "STU-PLAN-01-lo-trinh-tong-quat");
    await tabs.getByRole("tab", { name: "Lộ trình AI đề xuất" }).click();
    await expect(page.getByRole("heading", { name: "Lộ trình học tập cho học kỳ tới", level: 2 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tạo lộ trình" })).toBeVisible();
  });

  test("STU-PLAN-02 · Xem chi tiết tiến độ học hiện tại", async ({ page }) => {
    await openStudent(page, "roadmap");
    const progress = page.getByRole("region", { name: "Theo dõi tiến độ của bạn" });
    await expect(progress).toContainText("HK1 2026–2027 · 5 học phần");
    await expect(progress).toContainText(/Đã hoàn thành\s*\d+ TC/);
    await expect(progress).toContainText(/Đang học\s*15 TC/);
    await expect(progress).toContainText(/Còn thiếu\s*\d+ TC/);
    await shot(page, "STU-PLAN-02-tien-do-hien-tai");
    await progress.getByRole("button", { name: "Theo kế hoạch" }).click();
    await expect(progress.getByRole("button", { name: "Theo kế hoạch" })).toHaveAttribute("aria-pressed", "true");
  });

  test("STU-PLAN-03 · Theo dõi tiến độ so với CTĐT", async ({ page }) => {
    await openStudent(page, "roadmap");
    const requirements = page.getByRole("region", { name: "Yêu cầu của chương trình" });
    await expect(requirements).toContainText(/Học phần bắt buộc\s*\d+\/\d+ môn · còn thiếu \d+ môn/);
    await expect(requirements).toContainText("Anh văn 1 (AV1)");
    await requirements.scrollIntoViewIfNeeded();
    await shot(page, "STU-PLAN-03-so-voi-ctdt");
  });

  test("STU-PLAN-06 · Điều chỉnh môn giữa các học kỳ", async ({ page }) => {
    await openPlanner(page);
    await page.getByRole("combobox", { name: `Chuyển ${AV6.name} sang học kỳ khác` }).selectOption({ label: "HK2 2026–2027" });
    await expect(page.getByRole("region", { name: "HK2 2026–2027" })).toContainText(AV6.name);
    await expect.poll(() => savedTerm(page, AV6.code)).toBe("HK262");
    await shot(page, "STU-PLAN-06-chuyen-hoc-ky");
  });

  test("STU-PLAN-07 · Kiểm tra điều kiện tiên quyết", async ({ page }) => {
    await openPlanner(page);
    const term = page.getByRole("region", { name: "HK2 2026–2027" });
    // Anh văn 5 (môn tiên quyết của Anh văn 6) chưa đạt: học cùng học kỳ thì không đăng ký được.
    await expect(term).toContainText("Chưa đạt môn tiên quyết: Anh văn 5 (AV5)");
    await expect(term.getByRole("img", { name: "Cần chú ý" }).first()).toBeVisible();
    await term.scrollIntoViewIfNeeded();
    await shot(page, "STU-PLAN-07-mon-tien-quyet");
  });

  test("STU-PLAN-08 · Kiểm tra giới hạn tín chỉ", async ({ page }) => {
    await openPlanner(page);
    const second = await credits(page, "HK2 2026–2027");
    const third = await credits(page, "HK3 2026–2027");
    await page.getByRole("combobox", { name: `Chuyển ${AV6.name} sang học kỳ khác` }).selectOption({ label: "HK3 2026–2027" });
    // Mỗi học kỳ ghi số tín chỉ đăng ký (quyết định 10/11: không ghi tối thiểu, tối đa); Anh văn 6 có 3 TC.
    await expect.poll(() => credits(page, "HK2 2026–2027")).toBe(second - 3);
    await expect.poll(() => credits(page, "HK3 2026–2027")).toBe(third + 3);
    await expect(page.getByRole("region", { name: "HK3 2026–2027" })).not.toContainText("Chưa đạt môn tiên quyết: Anh văn 5 (AV5)");
    await shot(page, "STU-PLAN-08-tin-chi-hoc-ky");
  });

  test("STU-PLAN-09 · Xóa môn khỏi kế hoạch", async ({ page }) => {
    await openPlanner(page);
    await page.getByRole("button", { name: `Bỏ ${AV7.name} khỏi kế hoạch` }).click();
    await expect(page.getByRole("combobox", { name: `Chuyển ${AV7.name} sang học kỳ khác` })).toHaveCount(0);
    // The course goes back to Danh sách chờ, ready to be added again.
    await expect(page.getByRole("button", { name: new RegExp(`^Thêm ${AV7.name.replace(/[()]/g, "\\$&")} vào `) })).toBeVisible();
    await expect.poll(() => savedTerm(page, AV7.code)).toBeNull();
    await shot(page, "STU-PLAN-09-bo-mon");
  });

  test("STU-PLAN-04 · Thêm thủ công kế hoạch học tập thực tế theo từng học kỳ", async ({ page }) => {
    await openPlanner(page);
    const third = page.getByRole("region", { name: "HK3 2026–2027" });
    await third.getByRole("button", { name: "+ Thêm vào học kỳ này" }).click();
    await expect(page.getByRole("combobox", { name: "Thêm vào" })).toHaveValue(/HK263|HK3 2026–2027/);
    await page.getByRole("button", { name: `Thêm ${AV7.name} vào HK3 2026–2027` }).click();
    await expect(third).toContainText(AV7.name);
    // Tìm một học phần theo tên rồi thêm vào học kỳ đang chọn.
    await page.getByRole("tab", { name: "Tìm học phần" }).click();
    await page.getByRole("searchbox", { name: "Tìm theo tên hoặc mã học phần" }).fill("Java");
    await page.getByRole("button", { name: "Thêm Lập trình ứng dụng Java vào HK3 2026–2027" }).click();
    await expect(third).toContainText("Lập trình ứng dụng Java");
    await expect.poll(() => savedTerm(page, AV7.code)).toBe("HK263");
    await expect.poll(() => savedTerm(page, "71ITSE30403")).toBe("HK263");
    await third.scrollIntoViewIfNeeded();
    await shot(page, "STU-PLAN-04-them-hoc-phan");
  });
});

test.describe("Lộ trình AI đề xuất (sinh viên K29)", () => {
  test.use(signedInAs("sv_k29"));

  test("STU-PLAN-05 · Tự động thêm môn của lộ trình AI vào kế hoạch", async ({ page }) => {
    test.setTimeout(120_000);
    await openStudent(page, "roadmap");
    await page.getByRole("tab", { name: "Lộ trình AI đề xuất" }).click();
    await page.getByRole("button", { name: /^(Tạo lộ trình|Tạo lại lộ trình)$/ }).first().click();
    const study = page.getByRole("region", { name: "Môn bạn cần học" });
    await expect(study).toBeVisible({ timeout: 60_000 });
    // What the system computed shows at once; the AI writes the rest from the queue. The plan takes in the proposal of a
    // roadmap this tab has shown written, so stay here until it is ("Bạn có thể rời trang và quay lại sau").
    await expect.poll(async () => (await (await page.request.get("/api/student/roadmap/status")).json()).status, { timeout: 60_000 }).toBe("completed");
    await expect(page.getByText(/^(EduPath AI đang soạn lộ trình…|EduPath AI đang viết lại lộ trình…|Đang chờ đến lượt…)$/)).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Kỹ năng, kiến thức nên bổ sung" })).toBeVisible();
    await shot(page, "STU-PLAN-05-lo-trinh-ai");
    await page.getByRole("tab", { name: "Kế hoạch học kỳ" }).click();
    const proposal = page.getByRole("region", { name: "Đề xuất thay đổi kế hoạch" });
    await expect(proposal).toBeVisible();
    await shot(page, "STU-PLAN-05-de-xuat-thay-doi");
    await proposal.getByRole("button", { name: "Áp dụng" }).click();
    await expect(proposal).toBeHidden();
    await expect.poll(async () => (await savedPlan(page)).plan?.data.roadmapId ?? null).not.toBeNull();
  });
});

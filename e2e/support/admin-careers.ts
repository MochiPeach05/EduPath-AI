// Hỗ trợ chung cho các kịch bản Quản lý nghề nghiệp (40–43): đọc danh mục qua API của quản trị, gửi thao tác ghi có
// phiên bản (x-version) và thao tác trên bảng quản trị (menu Thao tác của từng dòng, các dòng dữ liệu, số kết quả).
import type { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import { expect, openAdmin, signedInAs } from "./fixtures.js";
import { WRITE_HEADERS } from "./student.js";

export const CAREERS_API = "/api/admin/careers";
export const FIELDS_API = `${CAREERS_API}/fields`;
export const SKILLS_API = `${CAREERS_API}/skills`;
export const REQUIREMENTS_API = `${CAREERS_API}/requirements`;

export type CareerField = { id: string; code: string; name: string; description: string; version: string; positionCount: number };
export type CatalogSkill = { id: string; name: string; description: string; version: string; careerCount: number; assessmentCount: number };
export type Career = {
  id: string; code: string; nameVi: string; nameEn: string; category: string; categoryName: string;
  description: string; skills: string[]; version: string; studentCount?: number;
};
export type Requirement = {
  id: string; careerPositionId: string; skillId: string | null; skillName: string | null; title: string; description: string;
  isRequired: boolean; version: string; careerName: string; categoryName: string;
};

/** Danh sách "items" của một API danh mục (trả lỗi nếu API không trả 200). */
export async function items<T>(request: APIRequestContext, path: string, query: Record<string, string> = {}): Promise<T[]> {
  const search = new URLSearchParams(query).toString();
  const response = await request.get(search ? `${path}?${search}` : path);
  expect(response.status(), path).toBe(200);
  return (await response.json()).items as T[];
}

/** Tiêu đề của thao tác ghi: Origin như trình duyệt gửi, và phiên bản của dòng khi sửa hoặc xóa. */
export const writeHeaders = (version?: string) => ({ ...WRITE_HEADERS, ...(version ? { "x-version": version } : {}) });
/** Xóa có xác nhận và đúng phiên bản, như nút "Xác nhận xóa". */
export const confirmedDelete = (request: APIRequestContext, path: string, version: string) =>
  request.delete(path, { headers: writeHeaders(version), data: { confirmed: true } });

/** Chọn một mục trong menu Thao tác của một dòng (tên nút menu đúng nguyên văn). */
export async function rowAction(page: Page, menu: string, item: string) {
  await page.getByRole("button", { name: menu, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

/** Các dòng dữ liệu (không tính dòng tiêu đề) của bảng trong vùng đã cho. */
export const bodyRows = (scope: Page | Locator) => scope.getByRole("table").getByRole("rowgroup").last().getByRole("row");
/** Dòng chứa nút menu Thao tác có tên đã cho. */
export const rowWithMenu = (page: Page, menu: string) =>
  page.getByRole("row").filter({ has: page.getByRole("button", { name: menu, exact: true }) });
/** Ô "N kết quả" của phân trang. */
export const resultCount = (scope: Page | Locator) => scope.getByRole("status").filter({ hasText: /kết quả$/ });
/** Số trang hiển thị của danh sách 10 dòng một trang. */
export const pageCount = (total: number) => Math.max(1, Math.ceil(total / 10));

/**
 * Cố vấn học tập mở cùng trang quản trị: xem được danh sách nhưng không có nút thêm, và menu Thao tác của một dòng chỉ có
 * "Xem chi tiết" (vai trò chỉ đọc).
 */
export async function expectAdvisorReadOnly(browser: Browser, path: string, addButton: string, menu: string, prepare?: (page: Page) => Promise<void>) {
  const context = await browser.newContext(signedInAs("cvht"));
  try {
    const page = await context.newPage();
    await openAdmin(page, path);
    if (prepare) await prepare(page);
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("button", { name: addButton })).toHaveCount(0);
    await page.getByRole("button", { name: menu, exact: true }).click();
    await expect(page.getByRole("menuitem")).toHaveCount(1);
    await expect(page.getByRole("menuitem", { name: "Xem chi tiết", exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
}

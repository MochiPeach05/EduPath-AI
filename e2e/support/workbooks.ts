// Tệp Excel tổng hợp của các kịch bản quản trị khung CTĐT, kế hoạch đào tạo và tiêu chuẩn xét tốt nghiệp (AD-CURR, AD-SUB,
// AD-PLAN, AD-GRAD). Không dùng tệp nào trong apps/api/data hay requirements/:
// - CTĐT và KHĐT: tải tệp Excel gốc của khung/kế hoạch K31 có sẵn trong lược đồ kiểm thử qua API quản trị, đổi tiêu đề sang
//   KHÓA 33 bằng SheetJS (KHĐT dời cả mã học kỳ ở cột A sang các năm học của khóa 33) rồi import thành mục mới;
// - tiêu chuẩn xét tốt nghiệp: dựng từ đầu theo biểu mẫu mà trình đọc của máy chủ hiểu (thông tin tiêu chuẩn, các ngưỡng,
//   nhóm điều kiện và học phần; không có cột kết quả cá nhân), mã và tên học phần lấy từ khung CTĐT K31.
// Mọi chỉnh sửa, khóa/mở khóa chỉ làm trên các mục KHÓA 33 này; khung, kế hoạch và tiêu chuẩn sinh viên dùng giữ nguyên.
import type { APIRequestContext } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { BASE_URL } from "./environment.js";
import { expect, fixtureFile } from "./fixtures.js";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx") as typeof import("xlsx");

/** Khóa của các mục kịch bản tạo ra, và khóa có sẵn dùng làm nguồn. */
export const COHORT = "K33";
export const SOURCE_COHORT = "K31";
/** Ghi qua API quản trị cần Origin của trang, như trình duyệt gửi. */
export const ADMIN_WRITE = { origin: BASE_URL };
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** Tên tệp khi import (cũng là tên tệp nguồn máy chủ lưu lại). */
export const FILE_NAMES = {
  curricula: "CTDT_CNTT_K33_kiem-thu.xlsx",
  plans: "KHDT_CNTT_K33_kiem-thu.xlsx",
  graduation: "TieuChuan_K33_kiem-thu.xlsx",
  graduationUpdate: "TieuChuan_K33_kiem-thu_cap-nhat.xlsx",
} as const;

export type CatalogKind = "curricula" | "plans" | "graduation";
export type ListItem = { id: string; cohortCode: string; isActive: boolean; version: number; name: string; specialty?: string };
export type History = { id: string; version: number; note: string; createdAt: string }[];
export type Detail<T> = { id: string; isActive: boolean; token: string; revisionId: string; version: number; data: T; sourceFilename: string; history: History };

export type CurriculumCourse = { code: string; name: string; type: string; credits: number; groupId: string; semester: number | null; notes: string };
export type CurriculumData = { name: string; cohortCode: string; totalCredits: number; notes: string; courses: CurriculumCourse[]; groups: { id: string; label: string; isHeading: boolean }[]; warnings: unknown[] };
export type PlanItem = { id: string; code: string; name: string; credits: number | null; semester: number; studyYear: number; termCode: string; sectionId: string; notes: string };
export type PlanData = { name: string; cohortCode: string; totalCredits: number; notes: string; items: PlanItem[]; curriculum: { id: string; name: string } | null; warnings: unknown[] };
export type GraduationGroup = { id: string; name: string; kind: "mandatory" | "elective"; minimumCredits: number | null };
export type GraduationCourse = { id: string; groupId: string; code: string; name: string; credits: number | null; conditionOnly: boolean };
export type GraduationData = { name: string; standardCode: string; cohortCode: string; minimumCredits: number | null; mandatoryCredits: number | null; electiveCredits: number | null; minimumGpa: number | null; notes: string; groups: GraduationGroup[]; courses: GraduationCourse[] };

/** Danh sách quản trị (CTĐT, KHĐT hoặc tiêu chuẩn) với bộ lọc như trang dùng: { items, total }. */
export async function adminList(request: APIRequestContext, kind: CatalogKind, query: Record<string, string> = {}) {
  const response = await request.get(`/api/admin/${kind}?${new URLSearchParams(query)}`);
  expect(response.status()).toBe(200);
  const body = await response.json() as { items: ListItem[]; total?: number };
  return { items: body.items, total: body.total ?? body.items.length };
}

/** Mục của một khóa (mục đầu tiên nếu khóa có nhiều tiêu chuẩn), hoặc undefined. */
export async function findByCohort(request: APIRequestContext, kind: CatalogKind, cohort: string) {
  return (await adminList(request, kind, { cohort })).items.find((item) => item.cohortCode === cohort);
}

/** Chi tiết phiên bản hiện hành (hoặc một phiên bản lịch sử) qua API quản trị. */
export async function detail<T>(request: APIRequestContext, kind: CatalogKind, id: string, revision?: string): Promise<Detail<T>> {
  const response = await request.get(`/api/admin/${kind}/${id}${revision ? `?revision=${revision}` : ""}`);
  expect(response.status()).toBe(200);
  return response.json() as Promise<Detail<T>>;
}

/** Tệp Excel gốc của khung CTĐT/KHĐT của một khóa, tải qua API quản trị như nút Tải xuống Excel. */
export async function sourceWorkbook(request: APIRequestContext, kind: "curricula" | "plans", cohort = SOURCE_COHORT) {
  const item = await findByCohort(request, kind, cohort);
  expect(item, `Lược đồ kiểm thử phải có ${kind} ${cohort}`).toBeTruthy();
  const current = await detail(request, kind, item!.id);
  const response = await request.get(`/api/admin/${kind}/${item!.id}/source/${current.revisionId}`);
  expect(response.status()).toBe(200);
  return response.body();
}

/**
 * Đổi khóa trong tệp CTĐT/KHĐT từ `from` sang `to`: mọi ô chữ ghi "KHÓA 31" (tiêu đề mà trình đọc dùng để biết khóa) và,
 * với KHĐT, mã học kỳ HKyyb ở cột A dời theo số năm chênh lệch (HK251 → HK271) để học kỳ thuộc năm học của khóa mới.
 */
export function retitle(buffer: Buffer, kind: "curricula" | "plans", from = SOURCE_COHORT, to = COHORT): Buffer {
  const years = Number(to.slice(1)) - Number(from.slice(1));
  const title = new RegExp(`KHÓA\\s*${from.slice(1)}\\b`, "gi");
  const workbook = XLSX.read(buffer, { type: "buffer", cellStyles: true });
  let changed = 0;
  for (const name of workbook.SheetNames) {
    for (const [address, cell] of Object.entries(workbook.Sheets[name]!)) {
      if (address.startsWith("!") || cell.t !== "s") continue;
      const before = String(cell.v);
      let text = before.replace(title, `KHÓA ${to.slice(1)}`);
      if (kind === "plans" && /^A\d+$/.test(address)) {
        text = text.replace(/HK(\d{2})([123])/g, (_, year: string, term: string) => `HK${Number(year) + years}${term}`);
      }
      if (text === before) continue;
      cell.v = text;
      delete cell.w;
      delete cell.h;
      delete cell.r;
      changed += 1;
    }
  }
  expect(changed, `Tệp gốc phải có tiêu đề ghi KHÓA ${from.slice(1)}`).toBeGreaterThan(0);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer;
}

/** Tệp KHÓA 33 dựng từ tệp gốc K31, lưu vào fixtures/; trả về đường dẫn (cho ô chọn tệp) và nội dung (cho API). */
export async function cohortWorkbook(request: APIRequestContext, kind: "curricula" | "plans") {
  const buffer = retitle(await sourceWorkbook(request, kind), kind);
  const path = fixtureFile(FILE_NAMES[kind]);
  writeFileSync(path, buffer);
  return { path, buffer };
}

/** Khung CTĐT KHÓA 33: import qua API nếu kịch bản import bằng giao diện (AD-CURR-01) chưa tạo. */
export async function ensureCurriculum(request: APIRequestContext) {
  const existing = await findByCohort(request, "curricula", COHORT);
  if (existing) return existing;
  const { buffer } = await cohortWorkbook(request, "curricula");
  const response = await request.post("/api/admin/curricula", {
    headers: { ...ADMIN_WRITE, "content-type": XLSX_TYPE, "x-confirm-warnings": "true", "x-filename": encodeURIComponent(FILE_NAMES.curricula) },
    data: buffer,
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await findByCohort(request, "curricula", COHORT))!;
}

/** Kế hoạch đào tạo KHÓA 33 (liên kết khung CTĐT KHÓA 33): import qua API nếu AD-PLAN-01 chưa tạo. */
export async function ensurePlan(request: APIRequestContext) {
  await ensureCurriculum(request);
  const existing = await findByCohort(request, "plans", COHORT);
  if (existing) return existing;
  const { buffer } = await cohortWorkbook(request, "plans");
  const preview = await request.post("/api/admin/plans/preview", { headers: { ...ADMIN_WRITE, "content-type": XLSX_TYPE }, data: buffer });
  expect(preview.status(), await preview.text()).toBe(200);
  const response = await request.post("/api/admin/plans", {
    headers: {
      ...ADMIN_WRITE, "content-type": XLSX_TYPE, "x-preview-hash": (await preview.json()).previewHash,
      "x-confirm-warnings": "true", "x-filename": encodeURIComponent(FILE_NAMES.plans),
    },
    data: buffer,
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await findByCohort(request, "plans", COHORT))!;
}

/** Tiêu chuẩn xét tốt nghiệp tổng hợp KHÓA 33 (mã tiêu chuẩn và khối lớp là khóa nhận diện của máy chủ). */
export const STANDARD = {
  code: "71K33CNTT_7480201-01_TN01",
  classBlock: "71K33CNTT_7480201-01",
  name: "71K33CNTT_7480201-01_TN01 - K33CNTT_Công nghệ thông tin (Công nghệ phần mềm)",
  major: "Công nghệ thông tin (7480201)",
  specialty: "Công nghệ phần mềm (7480201-01)",
  electiveGroup: "Nhóm tự chọn TC102",
  electiveCredits: 4,
  minimumGpa: 2,
} as const;

type StandardCourse = { code: string; name: string; credits: number };
/** Học phần của tiêu chuẩn tổng hợp: `mandatory` môn BB đầu tiên và 4 môn tự chọn TC102 của khung CTĐT K31. */
export async function standardCourses(request: APIRequestContext, mandatory = 10) {
  const item = await findByCohort(request, "curricula", SOURCE_COHORT);
  expect(item, `Lược đồ kiểm thử phải có khung CTĐT ${SOURCE_COHORT}`).toBeTruthy();
  const courses = (await detail<CurriculumData>(request, "curricula", item!.id)).data.courses;
  const seen = new Set<string>();
  const pick = (test: (course: CurriculumCourse) => boolean, count: number): StandardCourse[] => courses
    .filter((course) => test(course) && course.credits > 0 && !seen.has(course.code) && seen.add(course.code))
    .slice(0, count)
    .map(({ code, name, credits }) => ({ code, name, credits }));
  return { mandatory: pick((course) => course.type === "BB", mandatory), elective: pick((course) => /^TC102/.test(course.type), 4) };
}

/**
 * Các dòng của biểu mẫu tiêu chuẩn (cột A là phần tử 0), đúng chỗ trình đọc của máy chủ tìm: tiêu đề "Tiêu chuẩn xét tốt
 * nghiệp" trong 8 dòng đầu; nhãn ở cột B, giá trị ở cột E; ngưỡng ở cột I; dòng tiêu đề "Mã MH" (cột C) / "Tên môn học"
 * (cột E); dòng nhóm ở cột A với tín chỉ yêu cầu ở cột K; học phần: mã cột C, tên cột E, tín chỉ cột K. Không có cột nào
 * sau cột K (các cột kết quả cá nhân của biểu mẫu thật).
 */
export function standardRows(courses: { mandatory: StandardCourse[]; elective: StandardCourse[] }, minimumGpa: number = STANDARD.minimumGpa) {
  const row = (cells: Record<number, string | number>) => {
    const cellsOfRow: (string | number)[] = Array(11).fill("");
    for (const [index, value] of Object.entries(cells)) cellsOfRow[Number(index)] = value;
    return cellsOfRow;
  };
  const mandatoryCredits = courses.mandatory.reduce((total, course) => total + course.credits, 0);
  return [
    row({ 0: "EduPath AI · Biểu mẫu kiểm thử tự động (dữ liệu tổng hợp)" }),
    row({ 0: "TIÊU CHUẨN XÉT TỐT NGHIỆP" }),
    row({}),
    row({ 1: "Tiêu chuẩn:", 4: STANDARD.name }),
    row({ 1: "Khối lớp:", 4: STANDARD.classBlock }),
    row({ 1: "Ngành đào tạo:", 4: `${STANDARD.major} - Chuyên ngành: ${STANDARD.specialty}` }),
    row({ 1: "Hệ đào tạo:", 4: "Đại học chính quy" }),
    row({ 1: "Khoa đào tạo:", 4: "Khoa Công nghệ thông tin" }),
    row({ 1: "Số tín chỉ tích lũy tối thiểu", 8: mandatoryCredits + STANDARD.electiveCredits }),
    row({ 1: "Tổng tín chỉ bắt buộc", 8: mandatoryCredits }),
    row({ 1: "Tổng tín chỉ tối thiểu nhóm bắt buộc tự chọn", 8: STANDARD.electiveCredits }),
    row({ 1: "Tổng số tín chỉ tự chọn tự do", 8: 0 }),
    row({ 1: "Điểm trung bình tích lũy tối thiểu (hệ 4)", 8: minimumGpa }),
    row({ 1: "Ghi chú: Môn có dấu (*) chỉ là môn điều kiện không tính điểm trung bình và số tín chỉ" }),
    row({ 0: "STT", 2: "Mã MH", 4: "Tên môn học", 10: "Số TC" }),
    row({ 0: "Nhóm bắt buộc", 10: mandatoryCredits }),
    ...courses.mandatory.map((course, index) => row({ 0: index + 1, 2: course.code, 4: course.name, 10: course.credits })),
    row({ 0: STANDARD.electiveGroup, 10: STANDARD.electiveCredits }),
    ...courses.elective.map((course, index) => row({ 0: courses.mandatory.length + index + 1, 2: course.code, 4: course.name, 10: course.credits })),
  ];
}

/**
 * Tệp tiêu chuẩn xét tốt nghiệp KHÓA 33 (một trang tính "CNPM"), lưu vào fixtures/. Bản cập nhật (`update`) thêm một môn bắt
 * buộc, cùng mã tiêu chuẩn và khối lớp để thay được tiêu chuẩn đã import. Trả về đường dẫn, nội dung và số học phần.
 */
export async function graduationWorkbook(request: APIRequestContext, update = false) {
  const courses = await standardCourses(request, update ? 11 : 10);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(standardRows(courses)), "CNPM");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer;
  const path = fixtureFile(update ? FILE_NAMES.graduationUpdate : FILE_NAMES.graduation);
  writeFileSync(path, buffer);
  return { path, buffer, courseCount: courses.mandatory.length + courses.elective.length, courses };
}

/** Tiêu chuẩn KHÓA 33: import qua API (xem trước rồi lưu trang tính đầu) nếu AD-GRAD-01 chưa tạo. */
export async function ensureStandard(request: APIRequestContext) {
  const existing = await findByCohort(request, "graduation", COHORT);
  if (existing) return existing;
  const { buffer } = await graduationWorkbook(request);
  const headers = { ...ADMIN_WRITE, "content-type": "application/octet-stream", "x-filename": encodeURIComponent(FILE_NAMES.graduation) };
  const preview = await request.post("/api/admin/graduation/preview", { headers, data: buffer });
  expect(preview.status(), await preview.text()).toBe(200);
  const response = await request.post("/api/admin/graduation/import", {
    headers: { ...headers, "x-preview": (await preview.json()).fingerprint, "x-selection": "[0]" },
    data: buffer,
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await findByCohort(request, "graduation", COHORT))!;
}

/** Đọc tệp Excel tải xuống: các dòng của trang tính đầu (mảng chữ). */
export function workbookRows(buffer: Buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  return XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[workbook.SheetNames[0]!]!, { header: 1, defval: "", raw: false });
}

// Synthetic transcripts laid out like the school's transcript PDF, so the API's own reader parses them as it parses a real
// one: columns STT | Mã môn học | Tên môn học | Tín chỉ | Hệ 10 | Hệ 4 | Điểm chữ | Kết quả, "Năm học yyyy-yyyy - HKn"
// headers, "- …: value" summary lines, no header on continuation pages. The courses are those of the cohort's CTĐT in the
// test schema; grades come from a seeded generator (one failed course retaken a year later). Nobody's real data.
import type { Browser } from "@playwright/test";
import { withTestDatabase } from "./database.js";

const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();
const SPECIALTY_NAME: Record<string, string> = { CNPM: "cong nghe phan mem", CNDL: "cong nghe du lieu", TTNT: "tri tue nhan tao", ANM: "an ninh mang", KCN: "" };
/** 2026-2027 HK1: registered, no grades yet. */
const CURRENT = { year: 2026, semester: 1 };

function random(seed: number) { let x = seed >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const grade = (score: number): [string, number] => score >= 9 ? ["A+", 4] : score >= 8.5 ? ["A", 3.8] : score >= 8 ? ["B+", 3.5]
  : score >= 7 ? ["B", 3] : score >= 6.5 ? ["C+", 2.5] : score >= 5.5 ? ["C", 2] : score >= 5 ? ["D+", 1.5] : score >= 4 ? ["D", 1] : ["F", 0];
const termKey = (year: number, semester: number) => year * 10 + semester;
const escape = (value: unknown) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;");

interface Course { code: string; name: string; credits: number; type: string; block: string | null; specialty: string | null; semester: number | null; year: number | null }
interface Row extends Course { termYear: number; termSemester: number; score10: number | null; letter: string | null; result: string | null }

export interface TranscriptSpec { cohort: string; admissionYear: number; specialty: string | null; label: string; studentCode: string; className: string; fullName: string }
export interface Transcript { pdf: Buffer; rows: number; terms: number; failedCodes: string[]; passedCodes: string[] }

export async function buildTranscript(browser: Browser, spec: TranscriptSpec): Promise<Transcript> {
  const courses = await withTestDatabase(async (client) => (await client.query(`SELECT cc.code, cc.name, cc.credits::float8 AS credits,
      cc.course_type AS type, cc.block, cc.specialty, cc.semester, cc.study_year AS year
    FROM curriculum_courses cc JOIN curricula cu ON cu.current_revision = cc.revision_id
    WHERE cu.cohort_code = $1 AND cu.is_active ORDER BY cc.position`, [spec.cohort])).rows as Course[]);
  if (!courses.length) throw new Error(`No CTĐT for ${spec.cohort} in the test schema`);
  const rnd = random(spec.admissionYear * 7 + spec.studentCode.length);
  const own = spec.specialty ? SPECIALTY_NAME[spec.specialty] ?? "" : "";
  const isCommon = (course: Course) => ["", "0", "tu chon chuyen nganh"].includes(fold(course.specialty)) || fold(course.specialty).startsWith("hoc phan thay the");
  const condition = (course: Course) => /giao duc the chat|quoc phong|gdtc|gdqp/.test(fold(`${course.block} ${course.name}`));
  const chosen = courses.filter((course) => /^BB/i.test(course.type) && (isCommon(course) || (own && fold(course.specialty).includes(own))));
  const groups = new Map<string, Course[]>();
  for (const course of courses.filter((item) => /^TC/i.test(item.type))) groups.set(course.type, [...(groups.get(course.type) ?? []), course]);
  for (const list of groups.values()) {
    const usable = list.filter((course) => isCommon(course) || !own || fold(course.specialty).includes(own));
    const thesis = usable.find((course) => /khoa luan|do an tot nghiep/.test(fold(course.name)));
    if (thesis) { chosen.push(thesis); continue; }
    let credits = 0;
    for (const course of usable) { if (credits >= (condition(course) ? 4 : 6)) break; chosen.push(course); credits += course.credits || 2; }
  }
  const rows: Row[] = [];
  let failed = false;
  for (const course of chosen) {
    const termYear = spec.admissionYear + (course.year ?? 4) - 1, termSemester = Math.min(3, course.semester ?? 2);
    if (termKey(termYear, termSemester) > termKey(CURRENT.year, CURRENT.semester)) continue;
    const name = condition(course) && !course.name.includes("*") ? `${course.name} (*)` : course.name;
    if (termKey(termYear, termSemester) === termKey(CURRENT.year, CURRENT.semester)) { rows.push({ ...course, name, termYear, termSemester, score10: null, letter: null, result: null }); continue; }
    let score = Math.round((5.8 + rnd() * 4) * 10) / 10;
    const fail = !failed && course.credits >= 3 && !condition(course) && termYear === spec.admissionYear && termSemester === 2;
    if (fail) { score = 3.2; failed = true; }
    rows.push({ ...course, name, termYear, termSemester, score10: score, letter: grade(score)[0], result: score >= 4 ? "Đạt" : "Không đạt" });
    if (fail && termKey(termYear + 1, termSemester) < termKey(CURRENT.year, CURRENT.semester)) {
      rows.push({ ...course, name, termYear: termYear + 1, termSemester, score10: 7.6, letter: "B", result: "Đạt" });
    }
  }
  const terms = new Map<number, Row[]>();
  for (const row of rows) terms.set(termKey(row.termYear, row.termSemester), [...(terms.get(termKey(row.termYear, row.termSemester)) ?? []), row]);
  const best = new Map<string, { g4: number; credits: number }>();
  const fmt = (value: number) => value.toFixed(2).replace(".", ",");
  const sections = [...terms.entries()].sort((a, b) => a[0] - b[0]).map(([key, list]) => {
    const year = Math.floor(key / 10), semester = key % 10;
    const graded = list.filter((row) => row.score10 !== null);
    let points = 0, credits = 0, passed = 0;
    for (const row of graded) {
      if (row.name.includes("*")) continue;
      const g4 = grade(row.score10!)[1];
      points += g4 * row.credits; credits += row.credits;
      if (row.letter !== "F") passed += row.credits;
      const old = best.get(row.code);
      if (!old || g4 > old.g4) best.set(row.code, { g4, credits: row.credits });
    }
    const all = [...best.values()];
    const cumulativeCredits = all.filter((item) => item.g4 > 0).reduce((sum, item) => sum + item.credits, 0);
    const cumulativeGpa = all.length ? all.reduce((sum, item) => sum + item.g4 * item.credits, 0) / all.reduce((sum, item) => sum + item.credits, 0) : 0;
    return { label: `Năm học ${year}-${year + 1} - HK${semester}`, rows: list, summaries: graded.length
      ? [[`Điểm trung bình học kỳ hệ 4: ${fmt(credits ? points / credits : 0)}`, `Điểm trung bình tích lũy hệ 4: ${fmt(cumulativeGpa)}`],
        [`Số tín chỉ đạt học kỳ: ${passed}`, `Tổng số tín chỉ tích lũy: ${cumulativeCredits}`]] : [] };
  });
  // HTML positioned in PDF points, so the PDF text items fall in the reader's column bounds.
  const pages: string[][] = [];
  let page: string[] = [], y = 0;
  const put = (x: number, top: number, value: unknown, style = "") => page.push(`<div style="left:${x}pt;top:${top}pt;${style}">${escape(value)}</div>`);
  const header = (top: number) => { for (const [x, label] of [[30, "STT"], [66, "Mã môn học"], [160, "Tên môn học"], [330, "Tín chỉ"], [390, "Hệ 10"], [430, "Hệ 4"], [470, "Điểm chữ"], [532, "Kết quả"]] as const) put(x, top, label, "font-weight:bold"); };
  const newPage = (first: boolean) => {
    if (page.length) pages.push(page);
    page = [];
    if (!first) { y = 50; return; }
    put(170, 40, "TRƯỜNG ĐẠI HỌC VĂN LANG - BẢNG ĐIỂM (DỮ LIỆU THỬ NGHIỆM TỰ ĐỘNG)", "font-weight:bold;font-size:9pt");
    put(40, 62, `Họ và tên: ${spec.fullName}`); put(330, 62, `Lớp: ${spec.className}`);
    put(40, 76, `MSSV: ${spec.studentCode} - Ngành: Công nghệ thông tin`); put(330, 76, `Khóa: ${spec.cohort}`);
    header(100); y = 120;
  };
  newPage(true);
  for (const section of sections) {
    if (y > 700) newPage(false);
    put(40, y, section.label, "font-weight:bold"); y += 16;
    section.rows.forEach((row, index) => {
      if (y > 728) newPage(false);
      put(36, y, index + 1); put(66, y, row.code);
      put(160, y, row.name, "width:158pt;white-space:normal;line-height:7.5pt");
      put(345, y, row.credits);
      if (row.score10 !== null) { put(392, y, row.score10.toFixed(1)); put(432, y, grade(row.score10)[1].toFixed(1)); }
      if (row.letter) put(478, y, row.letter);
      if (row.result) put(532, y, row.result);
      y += 20;
    });
    for (const [left, right] of section.summaries) { if (y > 735) newPage(false); put(40, y, `- ${left}`); put(390, y, `- ${right}`); y += 13; }
    y += 6;
  }
  pages.push(page);
  const html = `<!doctype html><meta charset="utf-8"><style>@page{size:612pt 792pt;margin:0}body{margin:0;font-family:Arial,sans-serif;font-size:7pt}
    .page{position:relative;width:612pt;height:792pt;overflow:hidden;page-break-after:always}.page div{position:absolute;white-space:nowrap}</style>
    ${pages.map((items) => `<section class="page">${items.join("")}</section>`).join("")}`;
  const context = await browser.newContext();
  try {
    const tab = await context.newPage();
    await tab.setContent(html, { waitUntil: "load" });
    const pdf = await tab.pdf({ preferCSSPageSize: true, printBackground: false });
    return {
      pdf, rows: rows.length, terms: sections.length,
      failedCodes: rows.filter((row) => row.letter === "F").map((row) => row.code),
      passedCodes: [...new Set(rows.filter((row) => row.result === "Đạt").map((row) => row.code))],
    };
  } finally {
    await context.close();
  }
}

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildCourseAiInput, type CourseAiSource } from "../ai/prompt.js";
import { courseAiContextFromInput, validateCourseAiOutput } from "../ai/validate.js";
import { cleanText, detectCode, detectName, docxText, foldSameLength, pdfPageText, readSyllabus, syllabusExcerpt } from "./extract.js";
import { buildCatalogInput, buildOutcomesInput, CATALOG_LIMITS } from "./prompt.js";
import { matchCourse } from "./repository.js";
import { needsMeaning, plainName, skillNameWithMeaning, validateCatalog, validateOutcomes } from "./validate.js";

// Đề cương chi tiết (AD-SYL-01…07, 2026-12-03). Synthetic syllabi in the VLU template's shape; no real document.
const SYLLABUS = `TRƯỜNG ĐẠI HỌC VĂN LANG
ĐỀ CƯƠNG CHI TIẾT HỌC PHẦN
Mã học phần: 71ITSE30503
Tên học phần (tiếng Việt): LẬP TRÌNH ỨNG DỤNG WEB
Học phần học trước: 71ITBS10203 - Cơ sở lập trình
Liên hệ: giang.vien@example.edu.vn, 0901234567
Mục tiêu và chuẩn đầu ra của học phần
Học phần trang bị kiến thức và kỹ năng về ngôn ngữ lập trình web PHP và hệ quản trị cơ sở dữ liệu MySQL. ${"Nội dung mục tiêu. ".repeat(60)}
Kỹ năng
CLO3 | Sử dụng thành thạo PHP và kết nối MySQL để phát triển website.
Mô tả vắn tắt nội dung học phần
Học phần cung cấp kiến thức về HTML, CSS, JavaScript và PHP. ${"Mô tả thêm. ".repeat(80)}
Phương pháp giảng dạy
Thuyết giảng, thực hành.
Nội dung chi tiết của học phần
Chương 1: Internet và WWW. Chương 2: HTML và CSS. Chương 3: PHP và MySQL.`;

async function docx(paragraphs: string[]): Promise<Buffer> {
  const zip = new JSZip();
  const body = paragraphs.map((text) => `<w:p><w:r><w:t xml:space="preserve">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</w:t></w:r></w:p>`).join("");
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("reading a syllabus", () => {
  it("reads a Word file: its own code (not the prerequisite's), its name and the part the AI reads", async () => {
    const reading = await readSyllabus(await docx(SYLLABUS.split("\n")), "DCCT_Web.docx");
    expect(reading).toMatchObject({ kind: "docx", status: "ok", code: "71ITSE30503", codeSource: "content", name: "LẬP TRÌNH ỨNG DỤNG WEB" });
    expect(reading.excerpt.startsWith("Mục tiêu và chuẩn đầu ra")).toBe(true);
    expect(reading.excerpt).toContain("CLO3 | Sử dụng thành thạo PHP");
    expect(reading.excerpt).toContain("Nội dung (trích):\nNội dung chi tiết của học phần");
    // Addresses and telephone numbers never reach the AI; the teaching methods are cut off.
    expect(reading.excerpt).not.toMatch(/@|0901234567|Thuyết giảng/);
  });

  it("takes the code from the file name when the text has none, and refuses what it cannot read", async () => {
    expect(detectCode("Tu tuong Ho Chi Minh, chuan dau ra", "71POLH10042_Tu tuong HCM.pdf")).toEqual({ code: "71POLH10042", source: "file_name" });
    expect(detectCode("Mã h ọ c ph ầ n: 71ITIS30103", "x.pdf")).toEqual({ code: "71ITIS30103", source: "content" });
    expect(detectCode("Mã học phần: DTA0034", "x.pdf")).toEqual({ code: "DTA0034", source: "content" });
    expect(detectCode("Học phần học trước: 71ITBS10203", "de-cuong.pdf")).toEqual({ code: null, source: null });
    expect((await readSyllabus(Buffer.from("not a syllabus"), "a.doc")).status).toBe("unsupported");
    expect((await readSyllabus(Buffer.alloc(11 * 1024 * 1024), "a.pdf")).status).toBe("too_large");
    expect(await readSyllabus(await docx(["Mã học phần: 71ITSE30503"]), "a.docx")).toMatchObject({ status: "unreadable", code: "71ITSE30503" });
  });

  it("joins the letters a PDF splits by their position and keeps word gaps", () => {
    const items = [{ s: "TR", x: 10, y: 700, w: 12, h: 10 }, { s: "ƯỜ", x: 22.2, y: 700, w: 12, h: 10 }, { s: "NG", x: 34.3, y: 700, w: 12, h: 10 },
      { s: "VĂN", x: 52, y: 700, w: 20, h: 10 }, { s: "Mã học phần: 71ITSE30503", x: 10, y: 680, w: 120, h: 10 }];
    expect(pdfPageText(items)).toBe("TRƯỜNG VĂN\nMã học phần: 71ITSE30503");
  });

  it("reads Word runs, tabs, cells and a text box once", () => {
    const xml = `<w:p><w:r><w:t>A</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">B &amp; C</w:t></w:r></w:p><w:tr><w:tc><w:p><w:r><w:t>CLO1</w:t></w:r></w:p></w:tc>`
      + `<w:tc><w:p><w:r><w:t>Lập trình</w:t></w:r></w:p></w:tc></w:tr><mc:AlternateContent><mc:Choice><w:t>Hộp</w:t></mc:Choice><mc:Fallback><w:t>Hộp</w:t></mc:Fallback></mc:AlternateContent>`;
    expect(cleanText(docxText(xml))).toBe("A B & C\nCLO1\nLập trình\nHộp");
  });

  it("folds one letter for one, so positions match", () => {
    expect(foldSameLength("Đề Cương")).toBe("de cuong");
    expect(detectName("Tên học phần (tiếng Việt): Cơ sở dữ liệu\nTên học phần (tiếng Anh): Databases")).toBe("Cơ sở dữ liệu");
    expect(syllabusExcerpt("Không có tiêu đề nào cả.")).toBe("Không có tiêu đề nào cả.");
  });
});

describe("matching a file to a course", () => {
  const courses = [
    { id: "a", code: "71ITSE30503", name: "Lập trình ứng dụng Web", cohorts: ["K29"], syllabusFilename: null },
    { id: "b", code: "71ITIS30503", name: "Blockchain", cohorts: ["K29"], syllabusFilename: null },
    { id: "c", code: "71ITIS30503", name: "Công nghệ chuỗi khối", cohorts: ["K28"], syllabusFilename: null },
  ];
  it("finds one course by code, of several with the code the one named like the file, else none", () => {
    expect(matchCourse(courses, "71itse30503", null)).toMatchObject({ status: "ready", course: { id: "a" } });
    expect(matchCourse(courses, "71ITIS30503", "BLOCKCHAIN")).toMatchObject({ status: "ready", course: { id: "b" } });
    expect(matchCourse(courses, "71ITIS30503", "Khác")).toMatchObject({ status: "ambiguous" });
    expect(matchCourse(courses, "71ITXX99999", null)).toEqual({ status: "not_found" });
    expect(matchCourse(courses, null, "Blockchain")).toEqual({ status: "not_found" });
  });
});

describe("the syllabus AI", () => {
  it("asks for the outcomes with thinking off and keeps only clean, distinct items", () => {
    const input = buildOutcomesInput({ code: "71ITSE30503", name: "Lập trình ứng dụng Web", credits: 3 }, "Mục tiêu\nCLO3 | PHP");
    expect(input).toMatchObject({ kind: "outcomes", think: false, promptVersion: "syllabus-clo-v1" });
    expect(input.user).toContain("[2. TRÍCH ĐOẠN ĐỀ CƯƠNG CHI TIẾT]\nMục tiêu\nCLO3 | PHP");
    expect(validateOutcomes({ knowledge: [], attitudes: [], skills: [{ code: "CLO3", text: "Lập trình web PHP" }, { code: "x<y>", text: "Lập trình web PHP" }, { text: "<a href=x>x</a>" }] }))
      .toEqual({ knowledge: [], attitudes: [], skills: [{ code: "CLO3", text: "Lập trình web PHP" }] });
    expect(validateOutcomes({ skills: [] })).toBeNull();
  });

  it("asks once per import for the missing skills and merges two names of one skill", () => {
    const input = buildCatalogInput({ groups: [{ id: "g-mem", name: "Kỹ năng mềm" }, { id: "g-cm", name: "Chuyên môn" }], skills: [{ name: "SQL", groupName: "Chuyên môn", description: "" }],
      courses: [{ courseId: "a", code: "71ITSE30503", name: "Web", outcomes: { knowledge: [], attitudes: [], skills: [{ code: "CLO3", text: "PHP" }] } },
        { courseId: "b", code: "71ITSE41403", name: "Web nâng cao", outcomes: { knowledge: [], attitudes: [], skills: [] } }] });
    expect(input.groups.map((group) => group.key + group.name)).toEqual(["G1Chuyên môn", "G2Kỹ năng mềm"]);
    expect(input.user).toContain("C01 · 71ITSE30503 · Web\n- CLO3: PHP");
    expect(input.user).toContain("- (đề cương không nêu chuẩn đầu ra kỹ năng)");
    const additions = validateCatalog({ additions: [
      { name: "Kỹ năng lập trình PHP", groupKey: "G1", description: "Viết ứng dụng web bằng PHP.", courses: ["C01"] },
      { name: "Lập trình PHP nâng cao", groupKey: "G1", description: "", courses: ["C02"] },
      { name: "Tư duy", groupKey: "G9", description: "", courses: ["C99"] },
    ] }, input);
    expect(additions).toEqual([{ name: "Lập trình PHP", groupId: "g-cm", description: "Viết ứng dụng web bằng PHP.", courseIds: ["a", "b"] }]);
    // A name cut inside its bracketed meaning (longer than the limit) is dropped, not stored half-written.
    expect(validateCatalog({ additions: [{ name: `CI/CD (${"tích hợp và triển khai liên tục ".repeat(5)}`, groupKey: "G1", description: "", courses: ["C01"] }] }, input)).toEqual([]);
    expect(CATALOG_LIMITS.name).toBe(100);
    // The meaning the AI gives goes in brackets after the name of an abbreviation; one in English is not a meaning, and a name
    // without an abbreviation needs none.
    const named = validateCatalog({ additions: [
      { name: "CI/CD", meaning: "tích hợp và triển khai liên tục", groupKey: "G1", description: "", courses: ["C01"] },
      { name: "MERN stack (MongoDB, ExpressJS, ReactJS, NodeJS)", meaning: "bộ công nghệ web gồm MongoDB, Express, React, Node.js", groupKey: "G1", description: "", courses: ["C01"] },
      { name: "Thiết kế đồ họa", meaning: "không cần", groupKey: "G1", description: "", courses: ["C02"] },
      { name: "OOP", meaning: "object oriented programming", groupKey: "G1", description: "", courses: ["C02"] },
    ] }, input)!;
    expect(named.map((item) => item.name)).toEqual(["CI/CD (tích hợp và triển khai liên tục)", "MERN stack (bộ công nghệ web gồm MongoDB, Express, React, Node.js)", "Thiết kế đồ họa", "OOP"]);
    expect(plainName("CI/CD (tích hợp và triển khai liên tục)")).toBe("CI/CD");
    const long = skillNameWithMeaning("SIEM", "giám sát sự kiện bảo mật của hệ thống thông tin trong toàn doanh nghiệp lớn nhỏ");
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long).toMatch(/^SIEM \(giám sát sự kiện bảo mật[^)]*[^\s,;:.)]\)$/);
  });

  it("holds a new name to the naming rule: an abbreviation the catalog does not use needs its Vietnamese meaning in brackets", () => {
    const catalog = ["SQL", "HTML/CSS", "API (giao tiếp giữa các phần mềm)", "Mobile UI", "Node.js/Java/.NET"];
    // MERN and CI/CD are not in the catalog: bare, or with only an English note, the name is not added ("MERN stack" bare was).
    expect(needsMeaning("MERN stack", catalog)).toBe(true);
    expect(needsMeaning("MERN stack (MongoDB, Express, React, Node)", catalog)).toBe(true);
    expect(needsMeaning("CI/CD", catalog)).toBe(true);
    // With the meaning in Vietnamese after the name, or when the catalog already uses the abbreviation, the name stands.
    expect(needsMeaning("MERN stack (phát triển web với MongoDB, Express, React, Node.js)", catalog)).toBe(false);
    expect(needsMeaning("CI/CD (tích hợp và triển khai liên tục)", catalog)).toBe(false);
    expect(needsMeaning("Tối ưu SQL", catalog)).toBe(false);
    expect(needsMeaning("Thiết kế Mobile UI", catalog)).toBe(false);
    // English and mixed-case names are kept as they are.
    expect(needsMeaning("Machine learning", catalog)).toBe(false);
    expect(needsMeaning("Phát triển iOS với Swift", catalog)).toBe(false);
    expect(needsMeaning("Thiết kế đồ họa", catalog)).toBe(false);
  });

  it("gives the syllabus the say in mode syllabus: a linked skill it leaves out leaves the course", () => {
    const source: CourseAiSource = {
      curriculum: { cohortCode: "K29", name: "CNTT", version: 1 },
      course: { code: "71ITSE30503", name: "Lập trình ứng dụng Web", englishName: "", description: "", credits: 3, type: "BB", block: "", specialty: "", studyYear: 2, semester: 1,
        hours: { lecture: 30, practice: 60, project: null, internship: null } },
      groups: [{ id: "g1", name: "Chuyên môn" }],
      profiles: [{ id: "php", name: "PHP", description: "", groupId: "g1" }, { id: "js", name: "JavaScript", description: "", groupId: "g1" }],
      careerSkills: [],
      links: [{ skillId: "js", name: "JavaScript", groupId: "g1", description: "", weight: 1 }],
      syllabus: { outcomes: { skills: [{ code: "CLO3", text: "Lập trình web PHP" }], knowledge: [], attitudes: [] } },
    };
    const input = buildCourseAiInput(source, "syllabus");
    expect(input).toMatchObject({ think: false, promptVersion: "comp-syllabus-v1" });
    expect(input.user).toContain("[7. CHUẨN ĐẦU RA TỪ ĐỀ CƯƠNG CHI TIẾT] (căn cứ chính)\nKỹ năng:\n- CLO3: Lập trình web PHP");
    expect(input.system).toContain("chỉ đưa vào \"links\" kỹ năng nào đề cương ủng hộ");
    const context = courseAiContextFromInput(JSON.parse(JSON.stringify(input)))!;
    const php = input.skills.find((skill) => skill.id === "php")!.key;
    const checked = validateCourseAiOutput({ links: [{ skillKey: php, groupKey: "G1", percent: 90, reason: "CLO3" }] }, context);
    expect(checked.ok && checked.result.items.map((item) => [item.skillName, item.percent])).toEqual([["PHP", 100], ["JavaScript", 0]]);
    const none = validateCourseAiOutput({ links: [] }, context);
    expect(none.ok && none.result.items.map((item) => item.percent)).toEqual([0]);
  });
});

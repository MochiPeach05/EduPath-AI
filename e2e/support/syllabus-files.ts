// Đề cương chi tiết giả lập cho các kịch bản AD-SYL-01…07: một mẫu đề cương theo bố cục máy chủ đọc (thông tin học phần
// với "Tên học phần" và "Mã học phần", mục tiêu và chuẩn đầu ra Kiến thức / Kỹ năng / Mức độ tự chủ và trách nhiệm, mô tả
// vắn tắt, phương pháp giảng dạy, nội dung chi tiết), xuất ra file Word (.docx, dựng bằng JSZip) hoặc PDF có lớp chữ (in
// từ Chromium). Không có tên giảng viên, địa chỉ thư điện tử hay số điện thoại: mọi nội dung là dữ liệu thử.
import { createRequire } from "node:module";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { ROOT } from "./environment.js";

type Zip = { file(name: string, data: string): Zip; generateAsync(options: { type: "nodebuffer"; compression: "DEFLATE" }): Promise<Buffer> };
// JSZip của apps/api: cùng thư viện máy chủ dùng để đọc lại file .docx.
const JSZip = createRequire(join(ROOT, "apps/api/package.json"))("jszip") as new () => Zip;

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Một file gửi qua ô chọn file của trình duyệt (setInputFiles). */
export type UploadFile = { name: string; mimeType: string; buffer: Buffer };
export type SyllabusCourse = { code: string; name: string };
/** withCode: false bỏ dòng "Mã học phần" (máy chủ lấy mã từ tên file); extra: một chuẩn đầu ra kỹ năng nữa (bản cập nhật). */
export type SyllabusOptions = { withCode?: boolean; extra?: string };

type Block = { kind: "title" | "heading" | "line"; text: string } | { kind: "table"; rows: string[][] };

function blocks(course: SyllabusCourse, options: SyllabusOptions): Block[] {
  const skills = [
    ["CLO2", "Kỹ năng", "Phân tích yêu cầu và thiết kế giải pháp phù hợp bằng các công cụ phổ biến trong ngành."],
    ["CLO3", "Kỹ năng", "Lập trình Python, dùng Git để quản lý mã nguồn và viết báo cáo kỹ thuật cho đồ án nhỏ."],
    ...(options.extra ? [["CLO4", "Kỹ năng", options.extra]] : []),
  ];
  return [
    { kind: "title", text: "ĐỀ CƯƠNG CHI TIẾT HỌC PHẦN" },
    { kind: "line", text: "Tài liệu giả lập dùng cho kiểm thử tự động EduPath AI." },
    { kind: "heading", text: "1. Thông tin chung về học phần" },
    { kind: "line", text: `Tên học phần (tiếng Việt): ${course.name}` },
    ...(options.withCode === false ? [] : [{ kind: "line", text: `Mã học phần: ${course.code}` } as Block]),
    { kind: "line", text: "Số tín chỉ: 3 (2 lý thuyết, 1 thực hành)" },
    { kind: "heading", text: "2. Mục tiêu và chuẩn đầu ra của học phần" },
    { kind: "line", text: `Học phần giúp sinh viên nắm vững nền tảng của học phần ${course.name} và vận dụng vào các bài toán thực tế của ngành.` },
    { kind: "table", rows: [
      ["CLO", "Loại", "Chuẩn đầu ra"],
      ["CLO1", "Kiến thức", `Trình bày được các khái niệm, mô hình và quy trình cốt lõi của học phần ${course.name}.`],
      ...skills,
      [`CLO${skills.length + 2}`, "Mức độ tự chủ và trách nhiệm", "Chủ động làm việc nhóm, tôn trọng bản quyền và chịu trách nhiệm với kết quả của mình."],
    ] },
    { kind: "heading", text: "3. Mô tả vắn tắt nội dung học phần" },
    { kind: "line", text: "Học phần gồm phần lý thuyết về mô hình và phương pháp, phần thực hành trên máy tính và một đồ án nhỏ theo nhóm." },
    { kind: "heading", text: "4. Phương pháp giảng dạy" },
    { kind: "line", text: "Thuyết giảng, thảo luận nhóm, thực hành có hướng dẫn và báo cáo đồ án." },
    { kind: "heading", text: "5. Nội dung chi tiết" },
    { kind: "line", text: "Chương 1. Tổng quan. Chương 2. Mô hình và công cụ. Chương 3. Thực hành. Chương 4. Đồ án học phần." },
  ];
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ------------------------------------------------------------------ Word */

const run = (text: string, bold: boolean) => `<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${escape(text)}</w:t></w:r>`;
const paragraph = (text: string, bold = false) => `<w:p>${run(text, bold)}</w:p>`;
const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
const WIDTHS = [1200, 2600, 5800];
function wordTable(rows: string[][]): string {
  const props = `<w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders></w:tblPr>`;
  const grid = `<w:tblGrid>${WIDTHS.map((width) => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>`;
  const body = rows.map((row, index) => `<w:tr>${row.map((cell, column) =>
    `<w:tc><w:tcPr><w:tcW w:w="${WIDTHS[column] ?? 2000}" w:type="dxa"/></w:tcPr>${paragraph(cell, index === 0)}</w:tc>`).join("")}</w:tr>`).join("");
  return `<w:tbl>${props}${grid}${body}</w:tbl>`;
}

/** Đề cương dạng Word (.docx): [Content_Types].xml, _rels/.rels và word/document.xml. */
export async function syllabusDocx(fileName: string, course: SyllabusCourse, options: SyllabusOptions = {}): Promise<UploadFile> {
  const body = blocks(course, options).map((block) => block.kind === "table" ? wordTable(block.rows)
    : paragraph(block.text, block.kind !== "line")).join("");
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return { name: fileName, mimeType: DOCX_TYPE, buffer: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }) };
}

/* ------------------------------------------------------------------ PDF */

function html(course: SyllabusCourse, options: SyllabusOptions): string {
  const parts = blocks(course, options).map((block) => {
    if (block.kind === "table") {
      return `<table>${block.rows.map((row, index) => `<tr>${row.map((cell) => index === 0 ? `<th>${escape(cell)}</th>` : `<td>${escape(cell)}</td>`).join("")}</tr>`).join("")}</table>`;
    }
    return block.kind === "title" ? `<h1>${escape(block.text)}</h1>` : block.kind === "heading" ? `<h2>${escape(block.text)}</h2>` : `<p>${escape(block.text)}</p>`;
  });
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>
body{font-family:Arial,"Segoe UI",sans-serif;font-size:12pt;margin:0}h1{font-size:16pt;text-align:center}h2{font-size:13pt;margin:14pt 0 4pt}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #444;padding:4pt;vertical-align:top;text-align:left}
</style></head><body>${parts.join("")}</body></html>`;
}

/** Đề cương dạng PDF có lớp chữ, in bằng Chromium của phiên kiểm thử (chỉ chạy trên Chromium). */
export async function syllabusPdf(page: Page, fileName: string, course: SyllabusCourse, options: SyllabusOptions = {}): Promise<UploadFile> {
  const printer = await page.context().newPage();
  try {
    await printer.setContent(html(course, options));
    const buffer = await printer.pdf({ format: "A4", margin: { top: "2cm", bottom: "2cm", left: "2cm", right: "2cm" } });
    return { name: fileName, mimeType: "application/pdf", buffer };
  } finally {
    await printer.close();
  }
}

/** Một file không phải Word hay PDF (máy chủ chỉ nhận .docx và .pdf). */
export const textFile = (fileName: string): UploadFile =>
  ({ name: fileName, mimeType: "text/plain", buffer: Buffer.from("Ghi chú kiểm thử: file văn bản thường, không phải đề cương chi tiết.\n", "utf8") });

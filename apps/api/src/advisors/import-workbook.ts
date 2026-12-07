// The advisor workbook as a file (.xlsx): its visible sheets read into cell texts, and the template "Tải file mẫu".
import { CurriculumError } from "../curricula/model.js";
import { checkArchive } from "../curricula/parser.js";
import {
  findHeader, HEADER_SEARCH_ROWS, MAX_COLUMNS, MAX_ROWS, readAdvisorSheets, TEMPLATE_EXAMPLE, type AdvisorSheet, type CellIssue, type SheetGrid,
} from "./import-sheets.js";
import { AdvisorError } from "./model.js";

/** "03/11/2026" for a date cell (exceljs gives Excel's dates at midnight UTC). */
const dateText = (date: Date) => `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;

/**
 * A cell as the text it shows (rich text, hyperlinks, formula results, a number's leading zeros), like the CTĐT reader,
 * and what makes it unreadable as typed text: a date, a formula Excel never computed, an error (CellIssue).
 */
function readCell(cell: import("exceljs").Cell): { text: string; issue?: CellIssue } {
  const v = cell.value;
  if (v === null || v === undefined) return { text: "" };
  if (typeof v === "number") {
    // MGV is a number cell; a format of zeros ("0000000000") shows its leading zeros.
    const format = typeof cell.numFmt === "string" ? cell.numFmt : "";
    return { text: Number.isInteger(v) && /^0+$/.test(format) ? String(v).padStart(format.length, "0") : String(v) };
  }
  if (typeof v === "object") {
    if (v instanceof Date) return { text: v.toISOString().slice(0, 10), issue: { kind: "date", detail: dateText(v) } };
    if ("error" in v) return { text: "", issue: { kind: "error", detail: String(v.error) } };
    if ("formula" in v || "sharedFormula" in v) {
      const result = (v as { result?: unknown }).result;
      if (result === undefined || result === null) return { text: "", issue: { kind: "formula" } };
      if (typeof result === "object" && "error" in (result as object)) return { text: "", issue: { kind: "error", detail: String((result as { error: unknown }).error) } };
      if (result instanceof Date) return { text: result.toISOString().slice(0, 10), issue: { kind: "date", detail: dateText(result) } };
      return { text: String(result) };
    }
    if ("richText" in v) return { text: v.richText.map((part) => part.text).join("") };
    if ("text" in v) return { text: String((v as { text: unknown }).text ?? "") };
  }
  return { text: String(v) };
}

/** The first bytes of an OLE file: an Excel 97–2003 workbook (.xls), or an .xlsx saved with a password (encrypted). */
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/**
 * Reads the Khoa's workbook (.xlsx): its visible sheets with a list (readAdvisorSheets). Hidden sheets are never read. Only
 * rows with a value are read (borders drawn ahead of time far below the table are no rows), at most MAX_ROWS below the
 * header of a sheet; the hidden rows and the cells holding a date, a formula without a value or an error go with the grid.
 */
export async function readAdvisorWorkbook(buffer: Buffer): Promise<AdvisorSheet> {
  if (buffer.subarray(0, OLE.length).equals(OLE)) throw new AdvisorError("legacy_workbook", 400);
  try { checkArchive(buffer); } catch (error) {
    if (error instanceof CurriculumError) throw new AdvisorError(error.code === "workbook_too_large" ? "workbook_too_large" : "invalid_workbook", 400);
    throw error;
  }
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(buffer as never); } catch { throw new AdvisorError("invalid_workbook", 400); }
  // A zip without a sheet (a Word document renamed .xlsx) is no workbook.
  if (!workbook.worksheets.length) throw new AdvisorError("invalid_workbook", 400);
  // Not even the first rows of a hidden sheet are looked at: the Khoa's own file hides one about students there.
  const visible = workbook.worksheets.filter((sheet) => !sheet.state || sheet.state === "visible");
  const hiddenSheets = workbook.worksheets.filter((sheet) => !visible.includes(sheet)).map((sheet) => sheet.name);
  if (!visible.length) {
    throw new AdvisorError("empty_workbook", 400, { message: "Mọi trang tính của tệp đang ẩn nên không đọc được: hiện trang tính có danh sách (Unhide) rồi chọn lại tệp." });
  }
  if (visible.every((sheet) => !sheet.actualRowCount)) {
    throw new AdvisorError("empty_workbook", 400, { message: "Tệp Excel trống: các trang tính đang hiện không có dữ liệu. Hãy điền danh sách theo tệp mẫu (bấm Tải file mẫu) rồi chọn lại tệp." });
  }
  /** The rows with a value, up to the last one (or the first `rows`): their texts, the cells with an issue and the hidden rows. */
  const gridOf = (from: import("exceljs").Worksheet, rows = Infinity): SheetGrid => {
    const width = Math.min(Math.max(from.columnCount, 1), MAX_COLUMNS);
    const grid: string[][] = [];
    const issues = new Map<string, CellIssue>();
    const hiddenRows: number[] = [];
    for (let number = 1; number <= Math.min(from.rowCount, rows); number++) {
      const row = from.findRow(number);
      if (!row?.hasValues) continue;
      const cells: string[] = [];
      for (let column = 1; column <= width; column++) {
        const { text, issue } = readCell(row.getCell(column));
        cells.push(text);
        if (issue) issues.set(`${number - 1}:${column - 1}`, issue);
      }
      grid[number - 1] = cells;
      if (row.hidden) hiddenRows.push(number);
    }
    return { name: from.name, grid: Array.from(grid, (cells) => cells ?? []), issues, hiddenRows };
  };
  // A sheet without a list header (the template's Hướng dẫn) is passed over after its top rows, which still say, when no
  // sheet holds a list, how close one came (readAdvisorSheets).
  const sheets = visible.map((sheet) => {
    const top = gridOf(sheet, HEADER_SEARCH_ROWS);
    const header = findHeader(top.grid);
    if (!header) return top;
    const below = sheet.actualRowCount - top.grid.slice(0, header.row + 1).filter((cells) => cells.some(Boolean)).length;
    if (below > MAX_ROWS) {
      throw new AdvisorError("too_many_rows", 400, { message: `Trang "${sheet.name}" có ${below.toLocaleString("vi-VN")} dòng dữ liệu, nhiều hơn giới hạn `
        + `${MAX_ROWS.toLocaleString("vi-VN")} dòng của một lần import. Xóa các dòng thừa hoặc chia danh sách thành nhiều tệp rồi import lần lượt.` });
    }
    return gridOf(sheet);
  });
  return readAdvisorSheets(sheets, [], hiddenSheets.length ? [{ tone: "info", text: `Không đọc ${hiddenSheets.length} trang tính đang ẩn.` }] : [],
    { hiddenSheets });
}

/**
 * The template "Tải file mẫu": the Khoa's own layout (the title rows, then STT | MGV | CVHT | EMAIL | MÃ LỚP | GHI CHÚ),
 * one made-up row and a sheet of instructions. today names the school year (from August, the year that starts).
 */
export async function advisorTemplate(domain = "vlu.edu.vn", today = new Date()): Promise<Buffer> {
  const { default: ExcelJS } = await import("exceljs");
  const start = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(`CVHT ${start}-${start + 1}`);
  sheet.columns = [{ width: 6 }, { width: 14 }, { width: 28 }, { width: 32 }, { width: 40 }, { width: 34 }];
  sheet.getCell("A1").value = "TRƯỜNG ĐẠI HỌC VĂN LANG";
  sheet.getCell("A2").value = "KHOA CÔNG NGHỆ THÔNG TIN";
  sheet.mergeCells("A3:F3");
  sheet.getCell("A3").value = "DANH SÁCH CỐ VẤN HỌC TẬP";
  sheet.mergeCells("A4:F4");
  sheet.getCell("A4").value = `NĂM HỌC ${start} - ${start + 1}`;
  for (const ref of ["A1", "A2", "A4"]) sheet.getCell(ref).font = { bold: true };
  sheet.getCell("A3").font = { bold: true, size: 14 };
  for (const ref of ["A3", "A4"]) sheet.getCell(ref).alignment = { horizontal: "center" };
  sheet.getRow(5).values = ["STT", "MGV", "CVHT", "EMAIL", "MÃ LỚP", "GHI CHÚ"];
  sheet.getRow(5).font = { bold: true };
  sheet.getRow(5).alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(6).values = [1, 1234567890, TEMPLATE_EXAMPLE.name, `${TEMPLATE_EXAMPLE.local}@${domain}`, TEMPLATE_EXAMPLE.classes, TEMPLATE_EXAMPLE.note];
  for (const row of [5, 6]) {
    for (let column = 1; column <= 6; column++) {
      sheet.getCell(row, column).border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
    }
  }
  const help = workbook.addWorksheet("Hướng dẫn");
  help.getColumn(1).width = 120;
  for (const line of [
    "Mỗi dòng là một cố vấn học tập, hoặc một lớp của cố vấn: các dòng cùng EMAIL được gộp thành một cố vấn với mọi lớp của những dòng đó.",
    "Cột bắt buộc: CVHT (họ và tên), EMAIL và MÃ LỚP. MGV (mã giảng viên) và GHI CHÚ có thể để trống.",
    `EMAIL là email cán bộ của trường (@${domain}); cố vấn đăng nhập EduPath AI bằng tài khoản Microsoft của email này.`,
    "MÃ LỚP ghi đủ mã lớp của trường (ví dụ 71K29CNTT01; lớp của chương trình khác giữ số đầu của lớp, như 72K29CNTT01). Nhiều lớp trong một ô cách nhau bằng dấu phẩy, chấm phẩy hoặc xuống dòng; viết gọn 71K29CNTT01, 02, 03 cũng được.",
    "Nếu MÃ LỚP chỉ ghi tên lớp (CNTT01), thêm cột KHÓA (K29) trên cùng dòng: lớp được hiểu là 71K29CNTT01.",
    "Mỗi lớp chỉ có một cố vấn. Cố vấn đã có trong danh sách được cập nhật theo tệp; lớp ghi cho cố vấn khác sẽ chuyển sang người đó.",
    "Mọi trang tính đang hiện có dòng tiêu đề này đều được đọc và gộp lại; trang tính ẩn không được đọc. Các cột khác (SLSV, GHI CHÚ…) được bỏ qua.",
    "Tệp theo mẫu cũ (Họ và tên, Email, Mã giảng viên, Đơn vị, Lớp phụ trách) vẫn đọc được.",
    "Xóa dòng ví dụ trước khi import. Trước khi lưu, trang Danh sách cố vấn học tập cho xem trước từng cố vấn và lỗi nếu có.",
  ]) help.addRow([line]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

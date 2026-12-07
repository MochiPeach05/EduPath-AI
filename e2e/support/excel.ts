// Đọc file Excel mà trang quản trị tải về (AD-REPORT-03/05/07) bằng SheetJS, gói xlsx của apps/api, để kiểm tra tên các
// trang tính, dòng tiêu đề và dữ liệu.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ROOT } from "./environment.js";

const require = createRequire(join(ROOT, "apps/api/package.json"));
const XLSX = require("xlsx") as typeof import("xlsx");

/** Each sheet of the workbook by name, as rows of cell values (row 1 = the header row of the report sheets). */
export function readWorkbook(path: string): Map<string, unknown[][]> {
  const book = XLSX.read(readFileSync(path), { type: "buffer" });
  return new Map(book.SheetNames.map((name) => [name, XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name]!, { header: 1, blankrows: false })]));
}

/** The values of one column (found by its header) under the header row, as text. */
export function column(rows: unknown[][], header: string): string[] {
  const index = (rows[0] ?? []).indexOf(header);
  if (index < 0) throw new Error(`Không có cột "${header}" trong trang tính`);
  return rows.slice(1).map((row) => String(row[index] ?? "").trim());
}

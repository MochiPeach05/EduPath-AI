// Danh sách lớp (reviewer note 2026-11-14, user: "Quản lý sinh viên theo lớp của CVHT: Không được chỉ lấy sinh viên đã đăng
// nhập hệ thống. Cố vấn có thể import trước danh sách sinh viên đầy đủ của lớp, kể cả sinh viên chưa tạo tài khoản hoặc chưa
// đăng nhập."; migration 065). A cố vấn học tập imports the full list of a class they advise, an admin or Ban chủ nhiệm khoa
// the list of any class, before the students sign in; Quản lý sinh viên then lists every student of the class, those who
// never signed in marked "Chưa đăng nhập".
//
// The workbook is read here without the database. Every visible sheet whose header (in its top rows, under the title rows
// of the school's lists) names the MSSV and the name (one column, or Họ lót + Tên, also as a two-row header under a merged
// "Họ và tên") is read, also from a web page saved as .xls, as the school's system gives a class's list (roster-html.ts).
// The import is for the class chosen first (user 2026-12-12: "1 CVHT sẽ CV nhiều lớp -> nên cho họ chọn lớp muốn import
// trước rồi vào import"): every row goes to that class, and a row whose own Lớp column, or a Lớp học phần column holding a
// class code (the school's lists: 71K27CNTT01), names another class is refused, as is a list of another class. Only an
// import for no class (the API alone) takes each row's class from its columns (with Khóa for a class written short, as the
// advisor import). Only the MSSV, the name, the class and a school email are kept: every other column (ngày sinh, giới
// tính, điện thoại, địa chỉ…) is never read past its header. planRoster then
// says, from what the database holds (roster-repository.ts), what importing does to each student: add them to the class
// list, update their row (a new name or email, another class), nothing, or why they cannot be imported (a class the account
// does not advise, among others). The file is authoritative for the students it lists; the others stay in their class.
import { CurriculumError } from "../curricula/model.js";
import { checkArchive } from "../curricula/parser.js";
import { foldText } from "../admin/audit/record.js";
import { classCode, cohortCode, needsCohort, normalizeClassName } from "./class-code.js";
import { STUDENT_EMAIL_DOMAIN } from "./import.js";
import { AdvisorError, CLASS_PATTERN } from "./model.js";
import { readWebPage, SCIENTIFIC, type WebPage } from "./roster-html.js";
import { uniq } from "../text.js";

type Field = "studentCode" | "name" | "lastName" | "firstName" | "section" | "className" | "cohort" | "email" | "note";
// Header names, folded (lower case, no diacritics, punctuation as spaces), checked in this order. "prefix" matches the name
// or the name and more words ("Email sinh viên", "Họ và tên SV"); "exact" only the name itself, for the short ones: "Họ"
// alone is the family name and "Tên" alone the given name (so "Tên lớp" stays the class), "Khóa" the cohort. "Khoa" (the
// faculty) folds as "Khóa" does: a cell that is no cohort ("Công nghệ thông tin") is passed over (cohortCode).
const HEADERS: readonly (readonly [Field, readonly string[], "exact" | "prefix"])[] = [
  ["studentCode", ["mssv", "ma sv", "ma so sv", "ma sinh vien", "ma so sinh vien", "msv", "student id"], "prefix"],
  ["email", ["email", "e mail", "mail", "dia chi email", "thu dien tu", "hop thu"], "prefix"],
  // Read for its class code only (the school's list of a class); a course's class (231_71ITSE30903_01) is passed over.
  ["section", ["lop hoc phan", "ma lop hoc phan"], "prefix"],
  ["className", ["lop", "ma lop", "ten lop", "lop sinh hoat", "lop chu nhiem", "lop quan ly", "lop hanh chinh", "class"], "prefix"],
  ["cohort", ["khoa", "khoa hoc", "nien khoa"], "exact"],
  ["lastName", ["ho lot", "ho dem", "ho va ten lot", "ho va ten dem", "ho va chu lot", "ho va dem", "ho"], "exact"],
  ["name", ["ho va ten", "ho ten", "ten sinh vien", "sinh vien", "full name", "name"], "prefix"],
  ["firstName", ["ten"], "exact"],
  ["note", ["ghi chu"], "prefix"],
];
// Columns that would otherwise pass for one above and are never read: a group (Nhóm) and an email that is not the
// student's school mailbox.
const IGNORED = ["stt", "so tt", "nhom", "email phu huynh", "email ca nhan", "email rieng", "email khac", "mail phu huynh", "mail ca nhan"];
const COLUMN_NAMES: Record<Field, string> = {
  studentCode: "MSSV", name: "Họ và tên", lastName: "Họ lót", firstName: "Tên", section: "Lớp học phần", className: "Lớp", cohort: "Khóa", email: "Email",
  note: "Ghi chú",
};
/** A class code in full (71K27CNTT01), as a Lớp học phần holding a class writes it. */
const FULL_CLASS = /^\d+K\d{2,3}[A-Z]+\d+$/;
/** An MSSV Excel rounded from its scientific notation (2.3748E+12 → 2374800000000): long, its last six digits zeros. */
const ROUNDED_CODE = /^\d{6,}0{6}$/;
/** Rows of one sheet below its header: a class list has some tens, a list of every class of a cohort a few thousand. */
const MAX_ROWS = 3000;
const MAX_COLUMNS = 40;
const HEADER_SEARCH_ROWS = 20;
/**
 * An MSSV as the sign-in reads it from the Microsoft display name into student_profiles.student_code (migrations 044, 045):
 * 8 to 32 digits (2374802010078), or for K26 three digits, two letters and five digits (207CT12345), upper case. Only
 * such a code can ever meet a student's account.
 */
export const STUDENT_CODE = /^(?:\d{8,32}|\d{3}[A-Z]{2}\d{5})$/;
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
/** The example row of the template ("Tải tệp mẫu"): refused if left in the file. */
export const EXAMPLE_STUDENT_CODE = "2374802019999";

const fold = (text: string) => foldText(text).replace(/[^a-z0-9]+/g, " ").trim();
/** The refusal of a tệp that holds no class list to read, with its reason as the dialog shows it (advisor-admin.ts). */
const emptyList = (message: string) => new AdvisorError("empty_workbook", 400, { message });

/** The field of a header cell, or null (STT, ngày sinh, giới tính, điện thoại, any other column). */
export function rosterHeaderField(text: string): Field | null {
  const folded = fold(text);
  if (!folded) return null;
  const starts = (name: string) => folded === name || folded.startsWith(`${name} `);
  if (IGNORED.some(starts)) return null;
  for (const [field, names, match] of HEADERS) {
    if (names.some((name) => (match === "exact" ? folded === name : starts(name)))) return field;
  }
  return null;
}

/** "2374 8020 10078" → "2374802010078": spaces gone, upper case. */
export const cleanStudentCode = (text: string) => text.replace(/\s+/g, "").toUpperCase();
const cleanLine = (text: string) => text.replace(/\s+/g, " ").trim();
const cleanEmail = (text: string) => text.trim().replace(/^mailto:/i, "").replace(/^<|>$/g, "").trim().toLowerCase();
const digits = (text: string) => text.replace(/\D/g, "").length;

/** "NGUYỄN VĂN AN" → "Nguyễn Văn An" (lists typed in capitals); a name written in mixed case stays as it is. */
export function nameCase(name: string): string {
  const upper = name.toLocaleUpperCase("vi-VN");
  if (name !== upper || upper === name.toLocaleLowerCase("vi-VN")) return name;
  return name.toLocaleLowerCase("vi-VN").split(" ").map((word) => word.charAt(0).toLocaleUpperCase("vi-VN") + word.slice(1)).join(" ");
}

/** "K29" from a class code ("71K29CNTT01"), null without one. */
export const cohortOfClass = (className: string) => /K\d{2,3}/.exec(className)?.[0] ?? null;

/**
 * The cohort an MSSV belongs to by its first two digits, the year the student started (2374802010078: 2023, K29; K26
 * codes such as 207CT12345: 2020, K26), as the profile's cohort_year is the cohort + 1994; null when it does not start so.
 */
export function cohortOfStudentCode(code: string): string | null {
  const year = /^(\d{2})/.exec(code)?.[1];
  if (!year) return null;
  const cohort = Number(year) + 6;
  return cohort >= 20 && cohort <= 99 ? `K${cohort}` : null;
}

/** The MSSV a school mailbox ends its name with ("an.2374802010078@vanlanguni.vn" → 2374802010078), null otherwise. */
const codeInEmail = (email: string) => /(?:^|[._-])(\d{8,})@/.exec(email)?.[1] ?? null;

/** A line of the preview about the workbook: the sheets read, the rows passed over. */
export type RosterNote = { text: string; tone: "info" | "warn" };
/** One student of the workbook before the database is asked (its problems and warnings are the file's own). */
export type RosterSheetStudent = {
  /** Excel rows it was read from, of the first sheet that lists it; sheet names that sheet when several were read. */
  rows: number[];
  sheet?: string;
  studentCode: string;
  name: string;
  /** The canonical class code (class-code.ts); "" when the row has none. */
  className: string;
  /** The school email to store, null when the row has none that can be kept (the warnings say why). */
  email: string | null;
  problems: string[];
  warnings: string[];
};
export type RosterSheet = { rows: number; items: RosterSheetStudent[]; fileProblems: string[]; notes: RosterNote[]; sheets: string[] };
/** A sheet as cell texts (grid[0] is Excel row 1). */
export type RosterGrid = { name: string; grid: readonly (readonly string[])[] };

type Header = { row: number; dataRow: number; columns: Map<Field, number> };
type Line = {
  sheet: number; row: number; rawCode: string; studentCode: string; name: string; nameColumns: string;
  /** The class as the row writes it, its canonical code ("" when the row names none) and the column it is in. */
  rawClass: string; fileClass: string; classColumn: string;
  /** The class the row is imported into: the chosen one, else fileClass. */
  className: string;
  rawEmail: string; example: boolean;
};

const fieldsOf = (cells: readonly string[]) => cells.map((text, column) => ({ field: rosterHeaderField(text), column }))
  .filter((cell): cell is { field: Field; column: number } => cell.field !== null);

/**
 * The header: the first of the top rows with an MSSV column and a name column (Họ và tên, or Tên with or without Họ lót).
 * A row right under it naming Họ lót and Tên (a merged "Họ và tên" above two columns) completes it.
 */
function findHeader(grid: RosterGrid["grid"]): Header | null {
  for (let row = 0; row < Math.min(HEADER_SEARCH_ROWS, grid.length); row++) {
    const cells = fieldsOf(grid[row] ?? []);
    const has = (field: Field) => cells.some((cell) => cell.field === field);
    if (!has("studentCode") || !(has("name") || has("firstName") || has("lastName"))) continue;
    const columns = new Map<Field, number>();
    for (const cell of cells) if (!columns.has(cell.field)) columns.set(cell.field, cell.column);
    let dataRow = row + 1;
    const below = fieldsOf(grid[row + 1] ?? []).filter((cell) => cell.field === "lastName" || cell.field === "firstName");
    const codeBelow = (grid[row + 1] ?? [])[columns.get("studentCode")!] ?? "";
    if (below.length && digits(codeBelow) < 4) {
      for (const cell of below) columns.set(cell.field, cell.column);
      dataRow = row + 2;
    }
    // A name in two columns (Họ lót, Tên) wins over a "Họ và tên" written above them.
    if (columns.has("firstName") && columns.has("lastName")) columns.delete("name");
    return { row, dataRow, columns };
  }
  return null;
}

/**
 * The data rows under the header, blank ones left out, and how many rows of the list's footer were passed over;
 * defaultClass, the class chosen for the import, is the class of every row (readRosterSheets checks the class the row
 * names against it); without one, each row's own class.
 */
function readLines(grid: RosterGrid["grid"], header: Header, sheet: number, defaultClass: string | null): { lines: Line[]; footer: number[] } {
  const read = (cells: readonly string[], field: Field) => {
    const column = header.columns.get(field);
    return column === undefined ? "" : cells[column] ?? "";
  };
  const nameColumns = header.columns.has("name") ? COLUMN_NAMES.name
    : [header.columns.has("lastName") ? COLUMN_NAMES.lastName : "", COLUMN_NAMES.firstName].filter(Boolean).join(", ");
  const lines: Line[] = [];
  for (let row = header.dataRow; row < grid.length; row++) {
    const cells = grid[row] ?? [];
    const rawCode = cleanLine(read(cells, "studentCode"));
    const name = cleanLine(header.columns.has("name") ? read(cells, "name") : `${read(cells, "lastName")} ${read(cells, "firstName")}`);
    const written = cleanLine(read(cells, "className"));
    const rawEmail = cleanLine(read(cells, "email"));
    if (!rawCode && !name && !written && !rawEmail) continue;
    const studentCode = cleanStudentCode(rawCode);
    // A class written short (CNTT01) is of the Khóa column's cohort, else of the chosen class's.
    const cohort = cohortCode(read(cells, "cohort")) ?? (defaultClass ? cohortOfClass(defaultClass) : null);
    const section = written ? "" : cleanLine(read(cells, "section"));
    const sectionClass = section ? classCode(normalizeClassName(section), cohort) : "";
    const rawClass = written || (FULL_CLASS.test(sectionClass) ? section : "");
    let fileClass = written ? classCode(normalizeClassName(written), cohort) : rawClass ? sectionClass : "";
    // A class written without its prefix (CNTT01, K29CNTT01) is the chosen class of another program too (72K29CNTT01).
    const unprefixed = (code: string) => code.replace(/^\d+(?=K\d)/, "");
    if (defaultClass && written && !/^\d/.test(normalizeClassName(written)) && unprefixed(fileClass) === unprefixed(defaultClass)) fileClass = defaultClass;
    const classColumn = written ? COLUMN_NAMES.className : COLUMN_NAMES.section;
    const example = studentCode === EXAMPLE_STUDENT_CODE || fold(read(cells, "note")).includes("dong vi du");
    lines.push({
      sheet, row: row + 1, rawCode, studentCode, name: nameCase(name), nameColumns, rawClass, fileClass, classColumn, className: defaultClass ?? fileClass,
      rawEmail, example,
    });
  }
  // The rows after the last student that have no MSSV (a total, the signatures, the date) are the list's footer.
  let last = -1;
  lines.forEach((line, index) => { if (STUDENT_CODE.test(line.studentCode)) last = index; });
  const footer = (line: Line, index: number) => index > last && digits(line.rawCode) < 4;
  return { lines: lines.filter((line, index) => !footer(line, index)), footer: lines.filter(footer).map((line) => line.row) };
}

/**
 * Reads the sheets of a class list, in the workbook's order: every sheet with a header (findHeader), the rows of one MSSV
 * in all of them being one student. defaultClass (a canonical class code) is the class of the rows without one. A
 * workbook without such a sheet is refused (missing_roster_columns), one without data rows in them too (empty_workbook).
 */
export function readRosterSheets(sheets: readonly RosterGrid[], defaultClass: string | null = null, notes: RosterNote[] = []): RosterSheet {
  const read: { name: string; lines: Line[]; header: Header; footer: number[] }[] = [];
  for (const sheet of sheets) {
    const header = findHeader(sheet.grid);
    if (!header) continue;
    read.push({ name: sheet.name, header, ...readLines(sheet.grid, header, read.length, defaultClass) });
  }
  if (!read.length) throw new AdvisorError("missing_roster_columns", 400);
  const lines = read.flatMap((sheet) => sheet.lines);
  if (!lines.length) throw emptyList("Tệp Excel chưa có sinh viên nào dưới dòng tiêu đề (MSSV, Họ và tên). Điền danh sách theo tệp mẫu rồi chọn lại tệp.");
  const several = read.length > 1;
  const where = (sources: readonly { sheet: number; row: number }[]) => {
    const bySheet = new Map<number, number[]>();
    for (const source of [...sources].sort((a, b) => a.sheet - b.sheet || a.row - b.row)) bySheet.set(source.sheet, [...(bySheet.get(source.sheet) ?? []), source.row]);
    return [...bySheet].map(([sheet, rows]) => `${several ? `trang "${read[sheet]!.name}" ` : ""}dòng ${uniq(rows).join(", ")}`).join("; ");
  };
  const at = (line: Line) => `${several ? `Trang "${read[line.sheet]!.name}" dòng` : "Dòng"} ${line.row}`;

  // Each line on its own: the file's own problems and warnings.
  type Checked = { line: Line; problems: string[]; warnings: string[]; email: string | null };
  const checked: Checked[] = lines.map((line) => {
    const problems: string[] = [];
    const warnings: string[] = [];
    if (line.example) problems.push(`${at(line)}: dòng ví dụ của tệp mẫu; xóa dòng này trước khi import.`);
    if (!line.rawCode) problems.push(`${at(line)}, cột MSSV: thiếu MSSV.`);
    else if (SCIENTIFIC.test(line.studentCode)) problems.push(`${at(line)}, cột MSSV: “${line.rawCode}” là MSSV đã bị Excel đổi sang dạng số mũ nên mất các chữ số cuối.`);
    else if (!STUDENT_CODE.test(line.studentCode)) problems.push(`${at(line)}, cột MSSV: “${line.rawCode}” không phải MSSV hợp lệ.`);
    else if (ROUNDED_CODE.test(line.studentCode)) {
      problems.push(`${at(line)}, cột MSSV: ${line.studentCode} là MSSV đã bị Excel làm tròn từ dạng số mũ (các chữ số cuối đều là 0), không phải MSSV thật.`);
    }
    if (!line.name) problems.push(`${at(line)}, cột ${line.nameColumns}: thiếu họ và tên.`);
    else if (line.name.length > 200) problems.push(`${at(line)}, cột ${line.nameColumns}: họ và tên dài quá 200 ký tự.`);
    const named = line.rawClass ? line.fileClass : "";
    if (!line.className) problems.push(`${at(line)}, cột Lớp: thiếu lớp.`);
    else if (named && !CLASS_PATTERN.test(named)) problems.push(`${at(line)}, cột ${line.classColumn}: “${line.rawClass}” không phải mã lớp hợp lệ (ví dụ 71K29CNTT01).`);
    else if (named && needsCohort(named)) {
      problems.push(`${at(line)}, cột Lớp: lớp ${named} chưa ghi khóa; ghi đủ mã lớp (như 71K29CNTT01) hoặc thêm cột Khóa (như K29).`);
    } else if (named && named !== line.className) {
      problems.push(`${at(line)}, cột ${line.classColumn}: sinh viên thuộc lớp ${named}, không phải lớp ${line.className} đang import.`);
    } else if (STUDENT_CODE.test(line.studentCode)) {
      const fromCode = cohortOfStudentCode(line.studentCode);
      const fromClass = cohortOfClass(line.className);
      if (fromCode && fromClass && fromCode !== fromClass) {
        warnings.push(`${at(line)}: MSSV ${line.studentCode} là của khóa ${fromCode}, còn lớp ${line.className} thuộc khóa ${fromClass}; kiểm tra lại lớp của sinh viên.`);
      }
    }
    let email: string | null = null;
    if (line.rawEmail) {
      const value = cleanEmail(line.rawEmail);
      const inEmail = codeInEmail(value);
      if (!EMAIL.test(value) || value.length > 320) warnings.push(`${at(line)}, cột Email: “${line.rawEmail}” không phải email hợp lệ nên không được lưu.`);
      else if (value.slice(value.lastIndexOf("@") + 1) !== STUDENT_EMAIL_DOMAIN) {
        warnings.push(`${at(line)}, cột Email: ${value} không phải email sinh viên của trường (@${STUDENT_EMAIL_DOMAIN}) nên không được lưu.`);
      } else if (inEmail && STUDENT_CODE.test(line.studentCode) && inEmail !== line.studentCode) {
        warnings.push(`${at(line)}, cột Email: ${value} ghi MSSV ${inEmail}, khác MSSV ${line.studentCode}, nên không được lưu.`);
      } else email = value;
    }
    return { line, problems, warnings, email };
  });

  // One email for two MSSVs of the file: kept for neither.
  const emailRows = new Map<string, { codes: Set<string>; sources: { sheet: number; row: number }[] }>();
  for (const item of checked) {
    if (!item.email) continue;
    const seen = emailRows.get(item.email) ?? { codes: new Set<string>(), sources: [] };
    seen.codes.add(item.line.studentCode);
    seen.sources.push({ sheet: item.line.sheet, row: item.line.row });
    emailRows.set(item.email, seen);
  }
  for (const item of checked) {
    const seen = item.email ? emailRows.get(item.email) : undefined;
    if (!seen || seen.codes.size < 2) continue;
    item.warnings.push(`${at(item.line)}, cột Email: ${item.email} có ở nhiều sinh viên trong tệp (${where(seen.sources)}) nên không được lưu.`);
    item.email = null;
  }

  // The rows of one valid MSSV are one student: the same details on each row are one student read twice; different ones
  // leave the file unclear, and that student is not imported until it says which is right.
  const groups: Checked[][] = [];
  const byCode = new Map<string, Checked[]>();
  for (const item of checked) {
    if (!STUDENT_CODE.test(item.line.studentCode)) { groups.push([item]); continue; }
    const group = byCode.get(item.line.studentCode);
    if (group) { group.push(item); continue; }
    const fresh = [item];
    byCode.set(item.line.studentCode, fresh);
    groups.push(fresh);
  }
  const items = groups.map((group): RosterSheetStudent => {
    const first = group[0]!;
    const sheet = Math.min(...group.map((item) => item.line.sheet));
    const problems = uniq(group.flatMap((item) => item.problems));
    const warnings = uniq(group.flatMap((item) => item.warnings));
    if (group.length > 1) {
      const sources = group.map((item) => ({ sheet: item.line.sheet, row: item.line.row }));
      const differs = (value: (item: Checked) => string) => new Set(group.map(value)).size > 1;
      if (differs((item) => item.line.name) || differs((item) => item.line.className) || differs((item) => item.email ?? "")) {
        problems.push(`MSSV ${first.line.studentCode} có ở nhiều dòng với thông tin khác nhau (${where(sources)}); giữ lại một dòng đúng.`);
      } else {
        warnings.push(`MSSV ${first.line.studentCode} lặp lại ở ${where(sources)}; sinh viên chỉ được nhập một lần.`);
      }
    }
    return {
      rows: uniq(group.filter((item) => item.line.sheet === sheet).map((item) => item.line.row)),
      studentCode: first.line.studentCode, name: first.line.name, className: first.line.className, email: first.email, problems, warnings,
      ...(sheet > 0 ? { sheet: read[sheet]!.name } : {}),
    };
  });

  const said: RosterNote[] = [];
  if (read.some((sheet) => sheet.name)) {
    said.push({ tone: "info", text: several
      ? `Đọc ${read.length} trang tính: ${read.map((sheet) => `"${sheet.name}" (${sheet.lines.length} dòng)`).join(", ")}. Cột Dòng theo trang "${read[0]!.name}".`
      : `Đọc trang tính "${read[0]!.name}".` });
  }
  // The rows passed over as the footer are named, so a student left without an MSSV at the end of the list is seen.
  const footer = read.flatMap((sheet, index) => sheet.footer.map((row) => ({ sheet: index, row })));
  if (footer.length) {
    said.push({ tone: "warn", text: `Bỏ qua ${footer.length} dòng cuối danh sách không có MSSV (${where(footer)}): dòng tổng, chữ ký, ngày tháng. Nếu có sinh viên ở đó, ghi MSSV rồi chọn lại tệp.` });
  }
  const noClassColumn = read.filter((sheet) => !sheet.header.columns.has("className") && sheet.lines.every((line) => !line.rawClass));
  if (noClassColumn.length && defaultClass) {
    said.push({ tone: "info", text: `${several ? `Trang ${noClassColumn.map((sheet) => `"${sheet.name}"`).join(", ")} không` : "Tệp không"} có cột Lớp: sinh viên được nhập vào lớp ${defaultClass}.` });
  }
  const scientific = lines.filter((line) => SCIENTIFIC.test(line.studentCode) || ROUNDED_CODE.test(line.studentCode)).length;
  if (scientific) {
    said.push({ tone: "warn", text: `${scientific} dòng có MSSV đã bị Excel đổi sang dạng số mũ (như 2,37E+12) hoặc làm tròn nên mất số thật và không import được. `
      + "Hãy chọn thẳng tệp tải từ hệ thống của trường (chưa mở rồi lưu lại bằng Excel), hoặc định dạng cột MSSV là Text rồi gõ lại MSSV." });
  }
  // A list of another class than the one chosen: said once for the whole tệp.
  const fileProblems: string[] = [];
  const named = lines.filter((line) => line.rawClass && CLASS_PATTERN.test(line.fileClass) && !needsCohort(line.fileClass));
  const others = uniq(named.map((line) => line.fileClass).filter((name) => name !== defaultClass));
  if (defaultClass && others.length && named.every((line) => line.fileClass !== defaultClass)) {
    fileProblems.push(`Tệp là danh sách lớp ${others.join(", ")}, không phải lớp ${defaultClass} bạn đã chọn. Chọn lại lớp ở bước 1, hoặc chọn tệp danh sách của lớp ${defaultClass}.`);
  }
  return { rows: lines.length, items, fileProblems, notes: [...said, ...notes], sheets: read.map((sheet) => sheet.name).filter(Boolean) };
}

/** A cell as the text it shows (rich text, hyperlinks, formula results, a number's leading zeros), as the advisor import. */
function cellText(cell: import("exceljs").Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    // An MSSV typed as a number keeps all its digits (String never writes 2.3748E+12 below 10^21); a format of zeros
    // ("0000000000") shows its leading zeros.
    const format = typeof cell.numFmt === "string" ? cell.numFmt : "";
    return Number.isInteger(v) && /^0+$/.test(format) ? String(v).padStart(format.length, "0") : String(v);
  }
  if (typeof v === "object") {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ("error" in v) return "";
    if ("formula" in v || "sharedFormula" in v) {
      const result = (v as { result?: unknown }).result;
      return result === undefined || result === null || (typeof result === "object" && "error" in (result as object)) ? "" : String(result);
    }
    if ("richText" in v) return v.richText.map((part) => part.text).join("");
    if ("text" in v) return String((v as { text: unknown }).text ?? "");
  }
  return String(v);
}

/** The first bytes of an OLE file: an Excel 97–2003 workbook (.xls), or an .xlsx saved with a password. */
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/**
 * Why the main tệp of an Excel "Web Page" holds no list, and which tệp to choose instead: the sheet001.htm of the folder
 * beside it, as the frameset names them (user 2026-12-13: the lists the Khoa keeps are so); null when it names none.
 */
function framesetMessage(sheets: readonly string[]): string | null {
  const [first] = sheets;
  if (!first) return null;
  const folder = first.includes("/") ? first.slice(0, first.lastIndexOf("/")) : "";
  const names = uniq(sheets.map((path) => path.slice(path.lastIndexOf("/") + 1)));
  const where = folder ? `thư mục “${folder}” nằm cạnh tệp này` : "thư mục nằm cạnh tệp này (tên tệp .xls thêm _files)";
  return `Tệp .xls này chỉ là phần khung Excel tạo ra khi lưu danh sách dạng trang web; danh sách nằm trong ${names.length > 1 ? `các tệp ${names.join(", ")}` : `tệp ${names[0]}`} ở ${where}. `
    + `Bấm chọn tệp lần nữa, mở ${folder ? `thư mục “${folder}”` : "thư mục đó"} rồi chọn tệp ${names[0]}${names.length > 1 ? " (hoặc tệp của trang có danh sách lớp)" : ""}.`;
}

/**
 * A class list the school's system gave as a web page (.xls, roster-html.ts), or a sheet of an Excel "Web Page" chosen
 * from its folder (sheet001.htm): its tables with a list header as the sheets of a workbook, below the header only the
 * columns of the list (as from an .xlsx). The main tệp of an Excel "Web Page" says which tệp of its folder to choose
 * (web_page_frameset); one that names none and a single-file web page hold no table to read (web_page_workbook says how
 * to get a readable tệp).
 */
function readRosterPage(page: WebPage, defaultClass: string | null): RosterSheet {
  const frameset = page.kind === "frameset" ? framesetMessage(page.sheets) : null;
  if (frameset) throw new AdvisorError("web_page_frameset", 400, { message: frameset });
  if (page.kind !== "tables") throw new AdvisorError("web_page_workbook", 400);
  if (!page.tables.length) throw emptyList("Tệp là trang web nhưng không có bảng danh sách nào. Chọn tệp danh sách lớp tải từ hệ thống của trường hoặc điền theo tệp mẫu.");
  const notes: RosterNote[] = [];
  const lists = page.tables.flatMap((table) => {
    const header = findHeader(table.grid);
    if (!header) return [];
    if (table.grid.length - header.dataRow > MAX_ROWS) {
      throw new AdvisorError("too_many_rows", 400, { message: `Tệp có hơn ${MAX_ROWS.toLocaleString("vi-VN")} dòng, nhiều hơn một danh sách lớp. Chia danh sách thành nhiều tệp rồi import lần lượt.` });
    }
    const columns = new Set(header.columns.values());
    const grid = table.grid.map((cells, row) => (row < header.dataRow ? cells : cells.map((text, column) => (columns.has(column) ? text : ""))));
    // Excel's own web page ends its table with an empty hidden row (the widths of its columns): only rows with a value count.
    const hiddenRows = table.hiddenRows.filter((row) => row > header.dataRow && grid[row - 1]?.some(Boolean));
    if (hiddenRows.length) {
      notes.push({ tone: "warn", text: `Tệp có ${hiddenRows.length} dòng đang ẩn (dòng ${hiddenRows.slice(0, 8).join(", ")}${hiddenRows.length > 8 ? "…" : ""}) vẫn được đọc; xóa các dòng đó nếu không phải sinh viên của lớp.` });
    }
    return [grid];
  });
  // A page of several lists names them as the sheets of a workbook would be.
  return readRosterSheets(lists.map((grid, index) => ({ name: lists.length > 1 ? `Bảng ${index + 1}` : "", grid })), defaultClass, notes);
}

/**
 * Reads a class list workbook (.xlsx), or the school's list as a web page (.xls, readRosterPage): its visible sheets with
 * a list header (readRosterSheets). Hidden sheets are never read, and of the others only the columns the list needs and
 * only the rows with a value (borders drawn far below the list are no rows). The refusals say why, as the advisor import
 * does (advisors/import.ts): an Excel 97–2003 workbook or a tệp with a password, a tệp whose sheets are all hidden or
 * empty, a list without students, too many rows.
 */
export async function readRosterWorkbook(buffer: Buffer, defaultClass: string | null = null): Promise<RosterSheet> {
  const page = readWebPage(buffer);
  if (page) return readRosterPage(page, defaultClass);
  if (buffer.subarray(0, OLE.length).equals(OLE)) throw new AdvisorError("legacy_workbook", 400);
  try { checkArchive(buffer); } catch (error) {
    if (error instanceof CurriculumError) throw new AdvisorError(error.code === "workbook_too_large" ? "workbook_too_large" : "invalid_workbook", 400);
    throw error;
  }
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(buffer as never); } catch { throw new AdvisorError("invalid_workbook", 400); }
  if (!workbook.worksheets.length) throw new AdvisorError("invalid_workbook", 400);
  const visible = workbook.worksheets.filter((sheet) => !sheet.state || sheet.state === "visible");
  const hidden = workbook.worksheets.length - visible.length;
  if (!visible.length) throw emptyList("Mọi trang tính của tệp đang ẩn nên không đọc được: hiện trang tính có danh sách (Unhide) rồi chọn lại tệp.");
  if (visible.every((sheet) => !sheet.actualRowCount)) {
    throw emptyList("Tệp Excel trống: các trang tính đang hiện không có dữ liệu. Hãy điền danh sách theo tệp mẫu (bấm Tải tệp mẫu) rồi chọn lại tệp.");
  }
  /** The rows with a value up to `rows` (grid[0] is Excel row 1), only the columns of `columns` when given, and the hidden rows. */
  const gridOf = (from: import("exceljs").Worksheet, rows: number, columns?: ReadonlySet<number>) => {
    const width = Math.min(Math.max(from.columnCount, 1), MAX_COLUMNS);
    const grid: string[][] = [];
    const hiddenRows: number[] = [];
    for (let number = 1; number <= Math.min(from.rowCount, rows); number++) {
      const row = from.findRow(number);
      if (!row?.hasValues) continue;
      const cells: string[] = [];
      for (let column = 1; column <= width; column++) cells.push(!columns || columns.has(column - 1) ? cellText(row.getCell(column)) : "");
      grid[number - 1] = cells;
      if (row.hidden) hiddenRows.push(number);
    }
    return { grid: Array.from(grid, (cells) => cells ?? []), hiddenRows };
  };
  const notes: RosterNote[] = [];
  const lists = visible.flatMap((sheet) => {
    const top = gridOf(sheet, HEADER_SEARCH_ROWS).grid;
    const header = findHeader(top);
    if (!header) return [];
    if (sheet.actualRowCount - header.dataRow > MAX_ROWS) {
      throw new AdvisorError("too_many_rows", 400, { message: `Trang "${sheet.name}" có hơn ${MAX_ROWS.toLocaleString("vi-VN")} dòng, nhiều hơn một danh sách lớp. Chia danh sách thành nhiều tệp rồi import lần lượt.` });
    }
    // Below the header, only the columns of the list are read: the others (ngày sinh, điện thoại…) never leave the file.
    const body = gridOf(sheet, Infinity, new Set(header.columns.values()));
    const hiddenRows = body.hiddenRows.filter((row) => row > header.dataRow);
    if (hiddenRows.length) {
      notes.push({ tone: "warn", text: `Trang "${sheet.name}" có ${hiddenRows.length} dòng đang ẩn (dòng ${hiddenRows.slice(0, 8).join(", ")}${hiddenRows.length > 8 ? "…" : ""}) vẫn được đọc; xóa các dòng đó nếu không phải sinh viên của lớp.` });
    }
    return [{ name: sheet.name, grid: [...top.slice(0, header.dataRow), ...body.grid.slice(header.dataRow)] }];
  });
  if (hidden) notes.push({ tone: "info", text: `Không đọc ${hidden} trang tính đang ẩn.` });
  return readRosterSheets(lists, defaultClass, notes);
}

/** The header of the school's class lists (user 2026-12-13: "Nó là STT Mã sinh viên Họ lót Tên Ngày sinh Lớp học phần"). */
export const ROSTER_TEMPLATE_HEADER = ["STT", "Mã sinh viên", "Họ lót", "Tên", "Ngày sinh", "Lớp học phần"] as const;

/**
 * The template "Tải tệp mẫu": the columns of the school's class lists, in their order and words (ROSTER_TEMPLATE_HEADER),
 * under title rows as the advisor import's, one made-up row (its class in Lớp học phần, as the school's lists write it)
 * and a sheet of instructions. It stays an .xlsx: a list typed into the school's own .xls (a web page) becomes, once saved
 * by Excel, a frameset and a folder that cannot be sent as one tệp. className: the class the import is for (the example
 * row and the title).
 */
export async function rosterTemplate(className: string | null = null): Promise<Buffer> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const example = className ?? "71K29CNTT01";
  const width = ROSTER_TEMPLATE_HEADER.length;
  const sheet = workbook.addWorksheet("Danh sách lớp");
  sheet.columns = [{ width: 6 }, { width: 18 }, { width: 22 }, { width: 12 }, { width: 14 }, { width: 18 }];
  sheet.getColumn(2).numFmt = "@";
  sheet.getColumn(5).numFmt = "dd/mm/yyyy";
  sheet.getCell("A1").value = "TRƯỜNG ĐẠI HỌC VĂN LANG";
  sheet.getCell("A2").value = "KHOA CÔNG NGHỆ THÔNG TIN";
  sheet.mergeCells(3, 1, 3, width);
  sheet.getCell("A3").value = className ? `DANH SÁCH SINH VIÊN LỚP ${className}` : "DANH SÁCH SINH VIÊN";
  for (const ref of ["A1", "A2"]) sheet.getCell(ref).font = { bold: true };
  sheet.getCell("A3").font = { bold: true, size: 14 };
  sheet.getCell("A3").alignment = { horizontal: "center" };
  sheet.getRow(5).values = [...ROSTER_TEMPLATE_HEADER];
  sheet.getRow(5).font = { bold: true };
  sheet.getRow(5).alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(6).values = [1, EXAMPLE_STUDENT_CODE, "Nguyễn Văn", "A", new Date(Date.UTC(2005, 0, 1)), example];
  sheet.getCell(6, 5).numFmt = "dd/mm/yyyy";
  for (const row of [5, 6]) {
    for (let column = 1; column <= width; column++) {
      sheet.getCell(row, column).border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
    }
  }
  const help = workbook.addWorksheet("Hướng dẫn");
  help.getColumn(1).width = 120;
  for (const line of [
    "Có thể chọn thẳng tệp danh sách lớp tải từ hệ thống của trường (.xls, các cột STT, Mã sinh viên, Họ lót, Tên, Ngày sinh, Lớp học phần) mà không cần chép sang tệp này.",
    "Nếu tệp .xls đó đã được mở rồi lưu lại bằng Excel (bên cạnh có thư mục cùng tên thêm _files), tệp .xls chỉ còn là phần khung: hãy chọn tệp sheet001.htm trong thư mục _files đó.",
    `Mỗi dòng là một sinh viên, theo các cột ${ROSTER_TEMPLATE_HEADER.join(" | ")}. Cột bắt buộc: Mã sinh viên, Họ lót và Tên. Các dòng tiêu đề phía trên dòng STT | Mã sinh viên… được bỏ qua.`,
    "Cột Mã sinh viên để dạng Text (Văn bản) để Excel không đổi MSSV sang dạng số mũ (2,37E+12); MSSV đã bị đổi như vậy thì mất số thật và không import được.",
    `Mọi sinh viên trong tệp được nhập vào lớp bạn chọn ở bước 1 khi import (ví dụ ${example}). Cột Lớp học phần ghi mã lớp như ${example} hoặc để trống; nếu ghi lớp khác thì dòng đó không được import.`,
    `EduPath AI chỉ lưu MSSV, họ và tên, lớp và email sinh viên của trường (@${STUDENT_EMAIL_DOMAIN}) nếu tệp có thêm cột Email. Cột Ngày sinh và các cột khác (giới tính, số điện thoại, địa chỉ…) không được đọc và không được lưu.`,
    "Cố vấn học tập import được sinh viên của các lớp mình phụ trách; quản trị viên và Ban chủ nhiệm khoa import được mọi lớp.",
    "Sinh viên chưa đăng nhập EduPath AI hiện \"Chưa đăng nhập\" ở trang Quản lý sinh viên. Khi sinh viên đăng nhập lần đầu bằng tài khoản Microsoft của trường, tài khoản được ghép với dòng của danh sách lớp theo MSSV, không thành hai dòng.",
    "Có thể import lại tệp sau khi sửa: dòng không thay đổi được giữ nguyên, dòng có nội dung thay đổi được cập nhật; sinh viên không có trong tệp vẫn ở lớp của mình.",
    "Xóa dòng ví dụ trước khi import. Trước khi lưu, trang Quản lý sinh viên cho xem trước từng sinh viên và lỗi nếu có.",
  ]) help.addRow([line]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------------------------------------- the plan

/** What the database holds for the workbook's students (roster-repository.ts reads it). */
export type RosterLookups = {
  /** The classes the account may import: null for every class (admins, Ban chủ nhiệm khoa), else the classes it advises. */
  allowedClasses: ReadonlySet<string> | null;
  /** The class list rows of the workbook's MSSVs. */
  listed: ReadonlyMap<string, { name: string; className: string; email: string | null }>;
  /** The student accounts of the workbook's MSSVs (signed in at least once) and their class in the admin portal now ("" without one). */
  accounts: ReadonlyMap<string, { className: string }>;
  /** The MSSV each of the workbook's emails belongs to now, in the class lists or a student account. */
  emailOwners: ReadonlyMap<string, string>;
  /** The cố vấn học tập of each class, by its name. */
  advisors: ReadonlyMap<string, string>;
};
export type RosterImportStatus = "add" | "update" | "unchanged" | "error";
/** One student of the preview (POST /api/admin/advisor-portal/roster/import/preview). */
export type RosterImportItem = Omit<RosterSheetStudent, "email"> & {
  /** "K29", from the class; null without one. */
  cohort: string | null;
  /** The email the class list keeps after the import (the file's, else the one stored before), null without one. */
  email: string | null;
  status: RosterImportStatus;
  /** The student has signed in to EduPath AI (has an account). */
  signedIn: boolean;
  /** What importing changes, in words ("Thêm vào danh sách lớp 71K29CNTT01", "Chuyển từ lớp … sang lớp …"). */
  changes: string[];
};
export type RosterImportPreview = {
  fileName: string;
  /** Data rows read. */
  rows: number;
  items: RosterImportItem[];
  fileProblems: string[];
  notes: RosterNote[];
  sheets: string[];
  summary: { add: number; update: number; unchanged: number; error: number; classes: number; moved: number; signedIn: number };
};
export type RosterImportResult = { added: number; updated: number; unchanged: number; skipped: number; preview: RosterImportPreview };
/** A student of the plan with the row applying writes: null when nothing is stored (an error, nothing changes). */
export type PlannedStudent = RosterImportItem & { write: { studentCode: string; name: string; className: string; email: string | null } | null };

/** The text of a class move: "Chuyển từ lớp 71K29CNTT08 (cố vấn Nguyễn Văn An) sang lớp 71K29CNTT99". */
const moveText = (from: string, to: string, advisors: RosterLookups["advisors"]) => {
  const advisor = from ? advisors.get(from) : undefined;
  return `Chuyển từ ${from ? `lớp ${from}${advisor ? ` (cố vấn ${advisor})` : ""}` : "chỗ chưa có lớp"} sang lớp ${to}`;
};

/** The preview of a class list against the database, and the plan applying it follows. */
export function planRoster(fileName: string, sheet: RosterSheet, lookups: RosterLookups): { preview: RosterImportPreview; plan: PlannedStudent[] } {
  const plan = sheet.items.map((item): PlannedStudent => {
    const problems = [...item.problems];
    const warnings = [...item.warnings];
    const cohort = item.className ? cohortOfClass(item.className) : null;
    // An advisor imports the students of their own classes only (the Khoa's admins and Ban chủ nhiệm khoa any class).
    if (item.className && !problems.length && lookups.allowedClasses && !lookups.allowedClasses.has(item.className)) {
      problems.push(`Lớp ${item.className} không thuộc các lớp bạn phụ trách nên không import được sinh viên này.`);
    }
    const listed = lookups.listed.get(item.studentCode);
    const account = lookups.accounts.get(item.studentCode);
    let email = item.email;
    const owner = email ? lookups.emailOwners.get(email) : undefined;
    if (email && owner && owner !== item.studentCode) {
      warnings.push(`Email ${email} đang là email của sinh viên MSSV ${owner} nên không được lưu cho sinh viên này.`);
      email = null;
    }
    const base = { ...item, cohort, warnings, signedIn: Boolean(account) };
    if (problems.length) return { ...base, email: item.email, problems, status: "error", changes: [], write: null };
    const keptEmail = email ?? listed?.email ?? null;
    const write = { studentCode: item.studentCode, name: item.name, className: item.className, email: keptEmail };
    if (listed) {
      const changes: string[] = [];
      if (listed.className !== item.className) changes.push(moveText(listed.className, item.className, lookups.advisors));
      if (listed.name !== item.name) changes.push(`Đổi họ và tên: ${listed.name} → ${item.name}`);
      if (email && email !== listed.email) changes.push(listed.email ? `Đổi email: ${listed.email} → ${email}` : `Thêm email ${email}`);
      return { ...base, email: keptEmail, problems, status: changes.length ? "update" : "unchanged", changes, write: changes.length ? write : null };
    }
    if (account) {
      // Signed in and in this class already: the account is the class list's entry, nothing to store. In another class: the
      // list's row moves them (CLASS_OF reads the list's class first).
      if (account.className === item.className) return { ...base, email: keptEmail, problems, status: "unchanged", changes: [], write: null };
      return { ...base, email: keptEmail, problems, status: "update", changes: [moveText(account.className, item.className, lookups.advisors)], write };
    }
    return { ...base, email: keptEmail, problems, status: "add", changes: [`Thêm vào danh sách lớp ${item.className}`], write };
  });
  const valid = plan.filter((item) => item.status !== "error");
  const count = (status: RosterImportStatus) => plan.filter((item) => item.status === status).length;
  const preview: RosterImportPreview = {
    fileName, rows: sheet.rows, fileProblems: sheet.fileProblems, notes: sheet.notes, sheets: sheet.sheets,
    items: plan.map(({ write: _write, ...item }) => item),
    summary: {
      add: count("add"), update: count("update"), unchanged: count("unchanged"), error: count("error"),
      classes: new Set(valid.map((item) => item.className)).size,
      moved: valid.filter((item) => item.changes.some((change) => change.startsWith("Chuyển từ "))).length,
      signedIn: valid.filter((item) => item.signedIn).length,
    },
  };
  return { preview, plan };
}

// Danh sách lớp (reviewer note 2026-11-14, user: "Quản lý sinh viên theo lớp của CVHT: Không được chỉ lấy sinh viên đã đăng
// nhập hệ thống. Cố vấn có thể import trước danh sách sinh viên đầy đủ của lớp, kể cả sinh viên chưa tạo tài khoản hoặc chưa
// đăng nhập."; migration 065). A cố vấn học tập imports the students of the classes they advise, an admin or Ban chủ nhiệm
// khoa those of any class, before the students sign in; Quản lý sinh viên then lists every student of the class, those who
// never signed in marked "Chưa đăng nhập".
//
// The tệp (user 2026-12-16: "file import phải có tối thiểu các cột như STT Mã sinh viên Họ lót Tên Ngày sinh Lớp học phần
// còn cột mail sinh viên thì có cũng được và không có cũng được … các cột không liên quan sẽ tự động xóa … cho dù cột đổi thứ
// tự vị trí mà đủ cột tối thiểu đó nó cũng sẽ nhận"): a sheet is a class list when one of its top rows names the six
// columns of the school's lists (ROSTER_TEMPLATE_HEADER), in any order, under title rows or not. An Email column is read
// when there is one; every other column (the scores of a Điểm rèn luyện list, giới tính, điện thoại…) is passed over and
// never read past its header. The school's system gives its lists as web pages under an .xls name (roster-html.ts); an
// .xlsx is read too. Each student goes to the class of their row's Lớp học phần (the student's own class in the school's
// lists: 71K27CNTT01); an import opened from a class's ⋮ menu is for that class, and a row naming another class is refused.
// STT and Ngày sinh must be there but are not kept: only the MSSV, the name (Họ lót + Tên), the class and a school email
// are. planRoster then says, from what the database holds (roster-repository.ts), what importing does to each student: add
// them to the class list, update their row (a new name or email, another class), nothing, or why they cannot be imported
// (a class the account does not advise, among others). The file is authoritative for the students it lists; the others
// stay in their class.
import { CurriculumError } from "../curricula/model.js";
import { checkArchive } from "../curricula/parser.js";
import { foldText } from "../admin/audit/record.js";
import { classCode, needsCohort, normalizeClassName } from "./class-code.js";
import { STUDENT_EMAIL_DOMAIN } from "./import.js";
import { AdvisorError, CLASS_PATTERN } from "./model.js";
import { readWebPage, SCIENTIFIC, type WebPage } from "./roster-html.js";
import { uniq } from "../text.js";

type Field = "stt" | "studentCode" | "lastName" | "firstName" | "birthDate" | "className" | "email";
/** The columns every class list must have, in the order of the school's lists. */
const REQUIRED: readonly Field[] = ["stt", "studentCode", "lastName", "firstName", "birthDate", "className"];
/** The columns read below the header (STT and Ngày sinh only show that the sheet is a class list). */
const READ: readonly Field[] = ["studentCode", "lastName", "firstName", "className", "email"];
const COLUMN_NAMES: Record<Field, string> = {
  stt: "STT", studentCode: "Mã sinh viên", lastName: "Họ lót", firstName: "Tên", birthDate: "Ngày sinh", className: "Lớp học phần", email: "Email",
};
/** The required columns in the words and the order of the school's lists, as the template ("Tải tệp mẫu") writes them. */
export const ROSTER_TEMPLATE_HEADER: readonly string[] = REQUIRED.map((field) => COLUMN_NAMES[field]);
/** The optional column of the template. */
export const ROSTER_TEMPLATE_EMAIL = "Email (không bắt buộc)";
// Header names, folded (lower case, no diacritics, punctuation as spaces), each field's in the order it is preferred when
// a row has two of its columns ("Lớp học phần" before "Lớp"). A name ending in * is also met followed by more words
// ("Mã sinh viên (MSSV)", "Email sinh viên", "Ngày sinh (dd/mm/yyyy)"); the others only as they are: "Tên" is the given name
// and "Tên lớp" the class, "Lớp" the class and "Lớp trưởng" nothing, "Mã lớp học phần" (a course's class) nothing.
const HEADERS: readonly (readonly [Field, readonly string[]])[] = [
  ["stt", ["stt", "so tt", "tt", "so thu tu"]],
  ["studentCode", ["ma sinh vien*", "mssv*", "ma sv*", "ma so sinh vien*", "ma so sv*", "msv", "student id*"]],
  ["lastName", ["ho lot", "ho dem", "ho va ten lot", "ho va ten dem", "ho va chu lot", "ho va dem", "ho"]],
  ["firstName", ["ten"]],
  ["birthDate", ["ngay sinh*", "ngay thang nam sinh*", "sinh ngay"]],
  ["className", ["lop hoc phan", "lop", "ma lop", "ten lop", "lop sinh hoat", "lop chu nhiem", "lop quan ly", "lop hanh chinh", "class"]],
  ["email", ["email*", "e mail*", "mail*", "dia chi email*", "thu dien tu*", "hop thu*"]],
];
/** Email columns that are not the student's school mailbox. */
const IGNORED = ["email phu huynh", "email ca nhan", "email rieng", "email khac", "mail phu huynh", "mail ca nhan", "e mail ca nhan"];
/** A name in one column: said when Họ lót and Tên are missing. */
const FULL_NAME = ["ho va ten", "ho ten", "ho va ten sinh vien", "ho ten sinh vien"];
/** An MSSV Excel rounded from its scientific notation (2.3748E+12 → 2374800000000): long, its last six digits zeros. */
const ROUNDED_CODE = /^\d{6,}0{6}$/;
/** A class code in full, as the school writes it (71K27CNTT01, 72K29CNTT01): the prefix, K and the cohort first. */
const CLASS_CODE = /^\d+K\d{2,3}[0-9A-Z]/;
/** Rows of one sheet below its header: a class list has some tens, a list of every class of a cohort a few thousand. */
const MAX_ROWS = 3000;
const MAX_COLUMNS = 40;
const HEADER_SEARCH_ROWS = 20;
/**
 * An MSSV as the sign-in reads it from the Microsoft display name into student_profiles.student_code (migrations 044, 045,
 * 074): 8 to 32 digits (2374802010078), for K26 three digits, two letters and five digits (207CT12345), or, for
 * international students (user 2026-12-16), nine digits, two letters and three digits (237480201IS999), upper case. Only
 * such a code can ever meet a student's account.
 */
export const STUDENT_CODE = /^(?:\d{8,32}|\d{3}[A-Z]{2}\d{5}|\d{9}[A-Z]{2}\d{3})$/;
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
/** The example row of the template ("Tải tệp mẫu"): refused if left in the file. */
export const EXAMPLE_STUDENT_CODE = "2374802019999";

const fold = (text: string) => foldText(text).replace(/[^a-z0-9]+/g, " ").trim();
/** The refusal of a tệp that holds no class list to read, with its reason as the dialog shows it (advisor-admin.ts). */
const emptyList = (message: string) => new AdvisorError("empty_workbook", 400, { message });

/** The field of a header cell and its rank among that field's names (0 preferred), or null for any other column. */
function headerMatch(text: string): { field: Field; rank: number } | null {
  const folded = fold(text);
  if (!folded || folded.length > 60) return null;
  if (IGNORED.some((name) => folded === name || folded.startsWith(`${name} `))) return null;
  const meets = (name: string) => (name.endsWith("*")
    ? folded === name.slice(0, -1) || folded.startsWith(`${name.slice(0, -1)} `)
    : folded === name);
  for (const [field, names] of HEADERS) {
    const rank = names.findIndex(meets);
    if (rank >= 0) return { field, rank };
  }
  return null;
}

/** The field of a header cell, or null (Điểm sinh viên, giới tính, điện thoại, any other column). */
export const rosterHeaderField = (text: string): Field | null => headerMatch(text)?.field ?? null;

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

/** The MSSV a school mailbox ends its name with ("an.2374802010078@vanlanguni.vn" → 2374802010078), upper case, or null. */
const codeInEmail = (email: string) => /(?:^|[._-])(\d{8,}|\d{3}[a-z]{2}\d{5}|\d{9}[a-z]{2}\d{3})@/i.exec(email)?.[1]?.toUpperCase() ?? null;
/** A class without its prefix ("72K29CNTT01" → "K29CNTT01"). */
const unprefixed = (code: string) => code.replace(/^\d+(?=K\d)/, "");

/** A line of the preview about the workbook: the sheets read, the rows and columns passed over. */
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

type Header = {
  /** The header's row (0-based) and the first row of data under it (after a second header row naming Họ lót and Tên). */
  row: number; dataRow: number;
  /** The column of each field found, the preferred one when the header has two. */
  columns: Map<Field, number>;
  /** The required columns the header lacks: none for a class list. */
  missing: Field[];
  /** The header's other columns, as written: passed over. */
  ignored: string[];
  /** The header has a Họ và tên column (one column for the name). */
  fullName: boolean;
};
type Line = {
  sheet: number; row: number; rawCode: string; studentCode: string; name: string; firstName: string;
  /** The class as the row writes it and its canonical code ("" when the row names none). */
  rawClass: string; fileClass: string;
  /** The class the row is imported into: its own, else (an import opened for a class) that class. */
  className: string;
  rawEmail: string; example: boolean;
};

/** The header a row makes (with the row under it when that one names Họ lót and Tên under a merged "Họ và tên"). */
function headerAt(grid: RosterGrid["grid"], row: number): Header {
  const best = new Map<Field, { column: number; rank: number }>();
  const take = (cells: readonly string[], only?: readonly Field[]) => cells.forEach((text, column) => {
    const match = headerMatch(text);
    if (!match || (only && !only.includes(match.field))) return;
    const seen = best.get(match.field);
    if (!seen || match.rank < seen.rank) best.set(match.field, { column, rank: match.rank });
  });
  const cells = grid[row] ?? [];
  take(cells);
  let dataRow = row + 1;
  const below = grid[row + 1] ?? [];
  const namesBelow = below.some((text) => ["lastName", "firstName"].includes(headerMatch(text)?.field ?? ""));
  const code = best.get("studentCode");
  if (namesBelow && digits(code ? below[code.column] ?? "" : "") < 4) {
    take(below, ["lastName", "firstName"]);
    dataRow = row + 2;
  }
  const columns = new Map([...best].map(([field, found]): [Field, number] => [field, found.column]));
  const used = new Set(columns.values());
  return {
    row, dataRow, columns,
    missing: REQUIRED.filter((field) => !columns.has(field)),
    ignored: uniq(cells.flatMap((text, column) => (used.has(column) || !text.trim() ? [] : [cleanLine(text)]))),
    fullName: cells.some((text) => FULL_NAME.includes(fold(text))),
  };
}

/**
 * The header of a sheet: of its top rows, the one naming the most required columns (the first of them on a tie), as long as
 * it names two; null without one. A header with columns missing is returned too, for the refusal to name them.
 */
function findHeader(grid: RosterGrid["grid"]): Header | null {
  let found: Header | null = null;
  for (let row = 0; row < Math.min(HEADER_SEARCH_ROWS, grid.length); row++) {
    const header = headerAt(grid, row);
    if (REQUIRED.length - header.missing.length < 2) continue;
    if (!found || header.missing.length < found.missing.length) found = header;
    if (!found.missing.length) break;
  }
  return found;
}

/** The refusal of a tệp without a class list: the columns its best header lacks, or that no header was found. */
function missingColumns(partial: { name: string; header: Header } | null): AdvisorError {
  const required = `${ROSTER_TEMPLATE_HEADER.join(", ")} (thứ tự cột tùy ý; cột Email có hoặc không đều được)`;
  if (!partial) {
    return new AdvisorError("missing_roster_columns", 400, { message: `Không tìm thấy dòng tiêu đề của danh sách sinh viên trong ${HEADER_SEARCH_ROWS} dòng đầu của tệp. `
      + `Danh sách cần đủ các cột ${required}. Sửa tên cột cho giống tệp mẫu rồi chọn lại tệp.` });
  }
  const { header, name } = partial;
  const split = header.fullName && (header.missing.includes("lastName") || header.missing.includes("firstName"))
    ? " Cột Họ và tên cần tách thành hai cột Họ lót và Tên." : "";
  return new AdvisorError("missing_roster_columns", 400, { message: `Tệp thiếu cột ${header.missing.map((field) => COLUMN_NAMES[field]).join(", ")} `
    + `(dòng tiêu đề ở dòng ${header.row + 1}${name ? ` trang "${name}"` : ""}). Danh sách cần đủ các cột ${required}.${split} Sửa tên cột cho giống tệp mẫu rồi chọn lại tệp.` });
}

/**
 * The data rows under the header, blank ones left out, and the rows of the list's footer passed over; defaultClass, the
 * class an import from a class's ⋮ menu is for, is the class of a row whose Lớp học phần is empty.
 */
function readLines(grid: RosterGrid["grid"], header: Header, sheet: number, defaultClass: string | null): { lines: Line[]; footer: number[] } {
  const read = (cells: readonly string[], field: Field) => {
    const column = header.columns.get(field);
    return column === undefined ? "" : cells[column] ?? "";
  };
  const cohort = defaultClass ? cohortOfClass(defaultClass) : null;
  const lines: Line[] = [];
  for (let row = header.dataRow; row < grid.length; row++) {
    const cells = grid[row] ?? [];
    const rawCode = cleanLine(read(cells, "studentCode"));
    const firstName = cleanLine(read(cells, "firstName"));
    const name = cleanLine(`${read(cells, "lastName")} ${firstName}`);
    const rawClass = cleanLine(read(cells, "className"));
    const rawEmail = cleanLine(read(cells, "email"));
    if (!rawCode && !name && !rawClass && !rawEmail) continue;
    const studentCode = cleanStudentCode(rawCode);
    // A class written short (CNTT01) is of the cohort of the class the import is for; one written without its prefix
    // (K29CNTT01) is that class of another program too (72K29CNTT01).
    let fileClass = rawClass ? classCode(normalizeClassName(rawClass), cohort) : "";
    if (defaultClass && rawClass && !/^\d/.test(normalizeClassName(rawClass)) && unprefixed(fileClass) === unprefixed(defaultClass)) fileClass = defaultClass;
    lines.push({
      sheet, row: row + 1, rawCode, studentCode, name: nameCase(name), firstName, rawClass, fileClass, className: fileClass || defaultClass || "", rawEmail,
      example: studentCode === EXAMPLE_STUDENT_CODE,
    });
  }
  // The rows after the last student that have no MSSV (a total, the signatures, the date) are the list's footer.
  let last = -1;
  lines.forEach((line, index) => { if (STUDENT_CODE.test(line.studentCode) || SCIENTIFIC.test(line.studentCode)) last = index; });
  const footer = (line: Line, index: number) => index > last && digits(line.rawCode) < 4;
  return { lines: lines.filter((line, index) => !footer(line, index)), footer: lines.filter(footer).map((line) => line.row) };
}

/**
 * Reads the sheets of a class list, in the workbook's order: every sheet whose header names the required columns (findHeader),
 * the rows of one MSSV in all of them being one student. defaultClass (a canonical class code) is the class an import from
 * a class's ⋮ menu is for: a row naming another class is refused. A workbook without such a sheet is refused, naming the
 * columns missing (missing_roster_columns); one without data rows in them too (empty_workbook).
 */
export function readRosterSheets(sheets: readonly RosterGrid[], defaultClass: string | null = null, notes: RosterNote[] = []): RosterSheet {
  const read: { name: string; lines: Line[]; header: Header; footer: number[] }[] = [];
  const partial: { name: string; header: Header }[] = [];
  for (const sheet of sheets) {
    const header = findHeader(sheet.grid);
    if (!header) continue;
    if (header.missing.length) { partial.push({ name: sheet.name, header }); continue; }
    read.push({ name: sheet.name, header, ...readLines(sheet.grid, header, read.length, defaultClass) });
  }
  if (!read.length) throw missingColumns([...partial].sort((a, b) => a.header.missing.length - b.header.missing.length)[0] ?? null);
  const lines = read.flatMap((sheet) => sheet.lines);
  if (!lines.length) throw emptyList("Tệp Excel chưa có sinh viên nào dưới dòng tiêu đề. Điền danh sách theo tệp mẫu rồi chọn lại tệp.");
  const several = read.length > 1;
  const where = (sources: readonly { sheet: number; row: number }[]) => {
    const bySheet = new Map<number, number[]>();
    for (const source of [...sources].sort((a, b) => a.sheet - b.sheet || a.row - b.row)) bySheet.set(source.sheet, [...(bySheet.get(source.sheet) ?? []), source.row]);
    return [...bySheet].map(([sheet, rows]) => `${several ? `trang "${read[sheet]!.name}" ` : ""}dòng ${uniq(rows).join(", ")}`).join("; ");
  };
  const at = (line: Line) => `${several ? `Trang "${read[line.sheet]!.name}" dòng` : "Dòng"} ${line.row}`;
  const column = (field: Field) => `cột ${COLUMN_NAMES[field]}`;

  // Each line on its own: the file's own problems and warnings.
  type Checked = { line: Line; problems: string[]; warnings: string[]; email: string | null };
  const checked: Checked[] = lines.map((line) => {
    const problems: string[] = [];
    const warnings: string[] = [];
    if (line.example) problems.push(`${at(line)}: dòng ví dụ của tệp mẫu; xóa dòng này trước khi import.`);
    if (!line.rawCode) problems.push(`${at(line)}, ${column("studentCode")}: thiếu mã sinh viên.`);
    else if (SCIENTIFIC.test(line.studentCode)) problems.push(`${at(line)}, ${column("studentCode")}: “${line.rawCode}” là MSSV đã bị Excel đổi sang dạng số mũ nên mất các chữ số cuối.`);
    else if (!STUDENT_CODE.test(line.studentCode)) problems.push(`${at(line)}, ${column("studentCode")}: “${line.rawCode}” không phải MSSV hợp lệ.`);
    else if (ROUNDED_CODE.test(line.studentCode)) {
      problems.push(`${at(line)}, ${column("studentCode")}: ${line.studentCode} là MSSV đã bị Excel làm tròn từ dạng số mũ (các chữ số cuối đều là 0), không phải MSSV thật.`);
    }
    if (!line.name) problems.push(`${at(line)}, cột Họ lót, Tên: thiếu họ và tên.`);
    else if (!line.firstName) problems.push(`${at(line)}, ${column("firstName")}: thiếu tên.`);
    else if (line.name.length > 200) problems.push(`${at(line)}, cột Họ lót, Tên: họ và tên dài quá 200 ký tự.`);
    if (!line.className) problems.push(`${at(line)}, ${column("className")}: thiếu lớp.`);
    else if (line.fileClass && needsCohort(line.fileClass)) {
      problems.push(`${at(line)}, ${column("className")}: lớp ${line.fileClass} chưa ghi khóa; ghi đủ mã lớp như 71K29CNTT01.`);
    } else if (line.fileClass && !(CLASS_PATTERN.test(line.fileClass) && CLASS_CODE.test(line.fileClass))) {
      problems.push(`${at(line)}, ${column("className")}: “${line.rawClass}” không phải mã lớp hợp lệ (ví dụ 71K29CNTT01).`);
    } else if (defaultClass && line.fileClass && line.fileClass !== defaultClass) {
      problems.push(`${at(line)}, ${column("className")}: sinh viên thuộc lớp ${line.fileClass}, không phải lớp ${defaultClass} đang import.`);
    }
    let email: string | null = null;
    if (line.rawEmail) {
      const value = cleanEmail(line.rawEmail);
      const inEmail = codeInEmail(value);
      if (!EMAIL.test(value) || value.length > 320) warnings.push(`${at(line)}, ${column("email")}: “${line.rawEmail}” không phải email hợp lệ nên không được lưu.`);
      else if (value.slice(value.lastIndexOf("@") + 1) !== STUDENT_EMAIL_DOMAIN) {
        warnings.push(`${at(line)}, ${column("email")}: ${value} không phải email sinh viên của trường (@${STUDENT_EMAIL_DOMAIN}) nên không được lưu.`);
      } else if (inEmail && STUDENT_CODE.test(line.studentCode) && inEmail !== line.studentCode) {
        warnings.push(`${at(line)}, ${column("email")}: ${value} ghi MSSV ${inEmail}, khác MSSV ${line.studentCode}, nên không được lưu.`);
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
    item.warnings.push(`${at(item.line)}, ${column("email")}: ${item.email} có ở nhiều sinh viên trong tệp (${where(seen.sources)}) nên không được lưu.`);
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
  // The columns passed over (user: "các cột không liên quan sẽ tự động xóa"), named so the user sees what was left out.
  const ignored = uniq(read.flatMap((sheet) => sheet.header.ignored));
  if (ignored.length) {
    said.push({ tone: "info", text: `Bỏ qua ${ignored.length} cột không dùng cho danh sách lớp: ${ignored.slice(0, 8).join(", ")}${ignored.length > 8 ? "…" : ""}.` });
  }
  for (const sheet of partial) {
    said.push({ tone: "warn", text: `Không đọc trang "${sheet.name}": thiếu cột ${sheet.header.missing.map((field) => COLUMN_NAMES[field]).join(", ")}.` });
  }
  // The rows passed over as the footer are named, so a student left without an MSSV at the end of the list is seen.
  const footer = read.flatMap((sheet, index) => sheet.footer.map((row) => ({ sheet: index, row })));
  if (footer.length) {
    said.push({ tone: "warn", text: `Bỏ qua ${footer.length} dòng cuối danh sách không có MSSV (${where(footer)}): dòng tổng, chữ ký, ngày tháng. Nếu có sinh viên ở đó, ghi MSSV rồi chọn lại tệp.` });
  }
  const scientific = lines.filter((line) => SCIENTIFIC.test(line.studentCode) || ROUNDED_CODE.test(line.studentCode)).length;
  if (scientific) {
    said.push({ tone: "warn", text: `${scientific} dòng có MSSV đã bị Excel đổi sang dạng số mũ (như 2,37E+12) hoặc làm tròn nên mất số thật và không import được. `
      + "Hãy chọn thẳng tệp tải từ hệ thống của trường (chưa mở rồi lưu lại bằng Excel), hoặc định dạng cột Mã sinh viên là Text rồi gõ lại MSSV." });
  }
  // A list of another class than the one the import is for: said once for the whole tệp.
  const fileProblems: string[] = [];
  const named = lines.filter((line) => line.fileClass && CLASS_CODE.test(line.fileClass));
  const others = uniq(named.map((line) => line.fileClass).filter((name) => name !== defaultClass));
  if (defaultClass && others.length && named.every((line) => line.fileClass !== defaultClass)) {
    fileProblems.push(`Tệp là danh sách lớp ${others.join(", ")}, không phải lớp ${defaultClass} đang import. Chọn tệp danh sách của lớp ${defaultClass}, `
      + "hoặc dùng nút Import danh sách sinh viên ở đầu bảng lớp để mỗi sinh viên vào đúng lớp ghi trong tệp.");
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
/** The columns of a header read below it. */
const readColumns = (header: Header) => new Set(READ.flatMap((field) => (header.columns.has(field) ? [header.columns.get(field)!] : [])));

/**
 * Why the main tệp of an Excel "Web Page" holds no list: the school's .xls opened and saved again by Excel keeps only a
 * frameset, its sheets in the folder beside it (paths: where the frameset says they are), and Excel wrote the MSSVs there
 * as they showed (2.3748E+12), their digits gone; the list has to be downloaded again.
 */
function framesetMessage(paths: readonly string[]): string {
  const first = paths[0] ?? "";
  const folder = first.includes("/") ? first.slice(0, first.lastIndexOf("/")) : "";
  return `Tệp .xls này đã được Excel lưu lại dạng trang web nên chỉ còn phần khung; danh sách nằm ở ${folder ? `thư mục “${folder}”` : "thư mục cùng tên thêm _files"} `
    + "bên cạnh và MSSV trong đó thường đã bị đổi sang dạng số mũ (mất số). Hãy tải lại danh sách từ hệ thống của trường rồi chọn thẳng tệp .xls vừa tải "
    + "(không mở rồi lưu lại bằng Excel), hoặc điền danh sách theo tệp mẫu.";
}

/**
 * A class list the school's system gave as a web page (.xls, roster-html.ts): its tables with a list header as the sheets
 * of a workbook, below a complete header only the columns of the list (as from an .xlsx). The main tệp of an Excel "Web
 * Page" (the school's .xls saved again by Excel) is refused with how to get a readable tệp (web_page_frameset), a
 * single-file web page too (web_page_workbook).
 */
function readRosterPage(page: WebPage, defaultClass: string | null): RosterSheet {
  if (page.kind === "frameset") throw new AdvisorError("web_page_frameset", 400, { message: framesetMessage(page.sheets) });
  if (page.kind !== "tables") throw new AdvisorError("web_page_workbook", 400);
  if (!page.tables.length) throw emptyList("Tệp là trang web nhưng không có bảng danh sách nào. Chọn tệp danh sách lớp tải từ hệ thống của trường hoặc điền theo tệp mẫu.");
  const notes: RosterNote[] = [];
  const lists = page.tables.flatMap((table) => {
    const header = findHeader(table.grid);
    if (!header) return [];
    if (header.missing.length) return [table.grid];
    if (table.grid.length - header.dataRow > MAX_ROWS) {
      throw new AdvisorError("too_many_rows", 400, { message: `Tệp có hơn ${MAX_ROWS.toLocaleString("vi-VN")} dòng, nhiều hơn một danh sách lớp. Chia danh sách thành nhiều tệp rồi import lần lượt.` });
    }
    const columns = readColumns(header);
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
 * Reads a class list: the school's list as a web page (.xls, readRosterPage), or an .xlsx: its visible sheets with a list
 * header (readRosterSheets). Hidden sheets are never read, and of the others, below the header, only the columns the list
 * keeps and only the rows with a value (borders drawn far below the list are no rows). The refusals say why, as the advisor
 * import does (advisors/import.ts): an Excel 97–2003 workbook or a tệp with a password, a tệp whose sheets are all hidden
 * or empty, a list without students, too many rows.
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
    // A header with columns missing is passed on for the refusal (or the note) to name them; nothing below it is read.
    if (header.missing.length) return [{ name: sheet.name, grid: top.slice(0, header.dataRow) }];
    if (sheet.actualRowCount - header.dataRow > MAX_ROWS) {
      throw new AdvisorError("too_many_rows", 400, { message: `Trang "${sheet.name}" có hơn ${MAX_ROWS.toLocaleString("vi-VN")} dòng, nhiều hơn một danh sách lớp. Chia danh sách thành nhiều tệp rồi import lần lượt.` });
    }
    // Below the header, only the columns of the list are read: the others (ngày sinh, điểm, điện thoại…) never leave the file.
    const body = gridOf(sheet, Infinity, readColumns(header));
    const hiddenRows = body.hiddenRows.filter((row) => row > header.dataRow);
    if (hiddenRows.length) {
      notes.push({ tone: "warn", text: `Trang "${sheet.name}" có ${hiddenRows.length} dòng đang ẩn (dòng ${hiddenRows.slice(0, 8).join(", ")}${hiddenRows.length > 8 ? "…" : ""}) vẫn được đọc; xóa các dòng đó nếu không phải sinh viên của lớp.` });
    }
    return [{ name: sheet.name, grid: [...top.slice(0, header.dataRow), ...body.grid.slice(header.dataRow)] }];
  });
  if (hidden) notes.push({ tone: "info", text: `Không đọc ${hidden} trang tính đang ẩn.` });
  return readRosterSheets(lists, defaultClass, notes);
}

/**
 * The template "Tải tệp mẫu": the columns of the school's class lists in their words and order (ROSTER_TEMPLATE_HEADER) and
 * the optional Email, one made-up row and a sheet of instructions. className: the class an import from a class's ⋮ menu is
 * for (the example row). It is an .xlsx: a list typed into the school's own .xls (a web page) becomes, once saved by Excel,
 * a frameset and a folder that cannot be sent as one tệp.
 */
export async function rosterTemplate(className: string | null = null): Promise<Buffer> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const example = className ?? "71K29CNTT01";
  const header = [...ROSTER_TEMPLATE_HEADER, ROSTER_TEMPLATE_EMAIL];
  const sheet = workbook.addWorksheet("Danh sách lớp");
  sheet.columns = [{ width: 6 }, { width: 18 }, { width: 22 }, { width: 12 }, { width: 14 }, { width: 18 }, { width: 38 }];
  sheet.getColumn(2).numFmt = "@";
  sheet.getColumn(5).numFmt = "dd/mm/yyyy";
  sheet.getRow(1).values = header;
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).alignment = { horizontal: "center", vertical: "middle" };
  sheet.getCell(1, header.length).font = { bold: true, italic: true, color: { argb: "FF6B7280" } };
  sheet.getRow(2).values = [1, EXAMPLE_STUDENT_CODE, "Nguyễn Văn", "A", new Date(Date.UTC(2005, 0, 1)), example, `a.${EXAMPLE_STUDENT_CODE}@${STUDENT_EMAIL_DOMAIN}`];
  sheet.getCell(2, 5).numFmt = "dd/mm/yyyy";
  for (const row of [1, 2]) {
    for (let column = 1; column <= header.length; column++) {
      sheet.getCell(row, column).border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
    }
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const help = workbook.addWorksheet("Hướng dẫn");
  help.getColumn(1).width = 120;
  for (const line of [
    `Mỗi dòng là một sinh viên. Danh sách cần đủ ${ROSTER_TEMPLATE_HEADER.length} cột: ${ROSTER_TEMPLATE_HEADER.join(", ")}; thứ tự các cột tùy ý.`,
    `Cột Email là email sinh viên của trường (@${STUDENT_EMAIL_DOMAIN}), có hoặc không đều được; email khác không được lưu.`,
    "Có thể chọn thẳng tệp danh sách lớp tải từ hệ thống của trường (tệp .xls, ví dụ danh sách điểm rèn luyện của lớp): các cột khác như Điểm sinh viên, Điểm GVCN, Điểm Khoa, Điểm cuối được tự động bỏ qua.",
    `Lớp học phần ghi đủ mã lớp (ví dụ ${example}); mỗi sinh viên được nhập vào đúng lớp ghi ở cột này.`,
    "Cột Mã sinh viên nên để dạng Text (Văn bản) để Excel không đổi MSSV sang dạng số mũ (2,37E+12); MSSV đã bị đổi như vậy thì mất số thật và không import được.",
    `EduPath AI chỉ lưu MSSV, họ và tên, lớp và email sinh viên của trường; STT và Ngày sinh chỉ để nhận đúng danh sách, không được lưu.`,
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

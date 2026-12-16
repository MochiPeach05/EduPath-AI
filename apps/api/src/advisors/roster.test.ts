import { describe, expect, it } from "vitest";
import { classCodeSql } from "./class-code.js";
import {
  EXAMPLE_STUDENT_CODE, ROSTER_TEMPLATE_EMAIL, ROSTER_TEMPLATE_HEADER, nameCase, planRoster, readRosterSheets, readRosterWorkbook, rosterHeaderField,
  rosterTemplate, type RosterGrid, type RosterLookups, type RosterSheet,
} from "./roster.js";

// Made-up students only: fake names, fake MSSV (…99x), fake @vanlanguni.vn mailboxes, fake classes (…CNTT99).
const sheet = (grid: string[][], name = "Danh sách lớp"): RosterGrid => ({ name, grid });
const read = (grid: string[][], defaultClass: string | null = null) => readRosterSheets([sheet(grid)], defaultClass);
const lookups = (over: Partial<RosterLookups> = {}): RosterLookups => ({
  allowedClasses: new Set(["71K29CNTT99", "71K31CNTT99"]), listed: new Map(), accounts: new Map(), emailOwners: new Map(),
  advisors: new Map([["71K29CNTT98", "Trần Thử Một"]]), ...over,
});
/** The columns of the school's Điểm rèn luyện list of a class: the five of a class list with Ngày sinh, and four score columns. */
const SCHOOL = ["STT", "Mã sinh viên", "Họ lót", "Tên", "Ngày sinh", "Lớp học phần", "Điểm sinh viên", "Điểm GVCN", "Điểm Khoa", "Điểm cuối"];
const an = ["1", "2374802010991", "Nguyễn Văn ", "An", "01/02/2005", "71K29CNTT99", "72.00", "72.00", "81.00", "81.00"];
const binh = ["2", "2374802010992", "TRẦN THỊ ", "BÌNH", "03/04/2005", "71K29CNTT99", "0.00", "0.00", "0.00", " "];
const required = "STT, Mã sinh viên, Họ lót, Tên, Lớp học phần (thứ tự cột tùy ý; cột Email có hoặc không đều được)";
const missingRefusal = (message: string) => expect.objectContaining({ code: "missing_roster_columns", details: { message } });

describe("class list headers", () => {
  it.each([
    ["STT", "stt"], ["Số TT", "stt"], ["Mã sinh viên", "studentCode"], ["MÃ SINH VIÊN", "studentCode"], ["MSSV", "studentCode"], ["Mã SV", "studentCode"],
    ["Mã sinh viên (MSSV)", "studentCode"], ["Họ lót", "lastName"], ["Họ đệm", "lastName"], ["Tên", "firstName"],
    ["Lớp học phần", "className"], ["Lớp", "className"], ["Mã lớp", "className"], ["Email", "email"],
    ["Email sinh viên", "email"], ["E-mail", "email"], ["Mail sinh viên", "email"], [ROSTER_TEMPLATE_EMAIL, "email"],
  ])("reads %s as %s", (text, field) => expect(rosterHeaderField(text)).toBe(field));

  // Ngày sinh is no column of a class list any more (user 2026-12-16: "ngày sinh cũng không còn trong cột bắt buộc nữa").
  it.each(["Ngày sinh", "Ngày sinh (dd/mm/yyyy)", "Điểm sinh viên", "Điểm GVCN", "Điểm cuối", "Họ và tên", "Giới tính", "Số điện thoại", "Mã lớp học phần", "Lớp trưởng", "Email phụ huynh",
    "Email cá nhân", "Mã sinh viên để dạng Text (Văn bản) để Excel không đổi MSSV sang dạng số mũ", ""])(
    "never reads %s", (text) => expect(rosterHeaderField(text)).toBeNull());
});

describe("reading a class list", () => {
  it("reads the school's columns, passes over the others and keeps only the MSSV, the name, the class and a school email", () => {
    const result = read([SCHOOL, an, binh]);
    expect(result.rows).toBe(2);
    expect(result.items).toEqual([
      { rows: [2], studentCode: "2374802010991", name: "Nguyễn Văn An", className: "71K29CNTT99", email: null, problems: [], warnings: [] },
      // A name typed in capitals is written as a name.
      { rows: [3], studentCode: "2374802010992", name: "Trần Thị Bình", className: "71K29CNTT99", email: null, problems: [], warnings: [] },
    ]);
    // Nothing of the other columns (birth dates, scores) is anywhere in what was read.
    expect(JSON.stringify(result.items)).not.toMatch(/2005|72\.00|81\.00/);
    expect(result.notes).toEqual([
      { tone: "info", text: 'Đọc trang tính "Danh sách lớp".' },
      { tone: "info", text: "Bỏ qua 5 cột không dùng cho danh sách lớp: Ngày sinh, Điểm sinh viên, Điểm GVCN, Điểm Khoa, Điểm cuối." },
    ]);
  });

  it("finds the columns in any order and under title rows, with an Email column or without one", () => {
    const result = read([["TRƯỜNG ĐẠI HỌC VĂN LANG"], ["DANH SÁCH SINH VIÊN"], [],
      ["Email sinh viên", "Lớp học phần", "Tên", "Ngày sinh", "Ghi chú", "Họ lót", "STT", "Mã sinh viên"],
      ["an.2374802010991@vanlanguni.vn", "71K29CNTT99", "An", "01/02/2005", "", "Nguyễn Văn", "1", "2374802010991"],
      ["", "71K31CNTT99", "Bình", "03/04/2005", "Lớp trưởng", "Trần Thị", "2", "2574802010992"]]);
    expect(result.items.map((item) => [item.rows, item.studentCode, item.name, item.className, item.email, item.problems])).toEqual([
      [[5], "2374802010991", "Nguyễn Văn An", "71K29CNTT99", "an.2374802010991@vanlanguni.vn", []],
      [[6], "2574802010992", "Trần Thị Bình", "71K31CNTT99", null, []],
    ]);
    expect(result.notes.map((note) => note.text)).toContain("Bỏ qua 2 cột không dùng cho danh sách lớp: Ngày sinh, Ghi chú.");
  });

  it("refuses a list without one of the five columns, naming the ones missing; Ngày sinh is not needed", () => {
    expect(read([["STT", "Mã sinh viên", "Họ lót", "Tên", "Lớp học phần"], ["1", "2374802010991", "Nguyễn Văn", "An", "71K29CNTT99"]]).items)
      .toMatchObject([{ studentCode: "2374802010991", name: "Nguyễn Văn An", className: "71K29CNTT99", problems: [] }]);
    expect(() => read([["STT", "Mã sinh viên", "Họ lót", "Tên", "Ngày sinh", "Email"], ["1", "2374802010991", "Nguyễn Văn", "An", "01/02/2005", ""]]))
      .toThrow(missingRefusal(`Tệp thiếu cột Lớp học phần (dòng tiêu đề ở dòng 1 trang "Danh sách lớp"). Danh sách cần đủ các cột ${required}. Sửa tên cột cho giống tệp mẫu rồi chọn lại tệp.`));
    // The old template of EduPath AI: one name column.
    expect(() => read([["DANH SÁCH SINH VIÊN"], [], ["STT", "MSSV", "HỌ VÀ TÊN", "LỚP", "EMAIL", "GHI CHÚ"], ["1", "2374802010991", "Nguyễn Văn An", "71K29CNTT99", "", ""]]))
      .toThrow(missingRefusal(`Tệp thiếu cột Họ lót, Tên (dòng tiêu đề ở dòng 3 trang "Danh sách lớp"). Danh sách cần đủ các cột ${required}. `
        + "Cột Họ và tên cần tách thành hai cột Họ lót và Tên. Sửa tên cột cho giống tệp mẫu rồi chọn lại tệp."));
    expect(() => read([["Danh sách"], ["1", "2374802010991", "Nguyễn Văn An"]])).toThrow(missingRefusal(
      `Không tìm thấy dòng tiêu đề của danh sách sinh viên trong 20 dòng đầu của tệp. Danh sách cần đủ các cột ${required}. Sửa tên cột cho giống tệp mẫu rồi chọn lại tệp.`));
    expect(() => readRosterSheets([], null)).toThrow(expect.objectContaining({ code: "missing_roster_columns" }));
    expect(() => read([SCHOOL])).toThrow(expect.objectContaining({ code: "empty_workbook" }));
  });

  it("joins Họ lót and Tên, also under a merged Họ và tên on two header rows", () => {
    const merged = read([["DANH SÁCH LỚP"], ["STT", "Mã sinh viên", "Họ và tên", "Họ và tên", "Ngày sinh", "Lớp học phần"], ["", "", "Họ lót", "Tên", "", ""],
      ["1", "2374802010991", "Nguyễn Văn", "An", "01/02/2005", "71K29CNTT99"]]);
    expect(merged.items.map((item) => [item.rows, item.name])).toEqual([[[4], "Nguyễn Văn An"]]);
    expect(merged.notes.map((note) => note.text)).toContain("Bỏ qua 1 cột không dùng cho danh sách lớp: Ngày sinh.");
  });

  it("puts each student in the class of their row; an import for a class refuses the rows of another", () => {
    const rows = [SCHOOL.slice(0, 6), ["1", "2374802010991", "Nguyễn Văn", "An", "", "71K29CNTT99"], ["2", "2574802010996", "Phạm Văn", "Năm", "", "71k31 cntt99"],
      ["3", "2374802010993", "Lê Văn", "Cường", "", ""], ["4", "2374802010994", "Đỗ Thị", "Dung", "", "K29CNTT99"]];
    const all = read(rows);
    expect(all.items.map((item) => [item.className, item.problems])).toEqual([
      ["71K29CNTT99", []], ["71K31CNTT99", []], ["", ["Dòng 4, cột Lớp học phần: thiếu lớp."]], ["71K29CNTT99", []]]);
    expect(all.fileProblems).toEqual([]);
    const one = read(rows, "71K29CNTT99");
    expect(one.items.map((item) => [item.className, item.problems])).toEqual([
      ["71K29CNTT99", []],
      ["71K31CNTT99", ["Dòng 3, cột Lớp học phần: sinh viên thuộc lớp 71K31CNTT99, không phải lớp 71K29CNTT99 đang import."]],
      // A row without a class goes to the class of the import.
      ["71K29CNTT99", []], ["71K29CNTT99", []]]);
    expect(read([SCHOOL.slice(0, 6), ["1", "2374802010991", "Nguyễn Văn", "An", "", "CNTT99"]], "72K29CNTT99").items[0]).toMatchObject({ className: "72K29CNTT99", problems: [] });
    // A list of another class altogether is said once.
    expect(read([SCHOOL.slice(0, 6), ["1", "2574802010996", "Phạm Văn", "Năm", "", "71K31CNTT99"]], "71K29CNTT99").fileProblems).toEqual([
      "Tệp là danh sách lớp 71K31CNTT99, không phải lớp 71K29CNTT99 đang import. Chọn tệp danh sách của lớp 71K29CNTT99, "
      + "hoặc dùng nút Import danh sách sinh viên ở đầu bảng lớp để mỗi sinh viên vào đúng lớp ghi trong tệp."]);
  });

  it("names the row and the column of each problem", () => {
    const result = read([SCHOOL.slice(0, 6),
      ["1", "", "Không Có", "Mã", "", "71K29CNTT99"],
      ["2", "23748O2010993", "Sai", "Mã", "", "71K29CNTT99"],
      ["3", "2374802010994", "", "", "", "71K29CNTT99"],
      ["4", "2374802010995", "Chỉ Có Họ", "", "", "71K29CNTT99"],
      ["5", "2374802010996", "Lớp Thiếu", "Khóa", "", "CNTT99"],
      ["6", "2374802010997", "Lớp", "Học Phần", "", "231_71ITSE30903_01"],
      ["7", EXAMPLE_STUDENT_CODE, "Nguyễn Văn", "A", "01/01/2005", "71K29CNTT01"],
      ["8", "2.3748E+12", "Số", "Mũ", "", "71K29CNTT99"],
      ["9", "2374800000000", "Làm", "Tròn", "", "71K29CNTT99"],
      // International students: nine digits, two letters, three digits (user 2026-12-16), read in upper case.
      ["10", "237480299is991", "Mã", "Mười Bốn", "", "71K29CNTT99"],
      ["11", "207CT00991", "Sinh Viên", "K26", "", "71K26CNTT99"],
      ["12", "23748029IS991", "Mã", "Thiếu Số", "", "71K29CNTT99"],
    ]);
    expect(result.items.map((item) => item.problems)).toEqual([
      ["Dòng 2, cột Mã sinh viên: thiếu mã sinh viên."],
      ["Dòng 3, cột Mã sinh viên: “23748O2010993” không phải MSSV hợp lệ."],
      ["Dòng 4, cột Họ lót, Tên: thiếu họ và tên."],
      ["Dòng 5, cột Tên: thiếu tên."],
      ["Dòng 6, cột Lớp học phần: lớp CNTT99 chưa ghi khóa; ghi đủ mã lớp như 71K29CNTT01."],
      ["Dòng 7, cột Lớp học phần: “231_71ITSE30903_01” không phải mã lớp hợp lệ (ví dụ 71K29CNTT01)."],
      ["Dòng 8: dòng ví dụ của tệp mẫu; xóa dòng này trước khi import."],
      ["Dòng 9, cột Mã sinh viên: “2.3748E+12” là MSSV đã bị Excel đổi sang dạng số mũ nên mất các chữ số cuối."],
      ["Dòng 10, cột Mã sinh viên: 2374800000000 là MSSV đã bị Excel làm tròn từ dạng số mũ (các chữ số cuối đều là 0), không phải MSSV thật."],
      [],
      [],
      // Only the MSSV forms the sign-in reads can ever meet an account.
      ["Dòng 13, cột Mã sinh viên: “23748029IS991” không phải MSSV hợp lệ."],
    ]);
    expect(result.items[9]).toMatchObject({ studentCode: "237480299IS991", name: "Mã Mười Bốn", className: "71K29CNTT99" });
    expect(result.notes).toContainEqual({ tone: "warn", text: "2 dòng có MSSV đã bị Excel đổi sang dạng số mũ (như 2,37E+12) hoặc làm tròn nên mất số thật và không import được. "
      + "Hãy chọn thẳng tệp tải từ hệ thống của trường (chưa mở rồi lưu lại bằng Excel), hoặc định dạng cột Mã sinh viên là Text rồi gõ lại MSSV." });
  });

  it("passes over the footer after the last student (a total, the signatures) and says so", () => {
    const result = read([SCHOOL, an, ["Tổng cộng: 1 sinh viên", "Tổng cộng: 1 sinh viên", "", "", "", "", "", "", "", ""], ["", "", "Người lập bảng", "", "", "", "", "", "", ""]]);
    expect(result.items).toHaveLength(1);
    expect(result.notes).toContainEqual({ tone: "warn",
      text: "Bỏ qua 2 dòng cuối danh sách không có MSSV (dòng 3, 4): dòng tổng, chữ ký, ngày tháng. Nếu có sinh viên ở đó, ghi MSSV rồi chọn lại tệp." });
  });

  it("keeps an email only when it is the student's school mailbox, and says why one is not kept", () => {
    const header = [...SCHOOL.slice(0, 6), "Email"];
    const row = (code: string, first: string, email: string) => ["1", code, "Thử", first, "", "71K29CNTT99", email];
    const result = read([header,
      row("2374802010991", "An", "an.thu@gmail.com"),
      row("2374802010992", "Bình", "binh.2374802010999@vanlanguni.vn"),
      row("2374802010993", "Cường", "khong co"),
      row("2374802010994", "Dung", "chung@vanlanguni.vn"),
      row("2374802010995", "Em", "chung@vanlanguni.vn"),
      row("2374802010996", "Giang", "Giang.2374802010996@VANLANGUNI.VN"),
      row("237480299IS997", "Hà", "ha.237480299is997@vanlanguni.vn"),
      row("237480299IS998", "Khoa", "khoa.237480299is999@vanlanguni.vn")]);
    expect(result.items.map((item) => item.email)).toEqual([null, null, null, null, null, "giang.2374802010996@vanlanguni.vn",
      "ha.237480299is997@vanlanguni.vn", null]);
    expect(result.items.map((item) => item.warnings)).toEqual([
      ["Dòng 2, cột Email: an.thu@gmail.com không phải email sinh viên của trường (@vanlanguni.vn) nên không được lưu."],
      ["Dòng 3, cột Email: binh.2374802010999@vanlanguni.vn ghi MSSV 2374802010999, khác MSSV 2374802010992, nên không được lưu."],
      ["Dòng 4, cột Email: “khong co” không phải email hợp lệ nên không được lưu."],
      ["Dòng 5, cột Email: chung@vanlanguni.vn có ở nhiều sinh viên trong tệp (dòng 5, 6) nên không được lưu."],
      ["Dòng 6, cột Email: chung@vanlanguni.vn có ở nhiều sinh viên trong tệp (dòng 5, 6) nên không được lưu."],
      [],
      [],
      ["Dòng 9, cột Email: khoa.237480299is999@vanlanguni.vn ghi MSSV 237480299IS999, khác MSSV 237480299IS998, nên không được lưu."],
    ]);
  });

  it("reads one MSSV on two rows once, refuses it when the rows disagree, and keeps two students of the same STT and name", () => {
    const same = read([SCHOOL, an, [...an.slice(0, 2), "NGUYỄN VĂN", "AN", ...an.slice(4)]]);
    expect(same.items).toHaveLength(1);
    expect(same.items[0]).toMatchObject({ rows: [2, 3], problems: [], warnings: ["MSSV 2374802010991 lặp lại ở dòng 2, 3; sinh viên chỉ được nhập một lần."] });
    const differ = read([SCHOOL, an, [...an.slice(0, 3), "Ân", ...an.slice(4)]]);
    expect(differ.items[0]!.problems).toEqual(["MSSV 2374802010991 có ở nhiều dòng với thông tin khác nhau (dòng 2, 3); giữ lại một dòng đúng."]);
    // The school's lists may number two rows alike; two MSSVs are two students, whatever their names.
    const twins = read([SCHOOL, an, ["1", "2374802010993", "Nguyễn Văn ", "An", "05/06/2005", "71K29CNTT99", "", "", "", ""]]);
    expect(twins.items.map((item) => [item.studentCode, item.name, item.problems, item.warnings])).toEqual([
      ["2374802010991", "Nguyễn Văn An", [], []], ["2374802010993", "Nguyễn Văn An", [], []]]);
  });

  it("writes names typed in capitals as names and leaves the others alone", () => {
    expect(nameCase("NGUYỄN VĂN AN")).toBe("Nguyễn Văn An");
    expect(nameCase("Nguyễn văn An")).toBe("Nguyễn văn An");
  });
});

describe("the sample tệp and the .xlsx reader", () => {
  it("writes the five columns of a class list and the optional Email, and reads its own template (the example row refused)", async () => {
    const buffer = await rosterTemplate("71K29CNTT99");
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer as never);
    expect(book.worksheets.map((one) => one.name)).toEqual(["Danh sách lớp", "Hướng dẫn"]);
    expect((book.getWorksheet("Danh sách lớp")!.getRow(1).values as unknown[]).slice(1)).toEqual([...ROSTER_TEMPLATE_HEADER, ROSTER_TEMPLATE_EMAIL]);
    expect(ROSTER_TEMPLATE_HEADER).toEqual(["STT", "Mã sinh viên", "Họ lót", "Tên", "Lớp học phần"]);
    const template = await readRosterWorkbook(buffer, null);
    expect(template.items).toEqual([{ rows: [2], studentCode: EXAMPLE_STUDENT_CODE, name: "Nguyễn Văn A", className: "71K29CNTT99",
      email: `a.${EXAMPLE_STUDENT_CODE}@vanlanguni.vn`, problems: ["Dòng 2: dòng ví dụ của tệp mẫu; xóa dòng này trước khi import."], warnings: [] }]);
    expect(template.notes).toEqual([{ tone: "info", text: 'Đọc trang tính "Danh sách lớp".' }]);
    expect((await readRosterWorkbook(await rosterTemplate(), null)).items[0]!.className).toBe("71K29CNTT01");
  }, 30_000);

  it("reads a workbook's columns in its own order and never the other columns or a hidden sheet", async () => {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    const list = workbook.addWorksheet("DS lớp");
    list.addRow(["DANH SÁCH SINH VIÊN"]);
    list.addRow(["Lớp học phần", "STT", "Mã sinh viên", "Họ lót", "Tên", "Ngày sinh", "Điện thoại", "Điểm cuối"]);
    list.addRow(["71K29CNTT99", 1, 2374802010991, "Nguyễn Văn", "An", new Date("2005-02-01"), "0900000001", 81]);
    const hidden = workbook.addWorksheet("Ẩn");
    hidden.state = "hidden";
    hidden.addRow(SCHOOL);
    hidden.addRow(["1", "2374802010998", "Không", "Đọc", "", "71K29CNTT99"]);
    const result = await readRosterWorkbook(Buffer.from(await workbook.xlsx.writeBuffer()), null);
    expect(result.items).toEqual([{ rows: [3], studentCode: "2374802010991", name: "Nguyễn Văn An", className: "71K29CNTT99", email: null, problems: [], warnings: [] }]);
    expect(JSON.stringify(result.items)).not.toMatch(/0900000001|2005-02-01|Không Đọc/);
    expect(result.notes.map((note) => note.text)).toEqual(['Đọc trang tính "DS lớp".', "Bỏ qua 3 cột không dùng cho danh sách lớp: Ngày sinh, Điện thoại, Điểm cuối.",
      "Không đọc 1 trang tính đang ẩn."]);
  }, 30_000);

  it("refuses a file that is no .xlsx, an Excel 97–2003 workbook and a tệp with nothing to read, saying why", async () => {
    await expect(readRosterWorkbook(Buffer.from("MSSV,Họ và tên\n"), null)).rejects.toMatchObject({ code: "invalid_workbook" });
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]);
    await expect(readRosterWorkbook(ole, null)).rejects.toMatchObject({ code: "legacy_workbook" });
    const { default: ExcelJS } = await import("exceljs");
    const hidden = new ExcelJS.Workbook();
    const only = hidden.addWorksheet("DS");
    only.state = "hidden";
    only.addRow(SCHOOL);
    await expect(readRosterWorkbook(Buffer.from(await hidden.xlsx.writeBuffer()), null)).rejects.toMatchObject({ code: "empty_workbook",
      details: { message: "Mọi trang tính của tệp đang ẩn nên không đọc được: hiện trang tính có danh sách (Unhide) rồi chọn lại tệp." } });
    const headerOnly = new ExcelJS.Workbook();
    headerOnly.addWorksheet("DS").addRow(SCHOOL);
    await expect(readRosterWorkbook(Buffer.from(await headerOnly.xlsx.writeBuffer()), null)).rejects.toMatchObject({ code: "empty_workbook",
      details: { message: "Tệp Excel chưa có sinh viên nào dưới dòng tiêu đề. Điền danh sách theo tệp mẫu rồi chọn lại tệp." } });
    const partial = new ExcelJS.Workbook();
    partial.addWorksheet("DS").addRow(["STT", "Mã sinh viên", "Họ lót", "Tên"]);
    await expect(readRosterWorkbook(Buffer.from(await partial.xlsx.writeBuffer()), null)).rejects.toMatchObject({ code: "missing_roster_columns", details: {
      message: `Tệp thiếu cột Lớp học phần (dòng tiêu đề ở dòng 1 trang "DS"). Danh sách cần đủ các cột ${required}. Sửa tên cột cho giống tệp mẫu rồi chọn lại tệp.` } });
  }, 30_000);

  it("reads hidden rows with a note and counts rows by their values, not by borders drawn far below", async () => {
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    const one = book.addWorksheet("DS");
    one.addRow(SCHOOL.slice(0, 6));
    one.addRow(["1", "2374802010991", "Nguyễn Văn", "An", "", "71K29CNTT99"]);
    one.addRow(["2", "2374802010992", "Trần Thị", "Bình", "", "71K29CNTT99"]).hidden = true;
    one.getCell("A6000").border = { top: { style: "thin" } };
    const result = await readRosterWorkbook(Buffer.from(await book.xlsx.writeBuffer()), null);
    expect(result.items.map((item) => item.studentCode)).toEqual(["2374802010991", "2374802010992"]);
    expect(result.notes).toContainEqual({ tone: "warn", text: 'Trang "DS" có 1 dòng đang ẩn (dòng 3) vẫn được đọc; xóa các dòng đó nếu không phải sinh viên của lớp.' });
  }, 30_000);
});

describe("the school's list as it is downloaded (.xls, a web page)", () => {
  // Made-up students in the layout of the school's Điểm rèn luyện lists: a bare HTML table under an .xls name.
  const page = (rows: string, header = SCHOOL) => Buffer.from(`<table cellspacing="0" rules="all" border="1" style="border-collapse:collapse;">
\t<tr>
\t\t${header.map((text) => `<td>${text}</td>`).join("")}
\t</tr>${rows}
</table>`, "utf8");
  const row = (stt: number, code: string, last: string, first: string, born: string, className = "71K29CNTT99", attrs = "") => `<tr>
\t\t<td>${stt}</td><td${attrs}>${code}</td><td>${last}</td><td>${first}</td><td>${born}</td><td>${className}</td><td>0.00</td><td>0.00</td><td>0.00</td><td>&nbsp;</td>
\t</tr>`;

  it("reads its students, passes over the score columns and never keeps the birth dates", async () => {
    const result = await readRosterWorkbook(page(row(1, "2374802010991", "Nguyễn Văn ", "An", "01/02/2005")
      + row(2, "2374802010992", "Tr&#7847;n Th&#7883; ", "B&igrave;nh", "03/04/2005") + row(3, "207CT00993", "Lê Văn ", "Cường", "05/06/2002")), null);
    expect(result.items).toEqual([
      { rows: [2], studentCode: "2374802010991", name: "Nguyễn Văn An", className: "71K29CNTT99", email: null, problems: [], warnings: [] },
      { rows: [3], studentCode: "2374802010992", name: "Trần Thị Bình", className: "71K29CNTT99", email: null, problems: [], warnings: [] },
      { rows: [4], studentCode: "207CT00993", name: "Lê Văn Cường", className: "71K29CNTT99", email: null, problems: [], warnings: [] },
    ]);
    expect(result.fileProblems).toEqual([]);
    expect(result.notes).toEqual([{ tone: "info", text: "Bỏ qua 5 cột không dùng cho danh sách lớp: Ngày sinh, Điểm sinh viên, Điểm GVCN, Điểm Khoa, Điểm cuối." }]);
    expect(JSON.stringify(result)).not.toMatch(/2005|2002/);
  });

  it("reads the columns in any order, and refuses a list without one of the five", async () => {
    const moved = ["Lớp học phần", "Họ lót", "Tên", "STT", "Ngày sinh", "Mã sinh viên"];
    const result = await readRosterWorkbook(page("<tr><td>71K29CNTT99</td><td>Nguyễn Văn</td><td>An</td><td>1</td><td>01/02/2005</td><td>2374802010991</td></tr>", moved), null);
    expect(result.items.map((item) => [item.studentCode, item.name, item.className])).toEqual([["2374802010991", "Nguyễn Văn An", "71K29CNTT99"]]);
    await expect(readRosterWorkbook(page(row(1, "2374802010991", "Nguyễn Văn", "An", ""), SCHOOL.filter((text) => text !== "Lớp học phần")), null))
      .rejects.toMatchObject({ code: "missing_roster_columns", details: { message: expect.stringMatching(/^Tệp thiếu cột Lớp học phần \(dòng tiêu đề ở dòng 1\)\./) } });
  });

  it("refuses the rows of another class for an import of one class, and an MSSV shown in scientific notation unless Excel kept its value", async () => {
    const other = await readRosterWorkbook(page(row(1, "2374802010991", "Nguyễn Văn", "An", "01/02/2005")), "71K29CNTT98");
    expect(other.items[0]!.problems).toEqual(["Dòng 2, cột Lớp học phần: sinh viên thuộc lớp 71K29CNTT99, không phải lớp 71K29CNTT98 đang import."]);
    expect(other.fileProblems).toHaveLength(1);
    const shortened = await readRosterWorkbook(page(row(1, "2.3748E+12", "Nguyễn Văn", "An", "01/02/2005")
      + row(2, "2.3748E+12", "Trần Thị", "Bình", "03/04/2005", "71K29CNTT99", ' x:num="2374802010992"')), null);
    expect(shortened.items.map((item) => [item.studentCode, item.problems])).toEqual([
      ["2.3748E+12", ["Dòng 2, cột Mã sinh viên: “2.3748E+12” là MSSV đã bị Excel đổi sang dạng số mũ nên mất các chữ số cuối."]],
      ["2374802010992", []],
    ]);
  });

  it("places merged header cells as Excel shows them, reads UTF-16 and names a hidden row", async () => {
    const html = `<table><tr><th rowspan="2">STT</th><th rowspan=2>Mã sinh viên</th><th colspan="2">Họ và tên</th><th rowspan="2">Ngày sinh</th><th rowspan="2">Lớp học phần</th></tr>
<tr><th>Họ lót</th><th>Tên</th></tr><tr><td>1</td><td>2374802010991</td><td>Nguyễn Văn</td><td>An</td><td></td><td>71K29CNTT99</td></tr>
<tr style="display:none"><td>2</td><td>2374802010992</td><td>Trần Thị</td><td>Bình</td><td></td><td>71K29CNTT99</td></tr>
<![if supportMisalignedColumns]><tr height=0 style='display:none'><td width=36></td><td width=90></td></tr><![endif]></table>`;
    const result = await readRosterWorkbook(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(html, "utf16le")]), null);
    expect(result.items.map((item) => [item.rows, item.studentCode, item.name])).toEqual([[[3], "2374802010991", "Nguyễn Văn An"], [[4], "2374802010992", "Trần Thị Bình"]]);
    expect(result.notes).toContainEqual({ tone: "warn", text: "Tệp có 1 dòng đang ẩn (dòng 4) vẫn được đọc; xóa các dòng đó nếu không phải sinh viên của lớp." });
  });

  it("says how to get a readable tệp when the .xls was saved again by Excel as a web page", async () => {
    // The main tệp of a list opened from the school's .xls and saved by Excel: only a frameset, the sheet in the folder beside it.
    const name = "DanhSachDiemRenLuyenLop71K29CNTT99NamHoc2026-2027HocKyHK01";
    const frameset = Buffer.from(`<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta name="Excel Workbook Frameset">
<meta name=Generator content="Microsoft Excel 15"><link rel=File-List href="${name}_files/filelist.xml"><link id="shLink" href="${name}_files/sheet001.htm">
</head><frameset rows="*,39" border=0 width=0 frameborder=no framespacing=0><frame src="${name}_files/sheet001.htm" name="frSheet">
<frame src="${name}_files/tabstrip.htm" name="frTabs"><noframes><body><p>This page uses frames.</p></body></noframes></frameset></html>`, "utf8");
    await expect(readRosterWorkbook(frameset, null)).rejects.toMatchObject({ code: "web_page_frameset", details: { message:
      `Tệp .xls này đã được Excel lưu lại dạng trang web nên chỉ còn phần khung; danh sách nằm ở thư mục “${name}_files” bên cạnh và MSSV trong đó thường đã bị `
      + "đổi sang dạng số mũ (mất số). Hãy tải lại danh sách từ hệ thống của trường rồi chọn thẳng tệp .xls vừa tải (không mở rồi lưu lại bằng Excel), hoặc điền danh sách theo tệp mẫu." } });
    const mhtml = Buffer.from("MIME-Version: 1.0\r\nX-Document-Type: Workbook\r\nContent-Type: multipart/related; boundary=\"----=_NextPart\"\r\n\r\n", "utf8");
    await expect(readRosterWorkbook(mhtml, null)).rejects.toMatchObject({ code: "web_page_workbook" });
    await expect(readRosterWorkbook(Buffer.from("<html><body><p>Không có bảng</p></body></html>"), null)).rejects.toMatchObject({ code: "empty_workbook" });
  });
});

describe("planning an import", () => {
  const sheetOf = (items: Partial<RosterSheet["items"][number]>[]): RosterSheet => ({
    rows: items.length, fileProblems: [], notes: [], sheets: ["Danh sách lớp"],
    items: items.map((item, index) => ({ rows: [index + 2], studentCode: `237480201099${index}`, name: `Sinh Viên ${index}`, className: "71K29CNTT99", email: null,
      problems: [], warnings: [], ...item })),
  });

  it("adds a student nobody knows, keeps the same details unchanged and updates what changed", () => {
    const { preview, plan } = planRoster("ds.xlsx", sheetOf([
      { studentCode: "2374802010990" },
      { studentCode: "2374802010991", name: "Sinh Viên 1" },
      { studentCode: "2374802010992", name: "Tên Mới", email: "moi.2374802010992@vanlanguni.vn" },
    ]), lookups({ listed: new Map([
      ["2374802010991", { name: "Sinh Viên 1", className: "71K29CNTT99", email: null }],
      ["2374802010992", { name: "Tên Cũ", className: "71K29CNTT99", email: "cu.2374802010992@vanlanguni.vn" }],
    ]) }));
    expect(preview.items.map((item) => [item.status, item.changes])).toEqual([
      ["add", ["Thêm vào danh sách lớp 71K29CNTT99"]],
      ["unchanged", []],
      ["update", ["Đổi họ và tên: Tên Cũ → Tên Mới", "Đổi email: cu.2374802010992@vanlanguni.vn → moi.2374802010992@vanlanguni.vn"]],
    ]);
    expect(plan.map((item) => item.write?.studentCode ?? null)).toEqual(["2374802010990", null, "2374802010992"]);
    expect(preview.summary).toEqual({ add: 1, update: 1, unchanged: 1, error: 0, classes: 1, moved: 0, signedIn: 0 });
    expect(preview.items[0]).toMatchObject({ cohort: "K29", signedIn: false });
  });

  it("refuses the students of a class the advisor does not advise; admins and Ban chủ nhiệm khoa import any class", () => {
    const file = sheetOf([{ className: "71K29CNTT05" }, { className: "71K31CNTT99" }]);
    const own = planRoster("ds.xlsx", file, lookups());
    expect(own.preview.items.map((item) => [item.status, item.problems])).toEqual([
      ["error", ["Lớp 71K29CNTT05 không thuộc các lớp bạn phụ trách nên không import được sinh viên này."]],
      ["add", []],
    ]);
    expect(own.plan[0]!.write).toBeNull();
    expect(planRoster("ds.xlsx", file, lookups({ allowedClasses: null })).preview.items.map((item) => item.status)).toEqual(["add", "add"]);
    // An account that advises no class imports nothing.
    expect(planRoster("ds.xlsx", file, lookups({ allowedClasses: new Set() })).preview.summary.error).toBe(2);
  });

  it("shows a student of another class as a change, naming that class's advisor, and moves them", () => {
    const { preview, plan } = planRoster("ds.xlsx", sheetOf([{ studentCode: "2374802010990" }, { studentCode: "2374802010991" }, { studentCode: "2374802010992" }]), lookups({
      listed: new Map([["2374802010990", { name: "Sinh Viên 0", className: "71K29CNTT98", email: null }]]),
      accounts: new Map([["2374802010991", { className: "71K29CNTT98", signedIn: true }], ["2374802010992", { className: "71K29CNTT99", signedIn: true }]]),
    }));
    expect(preview.items.map((item) => [item.status, item.signedIn, item.changes])).toEqual([
      ["update", false, ["Chuyển từ lớp 71K29CNTT98 (cố vấn Trần Thử Một) sang lớp 71K29CNTT99"]],
      ["update", true, ["Chuyển từ lớp 71K29CNTT98 (cố vấn Trần Thử Một) sang lớp 71K29CNTT99"]],
      // Signed in and in this class already: the account is the class's entry, nothing to store.
      ["unchanged", true, []],
    ]);
    expect(plan.map((item) => item.write?.className ?? null)).toEqual(["71K29CNTT99", "71K29CNTT99", null]);
    expect(preview.summary).toMatchObject({ update: 2, unchanged: 1, moved: 2, signedIn: 2 });
  });

  it("does not count as signed in a student whose account was made when their page was opened before that (075)", () => {
    const { preview, plan } = planRoster("ds.xlsx", sheetOf([{ studentCode: "2374802010990", name: "Sinh Viên Đổi Tên" }]), lookups({
      listed: new Map([["2374802010990", { name: "Sinh Viên 0", className: "71K29CNTT99", email: null }]]),
      accounts: new Map([["2374802010990", { className: "71K29CNTT99", signedIn: false }]]),
    }));
    expect(preview.items.map((item) => [item.status, item.signedIn, item.changes])).toEqual([["update", false, ["Đổi họ và tên: Sinh Viên 0 → Sinh Viên Đổi Tên"]]]);
    expect(preview.summary.signedIn).toBe(0);
    expect(plan[0]!.write).toMatchObject({ studentCode: "2374802010990", name: "Sinh Viên Đổi Tên" });
  });

  it("keeps the stored email when the file has none and never stores another student's email", () => {
    const { preview, plan } = planRoster("ds.xlsx", sheetOf([
      { studentCode: "2374802010990", email: null },
      { studentCode: "2374802010991", email: "x.2374802010991@vanlanguni.vn" },
    ]), lookups({
      listed: new Map([["2374802010990", { name: "Sinh Viên 0", className: "71K29CNTT99", email: "cu.2374802010990@vanlanguni.vn" }]]),
      emailOwners: new Map([["x.2374802010991@vanlanguni.vn", "2374802010888"]]),
    }));
    expect(preview.items[0]).toMatchObject({ status: "unchanged", email: "cu.2374802010990@vanlanguni.vn" });
    expect(preview.items[1]).toMatchObject({ status: "add", email: null,
      warnings: ["Email x.2374802010991@vanlanguni.vn đang là email của sinh viên MSSV 2374802010888 nên không được lưu cho sinh viên này."] });
    expect(plan[1]!.write).toMatchObject({ email: null });
  });

  it("re-importing the same file changes nothing", () => {
    const file = sheetOf([{ studentCode: "2374802010990", email: "a.2374802010990@vanlanguni.vn" }]);
    const first = planRoster("ds.xlsx", file, lookups());
    const stored = first.plan[0]!.write!;
    const again = planRoster("ds.xlsx", file, lookups({ listed: new Map([[stored.studentCode, { name: stored.name, className: stored.className, email: stored.email }]]),
      emailOwners: new Map([[stored.email!, stored.studentCode]]) }));
    expect(again.preview.items.map((item) => item.status)).toEqual(["unchanged"]);
    expect(again.plan[0]!.write).toBeNull();
  });
});

describe("the class of a student in SQL", () => {
  it("takes the class of the student's class list row first, by the MSSV", () => {
    const sql = classCodeSql("sp", "su");
    expect(sql.startsWith("COALESCE((SELECT class_list.class_name FROM ad_class_students class_list WHERE class_list.student_code = sp.student_code),")).toBe(true);
    expect(sql).not.toMatch(/(^|[^a-z_])[pu]\./);
  });
});

import { describe, expect, it } from "vitest";
import { codeKey, escapeRegExp, foldName, foldText, joinVi, searchTerm, upperFirst } from "./text";

describe("shared text helpers", () => {
  it("folds Vietnamese marks and đ for matching", () => {
    expect(foldText("Đồ án Tốt nghiệp")).toBe("do an tot nghiep");
    expect(foldText("ĐIỂM TB HỌC KỲ")).toBe("diem tb hoc ky");
    expect(foldText("  Cà  phê ")).toBe("  ca  phe ");
  });
  it("reads a search box without the spaces around it", () => {
    expect(searchTerm("  Advanced Databases ")).toBe("advanced databases");
    expect(searchTerm("  CAFÉ DỮ LIỆU ")).toBe("cafe du lieu");
  });
  it("folds names like the API", () => {
    expect(foldName("  Đọc   hiểu Tài liệu ")).toBe("doc hieu tai lieu");
  });
  it("compares course codes whatever the capitals and the spaces around", () => {
    expect(codeKey(" 71itse30903 ")).toBe("71ITSE30903");
  });
  it("escapes what a regular expression would read as syntax", () => {
    expect(new RegExp(escapeRegExp("C++ (nâng cao)")).test("Lập trình C++ (nâng cao)")).toBe(true);
    expect(escapeRegExp("a.b*c")).toBe("a\\.b\\*c");
  });
  it("joins a list the Vietnamese way", () => {
    expect(joinVi([])).toBe("");
    expect(joinVi(["A"])).toBe("A");
    expect(joinVi(["A", "B"])).toBe("A và B");
    expect(joinVi(["A", "B", "C"])).toBe("A, B và C");
  });
  it("capitalises the first letter only", () => {
    expect(upperFirst("khóa K29, ngành CNTT")).toBe("Khóa K29, ngành CNTT");
    expect(upperFirst("đồ án")).toBe("Đồ án");
    expect(upperFirst("")).toBe("");
  });
});

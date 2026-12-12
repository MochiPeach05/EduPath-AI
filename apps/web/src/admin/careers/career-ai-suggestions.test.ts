import { describe, expect, it } from "vitest";
import {
  applyItems, hasEdits, requestErrorMessage, rowsFromSuggestion, similarLinkedSkillOf, validateRows,
  type CareerAiSuggestionItem,
} from "./career-ai-suggestions";

const catalog = [
  { id: "s-sql", name: "SQL" },
  { id: "s-py", name: "Lập trình Python" },
  { id: "s-viz", name: "Trực quan hóa dữ liệu" },
];
const item = (patch: Partial<CareerAiSuggestionItem>): CareerAiSuggestionItem => ({
  index: 0, skillId: "s-sql", skillName: "SQL", isNewSkill: false, alreadyLinked: false, similarLinkedSkill: null, isRequired: false,
  title: "Viết truy vấn SQL để trích xuất dữ liệu", description: "Dùng hằng ngày.", reason: "Cốt lõi của nghề.", ...patch,
});
const items = [
  item({}),
  item({ index: 1, skillId: "s-py", skillName: "Lập trình Python", isRequired: true }),
  item({ index: 2, skillId: "s-viz", skillName: "Trực quan hóa dữ liệu", alreadyLinked: true }),
  item({ index: 3, skillId: null, skillName: "Kể chuyện bằng dữ liệu", isNewSkill: true }),
];

describe("career AI suggestion helpers", () => {
  it("maps request errors to Vietnamese messages", () => {
    expect(requestErrorMessage("ai_queue_full")).toBe("Hàng đợi AI đang đầy. Vui lòng thử lại sau ít phút.");
    expect(requestErrorMessage("requirement_exists", ["SQL", "Python"])).toBe("Các kỹ năng sau đã được liên kết với vị trí nghề nghiệp này: SQL, Python.");
    // 2026-12-12: a vị trí nghề nghiệp takes only skills some course teaches.
    expect(requestErrorMessage("skill_not_taught", ["Power BI"])).toBe("Các kỹ năng sau chưa có học phần nào nên chưa thêm được vào vị trí nghề nghiệp: Power BI. Hãy bỏ chọn các dòng này, hoặc liên kết kỹ năng với học phần trong Cấu hình kỹ năng môn học trước.");
    expect(requestErrorMessage("skill_not_taught")).toBe("Kỹ năng chưa có học phần nào trong Cấu hình kỹ năng môn học. Hãy liên kết kỹ năng với ít nhất một học phần trước khi thêm vào vị trí nghề nghiệp.");
    // The API answers a bad body under /requirements/ai-suggestions with invalid_ai_suggestion.
    expect(requestErrorMessage("invalid_ai_suggestion")).toBe("Thông tin chưa hợp lệ. Kiểm tra kỹ năng, nội dung yêu cầu và mô tả của các dòng đã chọn.");
    expect(requestErrorMessage("insufficient_role")).toBe("Bạn không còn quyền thực hiện thao tác này.");
    // Without a code of these pages the shared admin texts word the status (admin-errors.ts, QA 2026-11-04).
    expect(requestErrorMessage(null)).toBe("Hệ thống đang bận hoặc gặp lỗi. Vui lòng thử lại sau.");
    expect(requestErrorMessage("something_new", [], 400)).toBe("Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.");
    expect(requestErrorMessage(null, [], 0)).toBe("Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.");
  });
  it("ticks catalog rows, leaves new skills and linked skills unticked", () => {
    const rows = rowsFromSuggestion(items);
    expect(rows.map((row) => row.checked)).toEqual([true, true, false, false]);
    expect(rows[3]).toMatchObject({ skillId: null, isNewSkill: true, skillName: "Kể chuyện bằng dữ liệu" });
    // 2026-12-12: the new name has no course, so it cannot be ticked; nor can a catalog skill no course teaches.
    expect(validateRows(rows, [], catalog)).toMatchObject({ valid: true, selected: 2, selectable: 2, required: 1 });
    const untaught = catalog.map((skill) => skill.id === "s-py" ? { ...skill, taught: false } : { ...skill, taught: true });
    expect(validateRows(rows, [], untaught)).toMatchObject({ valid: true, selected: 1, selectable: 1, required: 0 });
  });
  it("leaves rows close to a linked skill unticked and names that skill while the row is unchanged", () => {
    const similar = [
      item({ index: 0, skillId: "s-sql", skillName: "SQL", similarLinkedSkill: null }),
      item({ index: 1, skillId: "s-py", skillName: "Lập trình Python", similarLinkedSkill: "Python" }),
      item({ index: 2, skillId: "s-viz", skillName: "Trực quan hóa dữ liệu", alreadyLinked: true }),
      item({ index: 3, skillId: null, skillName: "Phân tích và quản lý yêu cầu", isNewSkill: true, similarLinkedSkill: "Phân tích yêu cầu" }),
    ];
    const rows = rowsFromSuggestion(similar);
    expect(rows.map((row) => row.checked)).toEqual([true, false, false, false]);
    expect(rows.map((row) => similarLinkedSkillOf(row, similar))).toEqual([null, "Python", null, "Phân tích yêu cầu"]);
    // Ticking it anyway keeps the hint; another skill or another name drops it.
    expect(similarLinkedSkillOf({ ...rows[1]!, checked: true }, similar)).toBe("Python");
    expect(similarLinkedSkillOf({ ...rows[1]!, skillId: "s-sql" }, similar)).toBeNull();
    expect(similarLinkedSkillOf({ ...rows[3]!, skillName: " phan tich va quan ly  yeu cau " }, similar)).toBe("Phân tích yêu cầu");
    expect(similarLinkedSkillOf({ ...rows[3]!, skillName: "Quản lý phạm vi dự án" }, similar)).toBeNull();
    expect(validateRows(rows, [], catalog)).toMatchObject({ valid: true, selected: 1, selectable: 2 });
  });
  it("flags missing titles, missing names, repeated and linked skills on ticked rows only", () => {
    const rows = rowsFromSuggestion(items);
    rows[0] = { ...rows[0]!, title: "  " };
    rows[1] = { ...rows[1]!, skillId: "s-sql" };
    rows[3] = { ...rows[3]!, checked: true, skillName: "" };
    const check = validateRows(rows, [], catalog);
    expect(check.valid).toBe(false);
    expect(check.errors["row-0"]).toEqual(["Kỹ năng này được chọn ở nhiều dòng.", "Nhập nội dung yêu cầu."]);
    expect(check.errors["row-1"]).toEqual(["Kỹ năng này được chọn ở nhiều dòng."]);
    // A new name no course teaches is never ticked, so it is not checked either (2026-12-12).
    expect(check.errors["row-3"]).toBeUndefined();
    expect(check.errors["row-2"]).toBeUndefined();
    rows[1] = { ...rows[1]!, checked: false };
    expect(validateRows(rows, [], catalog).errors["row-0"]).toEqual(["Nhập nội dung yêu cầu."]);
  });
  it("treats a new name equal to a catalog skill as that skill, and checks the career links", () => {
    const rows = rowsFromSuggestion(items).map((row) => row.isNewSkill ? { ...row, checked: true, skillName: "sql " } : row);
    expect(validateRows(rows, [], catalog).errors["row-3"]).toEqual(["Kỹ năng này được chọn ở nhiều dòng."]);
    const linked = validateRows(rowsFromSuggestion(items), [{ skillId: "s-py", skillName: "Lập trình Python" }], catalog);
    expect(linked.errors["row-1"]).toEqual(["Kỹ năng này đã được liên kết với vị trí nghề nghiệp này."]);
    const byName = rowsFromSuggestion(items).map((row) => row.isNewSkill ? { ...row, checked: true, skillName: "Ke chuyen bang du lieu" } : row);
    const withStory = [...catalog, { id: "old", name: "Kể chuyện bằng dữ liệu", taught: true }];
    expect(validateRows(byName, [{ skillId: "old", skillName: "Kể chuyện bằng dữ liệu" }], withStory).errors["row-3"]).toEqual(["Kỹ năng này đã được liên kết với vị trí nghề nghiệp này."]);
  });
  it("sends only ticked rows whose skill some course teaches, with their source index (2026-12-12)", () => {
    const rows = rowsFromSuggestion(items).map((row) => row.isNewSkill ? { ...row, checked: true, title: " Kể chuyện bằng dữ liệu cho lãnh đạo " } : row);
    const sql = { skillId: "s-sql", skillName: "", title: "Viết truy vấn SQL để trích xuất dữ liệu", description: "Dùng hằng ngày.", isRequired: false, sourceIndex: 0 };
    const python = { skillId: "s-py", skillName: "", title: "Viết truy vấn SQL để trích xuất dữ liệu", description: "Dùng hằng ngày.", isRequired: true, sourceIndex: 1 };
    // The new name has no course, so it stays out.
    expect(applyItems(rows, catalog)).toEqual([sql, python]);
    // So does a catalog skill no course teaches.
    expect(applyItems(rows, catalog.map((skill) => skill.id === "s-sql" ? { ...skill, taught: false } : skill))).toEqual([python]);
    // A new name equal to a taught catalog skill goes as a name; the server takes it as that skill.
    const withStory = [...catalog, { id: "s-story", name: "Kể chuyện bằng dữ liệu", taught: true }];
    expect(applyItems(rows, withStory)).toEqual([sql, python,
      { skillId: null, skillName: "Kể chuyện bằng dữ liệu", title: "Kể chuyện bằng dữ liệu cho lãnh đạo", description: "Dùng hằng ngày.", isRequired: false, sourceIndex: 3 }]);
  });
  it("notices edits, untick and removals", () => {
    const rows = rowsFromSuggestion(items);
    expect(hasEdits(rows, items)).toBe(false);
    expect(hasEdits(rows.slice(1), items)).toBe(true);
    expect(hasEdits(rows.map((row, at) => at === 0 ? { ...row, checked: false } : row), items)).toBe(true);
    expect(hasEdits(rows.map((row, at) => at === 1 ? { ...row, description: "Khác" } : row), items)).toBe(true);
  });
});

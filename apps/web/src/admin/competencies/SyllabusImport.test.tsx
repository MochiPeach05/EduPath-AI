import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { batchText, SyllabusCell, SyllabusSection, syllabusStateText } from "./SyllabusImport";
import { CompetencyCoursesTab } from "./CompetencyCourses";
import type { CompetencyCourse, SyllabusBatch, SyllabusDetail } from "./competency-types";

const liveData = vi.hoisted(() => vi.fn());
vi.mock("../../shared/use-live-data", () => ({ useLiveData: liveData }));

// Đề cương chi tiết (AD-SYL-01…07, 2026-12-03); synthetic courses and files only.
const course: CompetencyCourse = { id: "c-web", code: "71ITSE30503", name: "Lập trình ứng dụng Web", credits: 3, type: "BB", block: "", specialty: "", cohorts: ["K29", "K30"],
  status: "active", configId: "cfg", version: "v1", skillCount: 3, totalWeight: 1, mergedFrom: [],
  syllabus: { filename: "DCCT_LapTrinhWeb.docx", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileSize: 95_000,
    importedAt: "2026-12-03T03:00:00.000Z", state: "done", errorCode: null } };

describe("đề cương chi tiết", () => {
  it("puts the download link in the course's row, with the file and what the AI did", () => {
    const html = renderToStaticMarkup(createElement(SyllabusCell, { course }));
    expect(html).toContain('href="/api/admin/competencies/courses/c-web/syllabus" download="DCCT_LapTrinhWeb.docx"');
    expect(html).toContain("Tải về</a>");
    expect(html).toContain("Word · 93 KB · 10:00 03/12/2026");
    expect(html).toContain('<small class="comp-syllabus-state comp-syllabus-done">Đã cập nhật kỹ năng</small>');
    expect(renderToStaticMarkup(createElement(SyllabusCell, { course: { ...course, syllabus: null } }))).toContain("Chưa có");
  });

  it("words every state, a failure with its reason", () => {
    expect(syllabusStateText({ state: "reading", errorCode: null })).toBe("AI đang đọc chuẩn đầu ra…");
    expect(syllabusStateText({ state: "failed", errorCode: "no_outcomes" })).toBe("AI chưa xử lý được: đề cương không có chuẩn đầu ra đọc được");
    expect(syllabusStateText({ state: "done", errorCode: null }, { status: "empty", items: [] })).toBe("AI không thấy kỹ năng phù hợp trong danh mục; giữ cấu hình cũ");
  });

  it("tells how far an import is and which skills it added", () => {
    const batch: SyllabusBatch = { id: "b", phase: "reading", createdAt: "2026-12-03T03:00:00.000Z", finishedAt: null, createdBy: null, catalogError: null,
      total: 36, reading: 20, waiting: 12, linking: 0, done: 0, failed: 0, unreadable: 1, stored: 0, addedSkills: [] };
    expect(batchText(batch)).toBe("AI đang đọc chuẩn đầu ra: xong 15/35 đề cương.");
    expect(batchText({ ...batch, phase: "catalog" })).toContain("thêm kỹ năng còn thiếu");
    expect(batchText({ ...batch, phase: "linking", reading: 0, waiting: 0, linking: 5, done: 28, failed: 2 })).toBe("AI đang cập nhật kỹ năng: xong 30/35 môn.");
    expect(batchText({ ...batch, phase: "done", reading: 0, waiting: 0, done: 33, failed: 2, addedSkills: ["Phân tích độ phức tạp thuật toán"] }))
      .toBe("33 môn đã cập nhật kỹ năng, 2 môn AI chưa xử lý được, 1 file không đọc được nội dung. Đã thêm 1 kỹ năng vào Cấu hình năng lực: Phân tích độ phức tạp thuật toán.");
  });

  it("shows in Xem chi tiết the outcomes the AI read, the skills it applied with their grounds and the skills it added", () => {
    const detail: SyllabusDetail = { ...course.syllabus!, updatedAt: "2026-12-03T03:05:00.000Z", detectedCode: "71ITSE30503", codeSource: "content", detectedName: null,
      importedBy: "Quản trị viên thử nghiệm",
      outcomes: { skills: [{ code: "CLO3", text: "Lập trình web PHP kết nối MySQL" }], knowledge: [{ code: "CLO1", text: "HTML, CSS, JS" }], attitudes: [] },
      applied: { status: "applied", items: [{ skillName: "PHP", percent: 60, reason: "CLO3: lập trình PHP" }, { skillName: "MySQL", percent: 40, reason: "CLO3: MySQL" }] },
      addedSkills: [{ name: "Lập trình PHP", groupName: "Chuyên môn" }] };
    const html = renderToStaticMarkup(createElement(SyllabusSection, { courseId: "c-web", syllabus: detail }));
    expect(html).toContain("<strong>CLO3: </strong>Lập trình web PHP kết nối MySQL");
    expect(html).toContain("<summary>Chuẩn đầu ra kiến thức (1)</summary>");
    expect(html).toContain("<td>PHP</td><td>60%</td><td>CLO3: lập trình PHP</td>");
    expect(html).toContain("Lập trình PHP (Chuyên môn)");
    expect(html).toContain("import lúc 10:00 03/12/2026 bởi Quản trị viên thử nghiệm · mã 71ITSE30503");
    expect(renderToStaticMarkup(createElement(SyllabusSection, { courseId: "c-web", syllabus: null }))).toContain("Môn học chưa có đề cương chi tiết.");
  });

  it("adds the column Đề cương chi tiết after the skills and the import for whoever manages", () => {
    liveData.mockImplementation((url: string) => ({ error: null, loading: false, data: url.includes("/courses?") ? { items: [course] }
      : url.includes("/summary") ? { cohort: "", activeCount: 1, draftCount: 0, missingCount: 0, archivedCount: 0, courseCount: 1, unlinkedSkillCount: 0, warnings: [] }
        : url.includes("/cohorts") ? { items: [] } : url.includes("/ai/status") ? { enabled: true, worker: { online: true, supportsSuggestions: true, seenAt: null } } : { batch: null } }));
    const html = renderToStaticMarkup(createElement(CompetencyCoursesTab, { canManage: true, revision: 0, onSaved: () => {} }));
    expect(html).toMatch(/<span>Kỹ năng \/ tổng trọng số<\/span>.*?<span>Đề cương chi tiết<\/span>.*?<th>Thao tác<\/th>/);
    expect(html).toContain("Import đề cương chi tiết</button>");
    const advisor = renderToStaticMarkup(createElement(CompetencyCoursesTab, { canManage: false, revision: 0, onSaved: () => {} }));
    expect(advisor).not.toContain("Import đề cương chi tiết</button>");
    expect(advisor).toContain('href="/api/admin/competencies/courses/c-web/syllabus"');
  });
});

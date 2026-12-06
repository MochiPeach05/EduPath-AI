import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import StudentWorkspace, { ProfilePage, helpSteps, nameInitials, pageFromHash, studentDisplayName } from "./StudentWorkspace";
import type { AuthenticatedUser } from "../core/types";

// The shell only: every page body is replaced by nothing.
vi.mock("./overview/StudentOverview", async (importOriginal) => ({ ...await importOriginal<typeof import("./overview/StudentOverview")>(), default: () => null }));
vi.mock("./curriculum/StudentPlans", () => ({ default: () => null }));
vi.mock("./graduation/StudentGraduation", () => ({ default: () => null }));
vi.mock("./curriculum/StudentCurriculum", () => ({ default: () => null }));
vi.mock("./transcript/StudentTranscript", () => ({ default: () => null }));

// A synthetic test account, with the display name Microsoft gives students ("MSSV - Họ tên - Lớp").
const user: AuthenticatedUser = {
  userId: "00000000-0000-4000-8000-000000000001", identityKey: "tenant:object", tenantId: "tenant", objectId: "object",
  name: "2174802010992 - Sinh viên Thử nghiệm K27 - 71K27CNTT99", email: "sv.thunghiem@vanlanguni.vn", username: null,
  role: "student", signedInAt: "2026-10-25T00:00:00Z",
};

function render(hash: string, advisor: { name: string; role?: string } | null = null) {
  vi.stubGlobal("window", { location: { hash } });
  return renderToStaticMarkup(createElement(StudentWorkspace, { user, advisor }));
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("student names", () => {
  it("shows only the name part of the Microsoft display name", () => {
    expect(studentDisplayName("2174802010992 - Sinh viên Thử nghiệm K27 - 71K27CNTT99")).toBe("Sinh viên Thử nghiệm K27");
    expect(studentDisplayName("2174802010992 - Nguyễn Văn An")).toBe("Nguyễn Văn An");
    expect(studentDisplayName("Nguyễn Văn An - 71K29CNTT01")).toBe("Nguyễn Văn An");
    expect(studentDisplayName("  Trần Thị Mai-Anh ")).toBe("Trần Thị Mai-Anh");
  });

  it("builds initials from words that start with a letter, never from codes or dashes", () => {
    expect(nameInitials("Sinh viên Thử nghiệm K27")).toBe("TK");
    expect(nameInitials("2174802010992 - Sinh viên Thử nghiệm K27 - 71K27CNTT99")).toBe("TK");
    expect(nameInitials("Nguyễn Văn An")).toBe("VA");
    expect(nameInitials("đặng thị ánh")).toBe("TÁ");
    expect(nameInitials("2174802010992 - 71K27CNTT99")).toBe("");
  });
});

describe("pages in the address", () => {
  it("opens the page the hash names, the overview without a hash, and nothing for an unknown hash", () => {
    expect(pageFromHash("#plans")).toBe("plans");
    expect(pageFromHash("skill-gap")).toBe("skill-gap");
    expect(pageFromHash("")).toBe("overview");
    expect(pageFromHash("#")).toBe("overview");
    expect(pageFromHash("#khong-co-trang")).toBeNull();
  });

  it("opens Lộ trình học tập with a tab after a slash, and no other page with one", () => {
    expect(pageFromHash("#roadmap")).toBe("roadmap");
    expect(pageFromHash("#roadmap/tien-do")).toBe("roadmap");
    expect(pageFromHash("#roadmap/lo-trinh-ai")).toBe("roadmap");
    expect(pageFromHash("#roadmap/ke-hoach-hoc-ky")).toBe("roadmap");
    expect(pageFromHash("#roadmap/")).toBeNull();
    expect(pageFromHash("#roadmap/ke-hoach/khac")).toBeNull();
    expect(pageFromHash("#plans/ke-hoach-hoc-ky")).toBeNull();
  });

  it("shows Lộ trình học tập for the address of one of its tabs", () => {
    expect(render("#roadmap/ke-hoach-hoc-ky")).toContain('<h1 tabindex="-1">Lộ trình học tập</h1>');
  });

  it("shows the overview for an unknown hash", () => {
    expect(render("#khong-co-trang")).toContain('<h1 tabindex="-1">Tổng quan</h1>');
  });
});

describe("student shell", () => {
  it("names the overview like the nav and links to Hồ sơ và bảng điểm by its name", () => {
    const html = render("#overview");
    expect(html).toContain('<h1 tabindex="-1">Tổng quan</h1>');
    expect(html).toContain("Xin chào, Sinh viên Thử nghiệm K27.");
    expect(html).toContain("Xem Hồ sơ và bảng điểm");
    expect(html).not.toContain("Tổng quan học tập");
    expect(html).not.toContain("Xem hồ sơ của tôi");
    expect(html).toContain("CỔNG QUẢN LÝ HỌC TẬP");
  });

  it("shows a neutral avatar while the profile loads and the parsed name in the account label", () => {
    const html = render("#overview");
    expect(html).toMatch(/<button type="button" class="sw-avatar" aria-label="Tài khoản Sinh viên Thử nghiệm K27" aria-expanded="false"><svg/);
    expect(html).not.toContain("2174802010992");
    expect(html).not.toContain(">-7<");
  });

  it("marks the avatar while a page of the account menu is open", () => {
    expect(render("#plans")).toContain('class="sw-avatar sw-avatar-here"');
    expect(render("#curriculum")).toContain('class="sw-avatar sw-avatar-here"');
    expect(render("#competency")).not.toContain("sw-avatar-here");
  });

  it("puts Xét tốt nghiệp in the main nav right after Tổng quan, not in the account menu (named Xét tốt nghiệp since 2026-11-01)", () => {
    const html = render("#graduation");
    const nav = html.slice(html.indexOf('id="student-navigation"'), html.indexOf("</nav>", html.indexOf('id="student-navigation"')));
    // User 2026-11-17: "Cho cái trang menu xét tốt nghiệp sang bên cạnh trang tổng quan đi" (just before Trợ lý AI since 2026-10-25).
    expect([...nav.matchAll(/href="#([a-z-]+)"/g)].map((match) => match[1]))
      .toEqual(["overview", "graduation", "competency", "skill-gap", "career", "roadmap", "assistant"]);
    expect(nav).not.toContain("Điều kiện xét tốt nghiệp");
    expect(nav).toMatch(/href="#graduation" aria-current="page"/);
    expect(html).not.toContain("sw-avatar-here");
  });

  it("points aria-controls only at panels that exist", () => {
    const html = render("#plans");
    expect(html).not.toContain("aria-controls");
    expect(html).toContain('aria-label="Hướng dẫn" aria-haspopup="dialog" aria-expanded="false"');
    expect(html).toContain('aria-label="Hiện menu bên trái" aria-expanded="false"');
  });

  it("keeps the skip link and focusable main", () => {
    const html = render("#plans");
    expect(html).toContain('<a class="sw-skip" href="#student-main">Chuyển đến nội dung chính</a>');
    expect(html).toContain('<main class="sw-main" id="student-main" tabindex="-1">');
  });

  it("links the footer to the policy, the FAQ and the support e-mail", () => {
    const html = render("#plans");
    expect(html).toContain('<a href="/chinh-sach-va-dieu-khoan" target="_blank" rel="noreferrer">Chính sách &amp; Điều khoản<span class="sr-only"> (mở trong tab mới)</span></a>');
    expect(html).toContain('<a href="/cau-hoi-thuong-gap" target="_blank" rel="noreferrer">Câu hỏi thường gặp');
    expect(html).toContain('<a href="mailto:hotrosinhvien@vlu.edu.vn">Hỗ trợ: hotrosinhvien@vlu.edu.vn</a>');
  });

  it("opens the Trợ lý AI chat instead of the old placeholder", () => {
    const html = render("#assistant");
    expect(html).toContain('<h1 tabindex="-1">Trợ lý AI</h1>');
    expect(html).toContain("Hỏi EduPath AI về kỹ năng còn thiếu, lộ trình học tập, nghề nghiệp và tài liệu tự học, dựa trên hồ sơ của bạn.");
    // The chat loads on demand, like the other large pages.
    expect(html).toContain("Đang tải Trợ lý AI…");
    expect(html).not.toContain("Sắp ra mắt");
    expect(html).not.toContain("Chức năng này chưa sẵn sàng sử dụng");
  });
});

describe("a cố vấn học tập's tab (AD-AST-05…08)", () => {
  // The advisor's own synthetic account; the student comes from GET /api/student/profile, not from this account.
  const advisor = { name: "Cố vấn Thử nghiệm" };

  it("says whose page it is and what the advisor may do, with the way out instead of logging out", () => {
    const html = render("#overview", advisor);
    expect(html).toContain("với tư cách cố vấn học tập (Cố vấn Thử nghiệm).");
    expect(html).toContain("Bạn làm thay được: import bảng điểm và chọn chuyên ngành, vị trí nghề nghiệp mục tiêu, Khảo sát nhanh, Kế hoạch học kỳ, Đánh giá năng lực, Lộ trình AI, lời khuyên xét tốt nghiệp và Trợ lý AI.");
    expect(html).toContain("Đóng trang sinh viên");
    expect(html).toContain('aria-label="Chế độ làm việc với trang sinh viên"');
  });

  it("names the role of a Khoa admin who opened the page from Quản lý sinh viên (2026-11-03)", () => {
    expect(render("#overview", { name: "Quản trị Thử nghiệm", role: "admin" })).toContain("với tư cách quản trị viên (Quản trị Thử nghiệm).");
    expect(render("#overview", { name: "Ban chủ nhiệm Thử nghiệm", role: "faculty_board" })).toContain("với tư cách Ban chủ nhiệm khoa (Ban chủ nhiệm Thử nghiệm).");
    expect(render("#overview", { name: "Cố vấn Thử nghiệm", role: "advisor" })).toContain("với tư cách cố vấn học tập (Cố vấn Thử nghiệm).");
    expect(render("#overview", { name: "Quản trị Thử nghiệm", role: "admin" })).not.toContain("sw-bell");
  });

  it("hides the student's bell and never shows the advisor's own account as the student", () => {
    const html = render("#overview", advisor);
    expect(html).not.toContain("sw-bell");
    expect(html).not.toContain("Cố vấn Thử nghiệm.</strong>");
    expect(html).toContain("Xin chào, Sinh viên.");
    expect(html).not.toContain("sv.thunghiem@vanlanguni.vn");
  });

  it("keeps the student's own tab as it was", () => {
    const html = render("#overview");
    expect(html).not.toContain("Chế độ làm việc với trang sinh viên");
    expect(html).toContain("sw-bell");
  });

  it("puts the robot of Trợ lý AI in the corner of the student's own pages only, never beside Trợ lý AI itself (2026-11-30)", () => {
    expect(render("#overview")).toContain('class="ar-launcher" aria-label="Mở Trợ lý AI"');
    expect(render("#roadmap")).toContain('class="ar-launcher"');
    expect(render("#assistant")).not.toContain("ar-launcher");
    expect(render("#overview", advisor)).not.toContain("ar-launcher");
  });
});

describe("one step to start (GVHD 2026-11-13, plan \"Một bước để bắt đầu\", 2026-11-14)", () => {
  it("keeps Thông tin học tập and the transcript on Hồ sơ và bảng điểm: no steps, no Mục tiêu học tập, no survey", () => {
    const card = createElement("section", { id: "card" }, "Thông tin học tập");
    expect(renderToStaticMarkup(createElement(ProfilePage, { profile: null, card, onSaved: () => {} })))
      .toBe('<div class="sr-profile-layout"><section id="card">Thông tin học tập</section></div>');
  });

  it("tells a new student three steps, only the first of them needed", () => {
    expect(helpSteps.map(([where]) => where)).toEqual(["Hồ sơ và bảng điểm", "Xét tốt nghiệp và Đánh giá năng lực", "Định hướng nghề nghiệp"]);
    expect(helpSteps[0]![1]).toBe("chọn chuyên ngành và import bảng điểm PDF.");
    expect(helpSteps[2]![1]).toContain("khi muốn, chọn vị trí nghề nghiệp mục tiêu và làm Khảo sát nhanh");
  });

  it("shows no \"Hồ sơ của bạn chưa đầy đủ\" on any page", () => {
    for (const hash of ["#graduation", "#career", "#plans", "#curriculum", "#competency", "#roadmap"]) {
      expect(render(hash)).not.toContain("sw-profile-reminder");
      expect(render(hash)).not.toContain("Hoàn thành hồ sơ");
    }
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FaqAnswer from "./FaqAnswer";
import { frequentlyAskedQuestions } from "./frequently-asked-questions";
import { informationPolicies } from "./information-policies";
import { policyUpdatedAt, policyVersion } from "./public-information";
import { competencyPolicyCategoryId, competencyPolicyHref, publicInformationLinks, supportEmail } from "./public-links";

const policyBlocks = Object.values(informationPolicies).flatMap((policy) =>
  policy.categories.flatMap((category) => category.sections.flatMap((section) => [section.title, ...section.paragraphs.flat()])));
const faqBlocks = frequentlyAskedQuestions.flatMap((faq) => [faq.question, ...faq.answer, ...(faq.steps ?? []), ...(faq.note ? [faq.note] : [])]);
const competencyCategory = informationPolicies.privacy.categories.find((category) => category.id === competencyPolicyCategoryId);
const competencyText = competencyCategory?.sections.flatMap((section) => section.paragraphs.flat()).join(" ") ?? "";

describe("public policy, terms and FAQ", () => {
  it("shows the consent policy version as the update date", () => {
    expect(policyVersion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(policyUpdatedAt).toBe(policyVersion.split("-").reverse().join("/"));
  });

  it("links competency consent to a privacy category the policy page renders", () => {
    expect(competencyPolicyHref).toBe(`${publicInformationLinks[0].href}#bao-mat-${competencyPolicyCategoryId}`);
    expect(competencyCategory?.label).toBe("Đánh giá năng lực và AI");
  });

  it("explains what the AI model on Cloudflare Workers AI receives, what it never receives and how long results are kept", () => {
    expect(competencyText).toContain("Gemma 4 26B");
    expect(competencyText).toContain("Cloudflare Workers AI");
    expect(competencyText).toContain("không nhận họ tên, mã số sinh viên, email, lớp");
    expect(competencyText).toContain("không lưu lại và không dùng dữ liệu để huấn luyện mô hình AI");
    expect(competencyText).not.toContain("chạy cục bộ");
    expect(competencyText).toContain("tối đa 20 lần đánh giá gần nhất");
    expect(competencyText).toContain("rút lại sự đồng ý");
  });

  it("no longer says EduPath does not use AI or will announce AI features before they launch", () => {
    for (const text of [...policyBlocks, ...faqBlocks]) {
      expect(text).not.toMatch(/chưa dùng AI|chưa sử dụng AI|được đưa vào sử dụng|thông báo trước khi áp dụng/);
    }
  });

  it("keeps the existing policy anchors", () => {
    expect(informationPolicies.privacy.categories.map((category) => category.id)).toEqual(
      expect.arrayContaining(["tong-quan", "thong-tin", "muc-dich", "bang-diem", "chia-se", "luu-tru", "quyen-cua-ban", "lien-he"]));
    expect(informationPolicies.terms.categories.map((category) => category.id)).toEqual(
      ["gioi-thieu", "tai-khoan", "bang-diem", "quy-tac", "ket-qua", "dich-vu", "vi-pham"]);
  });

  it("keeps category ids, section titles and FAQ questions unique", () => {
    for (const policy of Object.values(informationPolicies)) {
      const ids = policy.categories.map((category) => category.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const category of policy.categories) {
        const titles = category.sections.map((section) => section.title);
        expect(new Set(titles).size).toBe(titles.length);
      }
    }
    const questions = frequentlyAskedQuestions.map((faq) => faq.question);
    expect(new Set(questions).size).toBe(questions.length);
  });

  it("stays plain text", () => {
    for (const text of [...policyBlocks, ...faqBlocks]) expect(text).not.toMatch(/\*\*|`|\]\(|<\/?[a-z]/);
  });

  it("sends students to the pages that do each job today", () => {
    const faqText = faqBlocks.join(" ");
    expect(faqText).not.toContain("chọn mục tiêu trong Thông tin cá nhân");
    expect(faqText).not.toContain("dùng Đánh giá năng lực để biết kỹ năng hiện tại");
    expect(faqText).not.toContain("cổng sinh viên");
    const functions = frequentlyAskedQuestions.find((faq) => faq.question === "Tôi có thể sử dụng những chức năng học tập nào?");
    for (const page of ["Hồ sơ và bảng điểm", "Định hướng nghề nghiệp", "Đánh giá năng lực", "Khoảng trống kỹ năng", "Lộ trình học tập", "Xét tốt nghiệp"]) {
      expect(functions?.note).toContain(page);
    }
    const ai = frequentlyAskedQuestions.find((faq) => faq.question === "EduPath AI dùng AI vào việc gì?")?.answer.join(" ") ?? "";
    for (const use of ["Đánh giá năng lực", "Lộ trình AI", "Lời khuyên từ EduPath AI"]) expect(ai).toContain(use);
  });

  it("says the cố vấn học tập and the Khoa's staff may choose the goals, edit the plan and fill in the survey for the student (policy 2026-11-10)", () => {
    for (const text of [...policyBlocks, ...faqBlocks]) {
      expect(text).not.toMatch(/không chọn chuyên ngành|không sửa [Kk]ế hoạch học kỳ|không làm hay sửa [Kk]hảo sát|không sửa hay xóa được khảo sát|tự làm Khảo sát định hướng và đồng ý/);
    }
    const survey = "dùng cho các chức năng AI của bạn như khảo sát bạn tự làm, cho đến khi bạn sửa lại hoặc rút đồng ý.";
    const faq = frequentlyAskedQuestions.find((item) => item.question === "Cố vấn học tập và cán bộ Khoa có thể làm thay tôi những gì?")?.answer.join(" ");
    expect(faq).toContain("làm thay bạn: import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa Kế hoạch học kỳ, làm Khảo sát nhanh,");
    expect(faq).toContain(survey);
    expect(faq).toContain("Cố vấn và cán bộ Khoa không đồng ý hay rút đồng ý thay bạn và không xóa dữ liệu của bạn.");
    const sharing = policyBlocks.find((text) => text.startsWith("Cố vấn học tập được Khoa phân công cho lớp của bạn xem được toàn bộ trang EduPath AI của bạn:"));
    expect(sharing).toContain("Cố vấn có thể làm thay bạn: import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa kế hoạch học kỳ, làm Khảo sát nhanh,");
    expect(sharing).toContain(survey);
    const update = policyBlocks.filter((text) => text.startsWith("Bản cập nhật ngày 10/11/2026"));
    expect(update).toHaveLength(1);
    expect(update[0]).toContain("chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa Kế hoạch học kỳ và làm Khảo sát định hướng thay bạn");
    expect(update[0]).toContain(survey);
  });

  it("asks only for the specialty and the transcript; the target career and the survey are optional (2026-11-14)", () => {
    // The dated update entries keep what each version said at the time.
    for (const text of [...policyBlocks.filter((block) => !block.startsWith("Bản cập nhật ngày")), ...faqBlocks]) {
      expect(text).not.toMatch(/Cần có đủ cả ba|hoàn thành khảo sát trước khi tạo Lộ trình AI|chưa làm khảo sát định hướng thì chưa tạo được|Mục tiêu học tập|trong Thông tin cá nhân|ô Thành tích|Vì sao tôi phải làm/);
    }
    const survey = frequentlyAskedQuestions.find((faq) => faq.question === "Khảo sát nhanh dùng để làm gì? Tôi có phải làm không?");
    expect(survey?.answer[0]).toMatch(/^Không bắt buộc\. Khảo sát nhanh ở trang Định hướng nghề nghiệp có 5 câu/);
    expect(policyBlocks.find((text) => text.startsWith("Bản cập nhật ngày 10/11/2026"))).toContain("Ngày 14/11/2026, bản này được sửa nội dung mà không cần bạn đồng ý lại");
  });

  it("says what a class list imported before the first sign-in holds and what is done for the student until then (2026-11-14, 2026-12-16)", () => {
    const sections = informationPolicies.privacy.categories.find((category) => category.id === "thong-tin")!.sections.map((section) => section.title);
    expect(sections.indexOf("Thông tin từ danh sách lớp của Khoa")).toBe(sections.indexOf("Thông tin từ tài khoản trường") + 1);
    const list = policyBlocks.find((text) => text.startsWith("Trước khi bạn đăng nhập lần đầu, cố vấn học tập của lớp bạn"));
    for (const part of ["mã số sinh viên, họ và tên, lớp và email trường", "không được lưu",
      "Khi bạn chưa đăng nhập, họ vẫn mở được trang EduPath AI của bạn và làm thay bạn những việc như với sinh viên đã đăng nhập",
      "EduPath AI không gửi email cho bạn trước khi bạn đăng nhập lần đầu", "hồ sơ đã tạo cho bạn và mọi việc đã làm thay cũng bị xóa",
      "được ghép với dòng này và hồ sơ đó theo mã số sinh viên"]) expect(list).toContain(part);
    // The promise of 14/11 is gone everywhere (user 2026-12-16).
    for (const text of policyBlocks) expect(text).not.toContain("không ai import bảng điểm");
    expect(policyBlocks.find((text) => text.startsWith("Bản cập nhật ngày 10/11/2026"))).toContain("bổ sung mục Thông tin từ danh sách lớp của Khoa");
    expect(policyBlocks.find((text) => text.startsWith("Bản cập nhật ngày 29/11/2026"))).toContain("Ngày 16/12/2026, bản này được sửa mục Thông tin từ danh sách lớp của Khoa");
    const profile = frequentlyAskedQuestions.find((faq) => faq.question === "Vì sao hồ sơ đã có sẵn họ tên, mã sinh viên, khóa và lớp?");
    expect(profile?.answer.at(-1)).toContain("nhập trước danh sách lớp");
  });

  it("says the Khoa may send its announcements to the school address too, how long the outcome is kept, without asking again (2026-11-23)", () => {
    expect(policyBlocks).toContain("Gửi thông báo đến chuông thông báo trên EduPath AI và, khi Khoa chọn, đến email trường của bạn: thông báo của Khoa và những loại thông báo tự động Khoa bật gửi email.");
    expect(policyBlocks.find((text) => text.startsWith("Email thông báo:"))).toContain("90 ngày");
    const update = policyBlocks.find((text) => text.startsWith("Bản cập nhật ngày 23/11/2026"));
    for (const part of ["những loại thông báo tự động Khoa bật gửi email", "không lưu trong mục Thư đã gửi của họ", "chỉ đến sinh viên đã có tài khoản EduPath AI",
      "90 ngày", "Bạn không cần đồng ý lại."]) expect(update).toContain(part);
  });

  it("says the emails leave from the Gmail of EduPath AI through Google, which may only send, without asking again (2026-11-29)", () => {
    expect(policyUpdatedAt).toBe("29/11/2026");
    expect(policyBlocks).toContain("Microsoft: dịch vụ đăng nhập bằng tài khoản trường.");
    expect(policyBlocks.find((text) => text.startsWith("Google (Gmail, từ ngày 29/11/2026): "))).toContain("EduPath AI chỉ có quyền gửi thư, không đọc hộp thư này.");
    expect(policyBlocks.find((text) => text.startsWith("Email thông báo:"))).toContain("mục Đã gửi của hộp thư Gmail gửi đi");
    const update = policyBlocks.find((text) => text.startsWith("Bản cập nhật ngày 29/11/2026"));
    for (const part of ["hộp thư Gmail của EduPath AI, gửi qua Google", "không đọc được thư trong đó", "mục Đã gửi", "90 ngày", "Bạn không cần đồng ý lại."]) {
      expect(update).toContain(part);
    }
  });

  it("renders the support e-mail in FAQ answers as a link", () => {
    const faq = frequentlyAskedQuestions.find((item) => item.note?.includes(supportEmail));
    expect(faq).toBeDefined();
    expect(renderToStaticMarkup(createElement(FaqAnswer, { faq: faq! }))).toContain(`<a href="mailto:${supportEmail}">${supportEmail}</a>`);
  });
});

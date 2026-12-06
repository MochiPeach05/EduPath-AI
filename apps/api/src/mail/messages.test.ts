import { describe, expect, it } from "vitest";
import { announcementMailMessage, announcementSubject, escapeHtml, kindLine, notificationMailMessage, vietnamTime } from "./messages.js";

// A made-up announcement and student.
describe("the email a student receives for an announcement (AD-NOTI-04, 2026-11-23)", () => {
  it("greets the student, keeps the text's paragraphs and opens the related page", () => {
    const message = announcementMailMessage({
      to: "sinh.vien@example.edu", name: "Trần Minh An", title: "  Lịch đăng ký  học phần HK2 ",
      body: "Đăng ký mở từ 01/12.\nHạn chót 05/12.\n\nXem kế hoạch <trước> khi đăng ký.", link: "#plans", sentAt: new Date("2026-11-29T01:30:00Z"),
    }, "https://edupath.example");
    expect(message.to).toBe("sinh.vien@example.edu");
    expect(message.subject).toBe("[EduPath AI] Lịch đăng ký học phần HK2");
    expect(message.html).toContain("Xin chào <strong>Trần Minh An</strong>,");
    expect(message.html).toContain(">Lịch đăng ký học phần HK2</h1>");
    // The line above the title, who and when under it, the school's way of signing.
    expect(message.html).toContain(">THÔNG BÁO TỪ EDUPATH AI</p>");
    expect(message.html).toContain(">EduPath AI · 08:30 29/11/2026</p>");
    expect(message.html).toContain(">Thân mến,</p>");
    expect(message.html).toContain(">EDUPATH AI</p>");
    expect(message.html).toContain("Đăng ký mở từ 01/12.<br>Hạn chót 05/12.</p>");
    expect(message.html).toContain("Xem kế hoạch &#60;trước&#62; khi đăng ký.");
    expect(message.html).toContain('href="https://edupath.example/dashboard#plans"');
    expect(message.html).toContain(">Mở Kế hoạch đào tạo trên EduPath AI</a>");
    expect(message.html).toContain("Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.");
  });

  it("opens EduPath AI when there is no related page, and greets without a name", () => {
    const message = announcementMailMessage({ to: "a@example.edu", name: null, title: "T", body: "B", link: "javascript:alert(1)" }, "https://edupath.example");
    expect(message.html).toContain("Xin chào bạn,");
    // Without a moment the line names the sender alone.
    expect(message.html).toContain(">EduPath AI</p>");
    expect(message.html).toContain('href="https://edupath.example/dashboard"');
    expect(message.html).toContain(">Mở EduPath AI</a>");
    expect(announcementSubject("Tiêu đề\nhai dòng")).toBe("[EduPath AI] Tiêu đề hai dòng");
  });

  it("signs as EduPath AI, never the Khoa (2026-11-25; every new announcement since 2026-12-06)", () => {
    const own = announcementMailMessage({ to: "a@example.edu", name: "An", title: "T", body: "B", link: null, sender: "edupath" }, "https://edupath.example");
    expect(own.html).toContain(">THÔNG BÁO TỪ EDUPATH AI</p>");
    expect(own.html).toContain(">EDUPATH AI</p>");
    expect(own.html).toContain("Bạn cũng xem được thông báo này ở chuông thông báo trên EduPath AI.");
    expect(own.html).not.toContain("Khoa");
    expect(own.text).not.toContain("Khoa");
    const unnamed = announcementMailMessage({ to: "a@example.edu", name: "An", title: "T", body: "B", link: null }, "https://edupath.example");
    expect(unnamed.html).not.toContain("Khoa");
    // An announcement sent under the Khoa's name before 2026-12-06 keeps it, e.g. when its failed emails go again.
    const khoa = announcementMailMessage({ to: "a@example.edu", name: "An", title: "T", body: "B", link: null, sender: "khoa" }, "https://edupath.example");
    expect(khoa.html).toContain(">KHOA CÔNG NGHỆ THÔNG TIN</p>");
  });
});

describe("the helpers of every message", () => {
  it("writes a moment in Vietnam time and makes text safe inside HTML", () => {
    expect(vietnamTime(new Date("2026-11-23T02:15:00Z"))).toBe("09:15 23/11/2026");
    expect(vietnamTime(new Date("2026-12-31T17:05:00Z"))).toBe("00:05 01/01/2027");
    expect(escapeHtml(`Nguyễn <Văn> "A" & 'B'`)).toBe("Nguyễn &#60;Văn&#62; &#34;A&#34; &#38; &#39;B&#39;");
  });
});

describe("the frame of every email (2026-11-29)", () => {
  const message = announcementMailMessage({ to: "a@example.edu", name: "Trần Minh An", title: "Lịch học", body: "Mở từ 01/12.", link: "#plans" }, "https://edupath.example");

  it("draws the logo and the school's footer banner from inside the message, with a plain-text copy", () => {
    expect(message.html).toContain('src="cid:edupath-logo@edupath-ai"');
    expect(message.html).toContain('src="cid:vlu-footer@edupath-ai"');
    expect(message.images?.map((image) => [image.cid, image.contentType, image.data.subarray(1, 4).toString("ascii")])).toEqual([
      ["edupath-logo@edupath-ai", "image/png", "PNG"], ["vlu-footer@edupath-ai", "image/png", "PNG"],
    ]);
    // The banner is the user's file byte for byte (2026-12-06): 1920 x 320.
    const banner = message.images!.find((image) => image.cid === "vlu-footer@edupath-ai")!.data;
    expect([banner.readUInt32BE(16), banner.readUInt32BE(20), banner.length]).toEqual([1920, 320, 152095]);
    expect(message.text).toContain("Xin chào Trần Minh An,");
    expect(message.text).toContain("Mở Kế hoạch đào tạo trên EduPath AI: https://edupath.example/dashboard#plans");
    expect(message.text).not.toContain("<");
  });

  it("puts the start of the text in the inbox preview, the logo alone at the top and the school's contacts at the end", () => {
    expect(message.html).toMatch(/<div style="display:none;[^"]*">Mở từ 01\/12\.<\/div>/);
    // Only the logo above the content: no line under it, no subtitle (user, 2026-11-29).
    expect(message.html).toMatch(/<tr><td style="padding:26px 36px 0;">\s*<img src="cid:edupath-logo@edupath-ai"[^>]*>\s*<\/td><\/tr>/);
    expect(message.html).not.toContain("Hệ thống đánh giá năng lực");
    expect(message.html).toContain("TRƯỜNG ĐẠI HỌC VĂN LANG");
    expect(message.html).toContain('href="mailto:hotrosinhvien@vlu.edu.vn"');
    // The foot is the school's own banner, never a band redrawn by us (user, 2026-12-06).
    expect(message.html).toMatch(/<tr><td style="padding:0;[^"]*">\s*<img src="cid:vlu-footer@edupath-ai" width="598" height="100"[^>]*>\s*<\/td><\/tr>\s*<\/table>/);
    expect(message.html).not.toContain("AI ĐỒNG HÀNH");
  });

  it("gives an automatic notification the line of its kind, coloured by how it went, signed by EduPath AI", () => {
    const failed = notificationMailMessage({
      to: "a@example.edu", name: "An", title: "Lộ trình AI chưa tạo được", body: "Hãy thử lại sau.", link: "#roadmap", linkLabel: "Mở Lộ trình học tập", kind: "roadmap_failed",
    }, "https://edupath.example");
    expect(failed.html).toMatch(/color:#a35a00;">LỘ TRÌNH AI<\/p>/);
    expect(failed.html).toContain(">Thông báo tự động</p>");
    expect(failed.html).toContain(">Mở Lộ trình học tập trên EduPath AI</a>");
    expect(failed.html).toContain(">EDUPATH AI</p>");
    expect(kindLine("transcript_ready")).toEqual({ label: "Bảng điểm", tone: "success" });
    expect(kindLine("advisor_action")).toEqual({ label: "Cố vấn học tập", tone: "info" });
    expect(kindLine("unknown")).toEqual({ label: "Thông báo", tone: "info" });
    const plain = notificationMailMessage({ to: "a@example.edu", name: null, title: "T", body: "B", link: null, linkLabel: null }, "https://edupath.example");
    expect(plain.html).toContain(">THÔNG BÁO</p>");
  });
});

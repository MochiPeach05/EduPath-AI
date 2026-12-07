// Addresses the public pages and the portal share: the two information pages, the support email and the privacy categories the consent boxes link to.

export const publicInformationLinks = [
  { href: "/chinh-sach-va-dieu-khoan", label: "Chính sách & Điều khoản" },
  { href: "/cau-hoi-thuong-gap", label: "Câu hỏi thường gặp" }
] as const;

export const supportEmail = "hotrosinhvien@vlu.edu.vn";

// Privacy category that explains competency assessment and the AI commentary. The consent dialog on
// the competency page links here; PublicInformationPage renders privacy categories as #bao-mat-<id>.
export const competencyPolicyCategoryId = "danh-gia-nang-luc";
export const competencyPolicyHref = `${publicInformationLinks[0].href}#bao-mat-${competencyPolicyCategoryId}`;
// Privacy category of the profile survey and the AI study roadmap; the survey's consent box links here.
export const surveyPolicyCategoryId = "khao-sat-lo-trinh";
export const surveyPolicyHref = `${publicInformationLinks[0].href}#bao-mat-${surveyPolicyCategoryId}`;

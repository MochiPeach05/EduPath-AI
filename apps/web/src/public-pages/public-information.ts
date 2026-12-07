export { competencyPolicyHref, publicInformationLinks, supportEmail, surveyPolicyHref } from "./public-links";

// Students consent to this policy version when importing a transcript, requesting a competency
// assessment or saving the profile survey; the API rejects any other version. Must equal
// TRANSCRIPT_POLICY_VERSION in apps/api/src/student/consent.ts. 2026-10-28: Trợ lý AI (no one is asked again).
// 2026-10-29: Trợ lý AI reads the transcript's scores so a student can look up grades in the chat (no one is asked again).
// 2026-10-31: admin reports show progress, competency results and Lộ trình AI courses by name (user: "hiện đầy đủ",
// "Triển khai đi"; no one is asked again, as on 2026-10-26).
// 2026-11-03: the student's cố vấn học tập sees the student's pages and may do some things for them (user: "Cập nhật luôn,
// không hỏi lại"; no one is asked again); the same day, the Khoa's admins and Ban chủ nhiệm khoa got the same for every
// student (Quản lý sinh viên, AD-AST "QTV & CVHT"; same version).
// 2026-11-08: the AI models and the reading of scanned transcripts run on Cloudflare Workers AI instead of a PC of the
// team (user: "điền vào .env dùm và triển khai luôn"; no one is asked again, as on 2026-10-26).
// 2026-11-10: the cố vấn học tập, the Khoa's admins and Ban chủ nhiệm khoa may also choose the student's specialty and
// target vị trí nghề nghiệp (user: "có thể sửa chuyên ngành và nghề nghiệp của sinh viên luôn"; no one is asked again).
// Amended the same day, same version (user: "Kế hoạch học kỳ, Khảo sát định hướng … cố vấn học tập và quản trị viên làm
// luôn nhé"): they may edit Kế hoạch học kỳ and fill in Khảo sát định hướng too; a survey they fill in counts for the AI
// features like the student's own until the student edits it or withdraws the consent.
// Amended again on 2026-11-14, same version (GVHD 2026-11-13, user: "Triển khai theo kế hoạch này đi"): EduPath AI asks
// for less. The survey is Khảo sát nhanh on Định hướng nghề nghiệp (5 questions, optional); Sở trường, Thành tích and the
// dropped questions are no longer asked or given to the AI; Lộ trình AI needs no survey and Đánh giá năng lực no target
// career. Collecting less needs no new consent, so no one is asked again.
// 2026-11-23: the Khoa may send its announcements to the students' school address too, from the sender's school mailbox
// through Microsoft (AD-NOTI-04; user: "Cập nhật, không hỏi lại"; no one is asked again). Amended the same evening, same
// version (user: "ngoài có thể cập nhật thông báo cho thông báo ở trang sinh viên thì có thể gửi tới email những thông báo
// này nữa"): the kinds of automatic notifications an admin turns on in Thông báo tự động go by email too.
// 2026-11-29: the emails leave from the one Gmail of EduPath AI through Google instead of the sender's school mailbox
// through Microsoft (user: "tôi muốn chuyển qua dùng gmail"; no one is asked again, as on 2026-11-08).
export const policyVersion = "2026-11-29";
export const policyUpdatedAt = policyVersion.split("-").reverse().join("/");
// Consents given under this version or later still count, so policies 2026-10-26, 2026-10-28, 2026-10-29, 2026-10-31,
// 2026-11-03, 2026-11-08, 2026-11-10, 2026-11-23 and 2026-11-29 ask no one again (user, 2026-10-26).
// Must equal CONSENT_VALID_SINCE in apps/api/src/student/consent.ts.
export const consentValidSince = "2026-10-25";
export const isValidConsent = (version: string | null | undefined) => typeof version === "string" && version >= consentValidSince;

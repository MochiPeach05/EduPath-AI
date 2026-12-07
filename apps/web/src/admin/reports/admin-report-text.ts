// Words, colours and pure helpers of the report pages (tested): labels and their order, chart parts, help lines, log dates.

import type { CSSProperties } from "react";
import { formatVnDateTime, termName } from "../../shared/display-format";
import { BAND_COLORS, FIT_COLORS, SERIES_COLORS, STATUS_COLORS, countText, gpaText, type BarPart } from "./admin-report-charts";
import type {
  AuditEntry, AuditKind, CohortSplit, CourseHow, GpaBandLabel, GpaBands, GpaPoint, ProgressCounts, ProgressStatus, ReportHead, ReportTerm, RiskKind, SkillGapStatus,
} from "./admin-report-types";

/* ------------------------------------------------------------------ words */

export type Tone = "good" | "warn" | "bad" | "none" | "blue" | "violet";
export const STATUS_TEXT: Record<ProgressStatus, { label: string; color: string; soft: string; tone: Tone }> = {
  on_track: { label: "Đúng tiến độ", color: STATUS_COLORS.good, soft: "#e6f2ec", tone: "good" },
  late: { label: "Trễ kế hoạch", color: STATUS_COLORS.warn, soft: "#fff3d9", tone: "warn" },
  unknown: { label: "Chưa đủ dữ liệu", color: STATUS_COLORS.unknown, soft: "#eef0f4", tone: "none" },
  no_transcript: { label: "Chưa có bảng điểm", color: STATUS_COLORS.none, soft: "#f3f5fa", tone: "none" },
};
export const STATUS_ORDER: readonly ProgressStatus[] = ["on_track", "late", "unknown", "no_transcript"];
export const RISK_TEXT: Record<RiskKind, string> = {
  failed_course: "Môn bắt buộc chưa đạt", pace: "Không kịp tín chỉ", gpa_below: "GPA dưới ngưỡng", late_course: "Trễ môn so với KHĐT", elective_short: "Thiếu tín chỉ tự chọn",
};
export const RISK_ORDER: readonly RiskKind[] = ["failed_course", "pace", "gpa_below", "late_course", "elective_short"];
/** A reason of the level Cần chú ý; the three others make a student Nguy cơ. */
export const isWarnKind = (kind: RiskKind) => kind === "late_course" || kind === "elective_short";
export const LEVEL_TEXT = { risk: { label: "Nguy cơ", tone: "bad", color: STATUS_COLORS.bad }, warn: { label: "Cần chú ý", tone: "warn", color: STATUS_COLORS.warn } } as const;
export const GAP_TEXT: Record<SkillGapStatus, { label: string; short: string; color: string; tone: Tone }> = {
  below: { label: "Dưới ngưỡng", short: "Dưới ngưỡng", color: SERIES_COLORS.amber, tone: "warn" },
  not_studied: { label: "Chưa học", short: "Chưa học", color: SERIES_COLORS.blue, tone: "blue" },
  self_study: { label: "Cần tự học ngoài chương trình", short: "Cần tự học", color: SERIES_COLORS.violet, tone: "violet" },
  no_data: { label: "Chưa có điểm", short: "Chưa có điểm", color: STATUS_COLORS.none, tone: "none" },
};
export const GAP_ORDER: readonly SkillGapStatus[] = ["below", "not_studied", "self_study", "no_data"];
export const HOW_TEXT: Record<CourseHow, { label: string; color: string; tone: Tone }> = {
  new: { label: "Học mới", color: SERIES_COLORS.blue, tone: "blue" },
  retake: { label: "Học lại", color: SERIES_COLORS.amber, tone: "warn" },
  improve: { label: "Học cải thiện", color: SERIES_COLORS.violet, tone: "violet" },
};
export const HOW_ORDER: readonly CourseHow[] = ["new", "retake", "improve"];
/** A kind of logged action: its name, the icon and the colours of its marks on Nhật ký. */
export const AUDIT_KINDS: Record<AuditKind, { label: string; icon: string; color: string; soft: string; ink: string }> = {
  report: { label: "Xuất báo cáo", icon: "download", color: "#3a6ad4", soft: "#e9effc", ink: "#2456a6" },
  access: { label: "Xem dữ liệu sinh viên", icon: "eye", color: "#d4901f", soft: "#fff3d9", ink: "#8f5a00" },
  training: { label: "Đào tạo", icon: "book", color: "#0f7c79", soft: "#e3f4f3", ink: "#0f6b68" },
  notify: { label: "Thông báo", icon: "bell", color: "#a33ea1", soft: "#f6e9f6", ink: "#7d2b7b" },
  competency: { label: "Năng lực", icon: "spark", color: "#2f8a63", soft: "#e6f2ec", ink: "#27765b" },
  career: { label: "Nghề nghiệp", icon: "briefcase", color: "#b51639", soft: "#fbeef1", ink: "#921631" },
  advisor: { label: "Làm thay sinh viên", icon: "compass", color: "#d9762b", soft: "#fdf0e3", ink: "#96490f" },
  account: { label: "Tài khoản", icon: "user", color: "#667085", soft: "#eef0f4", ink: "#4b5563" },
  other: { label: "Khác", icon: "document", color: "#8a94a6", soft: "#eef0f4", ink: "#4b5563" },
};
export const AUDIT_ORDER: readonly AuditKind[] = ["report", "access", "training", "notify", "competency", "career", "advisor", "account", "other"];
const BAND_ORDER: readonly GpaBandLabel[] = ["Xuất sắc", "Giỏi", "Khá", "Trung bình", "Yếu"];
export const FIT_ORDER = ["Rất phù hợp", "Phù hợp", "Trung bình", "Ít phù hợp", "Không phù hợp"] as const;
export const FIT_FLOORS = ["từ 90", "từ 80", "từ 62,5", "từ 50", "dưới 50"] as const;

export const EMPTY_SCOPE = "Chưa có sinh viên nào tải bảng điểm trong phạm vi lọc.";
export const EMPTY_ASSESSED = "Chưa có sinh viên nào đánh giá năng lực trong phạm vi lọc.";

/** A CSS custom property set, as React's style takes it. */
export const vars = (values: Record<string, string>) => values as CSSProperties;

/* ------------------------------------------------------------------ pure helpers (tested) */

/** "09:15 31/10/2026" in Vietnam time: the portals' one way to write a moment (display-format.ts formatVnDateTime). */
export const updatedText = (iso: string | null | undefined): string => formatVnDateTime(iso);
export const termLabel = (term: ReportTerm | null | undefined) => (term ? term.label || termName(term.code) : "—");

/** The fit word of a score (thresholds of the competency engine: 90, 80, 62,5, 50). */
export const fitWord = (score: number): (typeof FIT_ORDER)[number] => (score >= 90 ? "Rất phù hợp" : score >= 80 ? "Phù hợp" : score >= 62.5 ? "Trung bình" : score >= 50 ? "Ít phù hợp" : "Không phù hợp");

/** The status parts of a progress count, in the legend's order. */
export const progressParts = (counts: ProgressCounts): BarPart[] => [
  { label: STATUS_TEXT.on_track.label, value: counts.onTrack, color: STATUS_TEXT.on_track.color },
  { label: STATUS_TEXT.late.label, value: counts.late, color: STATUS_TEXT.late.color },
  { label: STATUS_TEXT.unknown.label, value: counts.unknown, color: STATUS_TEXT.unknown.color },
  { label: STATUS_TEXT.no_transcript.label, value: counts.noTranscript, color: STATUS_TEXT.no_transcript.color },
];
export const statusCount = (counts: ProgressCounts, status: ProgressStatus) =>
  (status === "on_track" ? counts.onTrack : status === "late" ? counts.late : status === "unknown" ? counts.unknown : counts.noTranscript);

/** The five học lực bands in order (Xuất sắc first) with their colour; a band the server left out counts 0. */
export function bandParts(bands: GpaBands): (BarPart & { range: string })[] {
  return BAND_ORDER.map((label, index) => {
    const band = bands.bands.find((item) => item.label === label);
    return { label, range: band?.range ?? "", value: band?.students ?? 0, color: BAND_COLORS[index]! };
  });
}

/** The five fit words in order (Rất phù hợp first) with their colour. */
export const fitParts = (levels: readonly { label: string; students: number }[]): BarPart[] =>
  FIT_ORDER.map((label, index) => ({ label, value: levels.find((level) => level.label === label)?.students ?? 0, color: FIT_COLORS[index]! }));

/** The cohorts present in a split, oldest first. */
export const cohortsOf = (split: CohortSplit<object>) => split.byCohort.map((item) => item.cohort);

/** "Dựa trên 13/14 bảng điểm có dữ liệu": the base of every GPA, credit and học lực figure (QA 2026-11-04). */
export const dataBaseText = (withData: number, withTranscript: number) => `Dựa trên ${countText(withData)}/${countText(withTranscript)} bảng điểm có dữ liệu`;

export function gpaColumnTip(points: readonly GpaPoint[], index: number): string {
  const point = points[index]!;
  return `${termLabel(point.term)}\nGPA TB học kỳ: ${gpaText(point.termGpa)} (${countText(point.termStudents)} sinh viên có điểm)\nGPA TB tích lũy: ${gpaText(point.cumulativeGpa)}`;
}

/** Over the reports of a cố vấn học tập (2026-11-07): the numbers are those of the classes they advise. */
export const advisorScopeText = (classes: readonly string[]) => classes.length
  ? `Số liệu chỉ gồm sinh viên các lớp bạn phụ trách: ${classes.join(", ")}.`
  : "Bạn chưa phụ trách lớp nào nên chưa có số liệu.";

export type HelpView = "dashboard" | "progress" | "risk" | "skills" | "careers" | "courses";
/**
 * "Cách tính" of a page: where the figures come from and over how many students, said once per page instead of under
 * every card (the bases every figure must name, QA 2026-11-04). The counts are written when the report is loaded.
 */
export function helpLines(view: HelpView, head: ReportHead | null): string[] {
  const scope = head?.scope;
  const uploaded = scope ? ` (${countText(scope.withTranscript)}/${countText(scope.students)} sinh viên đã tải bảng điểm)` : "";
  const noData = scope && scope.withData < scope.withTranscript
    ? ` ${countText(scope.withTranscript - scope.withData)} bảng điểm chưa đọc được GPA tích lũy nên không tính vào điểm, xếp loại và tiến độ.` : "";
  const assessed = scope ? ` (${countText(scope.assessed)} sinh viên đã đánh giá)` : "";
  switch (view) {
    case "dashboard": return [
      `GPA và xếp loại học lực lấy từ dòng tổng kết in trên bảng điểm sinh viên tự tải lên${uploaded}, chưa xác minh. Điểm học kỳ tính cả môn chưa đạt, điểm tích lũy chỉ tính môn đã đạt.${noData}`,
      `Năng lực và độ phù hợp lấy từ lần Đánh giá năng lực mới nhất của mỗi sinh viên${assessed}. Vạch trên đồng hồ: ngưỡng Khá 62,5 và Giỏi 80.`,
      "Tiến độ và cảnh báo tính giống trang Tổng quan của sinh viên: so tín chỉ đã đạt với kế hoạch đào tạo của khóa. Hệ thống tự tính, không dùng AI.",
    ];
    case "progress": return [
      "Tiến độ tính giống trang Tổng quan của sinh viên: so số tín chỉ đã đạt với số tín chỉ kế hoạch đào tạo của khóa đặt ra đến hết học kỳ trước. Vạch đen trên thanh tín chỉ là mức kế hoạch đó.",
      "Chưa đủ dữ liệu: chưa so được với kế hoạch đào tạo vì thiếu kế hoạch hoặc chuyên ngành, hoặc bảng điểm chưa đọc được GPA tích lũy.",
      `Số liệu lấy từ bảng điểm sinh viên tự tải lên${uploaded}, chưa xác minh.${noData}`,
    ];
    case "risk": return [
      "Đây đúng là các mục “Cảnh báo chậm tiến độ” sinh viên thấy trên trang Tổng quan của mình. Hệ thống tự tính, không dùng AI; chỉ để tham khảo, không thay cảnh báo học vụ.",
      "Một sinh viên có thể có nhiều lý do; mức của sinh viên là mức nặng nhất trong các lý do. Nguy cơ: môn bắt buộc chưa đạt (F, VT, CT, DC), không kịp tín chỉ, GPA dưới ngưỡng. Cần chú ý: trễ môn so với kế hoạch đào tạo, thiếu tín chỉ tự chọn.",
      "Sinh viên chưa tải bảng điểm, hoặc có bảng điểm chưa đọc được GPA tích lũy, không có trong danh sách này; xem ở trang Tiến độ.",
    ];
    case "skills": return [
      `Lấy từ lần Đánh giá năng lực mới nhất của mỗi sinh viên${assessed}, so với yêu cầu của vị trí nghề nghiệp mục tiêu sinh viên đã chọn. Bảng xếp hạng hiện tối đa 12 kỹ năng thiếu nhiều nhất.`,
      "Dưới ngưỡng: có điểm nhưng thấp hơn ngưỡng của vị trí nghề nghiệp. Chưa học: môn trong chương trình chưa học hoặc sắp học.",
      "Cần tự học ngoài chương trình: chỉ học phần của chuyên ngành khác hoặc môn tự chọn chưa chọn dạy kỹ năng này. Chưa có điểm: đã học học phần liên quan nhưng bảng điểm chưa có điểm số.",
    ];
    case "careers": return [
      "Vị trí nghề nghiệp mục tiêu lấy từ lần Đánh giá năng lực mới nhất của mỗi sinh viên. Sinh viên chưa đánh giá năng lực, hoặc đánh giá khi chưa chọn vị trí mục tiêu, được đếm ở ô Chưa chọn vị trí.",
      "Điểm phù hợp tính như trên trang của sinh viên; kỹ năng chưa có điểm tính 0. Rất phù hợp từ 90, Phù hợp từ 80, Trung bình từ 62,5, Ít phù hợp từ 50, dưới 50 là Không phù hợp. Hai vạch trên đồng hồ là ngưỡng 62,5 và 80.",
      "Kỹ năng thiếu nhiều nhất: ba kỹ năng có nhiều sinh viên của vị trí đó còn thiếu nhất, kèm số sinh viên.",
    ];
    case "courses": return [
      "Đếm số sinh viên được Lộ trình AI đề xuất mỗi môn cho học kỳ tới. Chỉ tính sinh viên đã có Lộ trình AI.",
      "Học mới: môn sinh viên chưa học. Học lại: môn đã học nhưng chưa đạt. Học cải thiện: môn đã đạt, học lại để nâng điểm.",
      "Số dưới mỗi cột của biểu đồ là thứ hạng của môn trong bảng xếp hạng bên dưới.",
    ];
  }
}

/** "Hôm nay · Thứ Bảy 22/11/2026" for today, "Thứ Sáu 21/11/2026" for another day ("2026-11-21", a Vietnam date). */
export function dayLabel(day: string, today: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const weekday = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"][new Date(Date.UTC(year, month - 1, date)).getUTCDay()]!;
  return `${day === today ? "Hôm nay · " : ""}${weekday} ${String(date).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}
/** The Vietnam calendar day of a moment: "2026-11-21". */
export const vietnamDay = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
export const SHORT_WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
/** "21/11" and "21/11/2026" of a day written "2026-11-21". */
export const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
export const fullDate = (day: string) => `${shortDate(day)}/${day.slice(0, 4)}`;

/** The log's entries of a page grouped by Vietnam day, newest day first as the server lists them. */
export function auditDays(items: readonly AuditEntry[]): { day: string; items: AuditEntry[] }[] {
  const groups: { day: string; items: AuditEntry[] }[] = [];
  for (const entry of items) {
    const day = vietnamDay(entry.at), last = groups.at(-1);
    if (last && last.day === day) last.items.push(entry); else groups.push({ day, items: [entry] });
  }
  return groups;
}

// The result of the graduation check: the as-of line, every condition, the verdict headline, the criteria table and the notes on the data.
import { formatVnDate } from "../../shared/display-format";
import { joinVi } from "../../shared/text";
import {
  formatGpa, formatGpaShortfall, formatNumber, groupInSentence, groupTitle, isPassedState, lowerFirst, shownGpa, termText, unitWord, type Tone,
} from "./student-graduation-format";
import type { GradStatus, GraduationEvaluation, GraduationGroupEvaluation } from "./student-graduation-types";

/* --------------------------------------------------------- result section */

/** "Bảng điểm cập nhật ngày 01/10/2026 · học kỳ có kết quả gần nhất: HK3 2025–2026". */
export function asOfLine(evaluation: Pick<GraduationEvaluation, "asOf">): string {
  const term = termText(evaluation.asOf.latestTerm);
  return `Bảng điểm cập nhật ngày ${formatVnDate(evaluation.asOf.transcriptUpdatedAt)} · ${term ? `học kỳ có kết quả gần nhất: ${term}` : "chưa có học kỳ nào có kết quả"}`;
}

export type ConditionItem = {
  key: string;
  kind: "group" | "credits" | "gpa";
  status: GradStatus;
  title: string;
  /** "đã đạt 38/40 môn", "đã tích lũy 126/138 TC", "hiện 1,87, yêu cầu tối thiểu 2,00". */
  progress: string;
  /** Failing only: "còn thiếu 2 môn". */
  shortfall: string | null;
  /** Unknown only: why the condition cannot be decided yet. */
  note: string | null;
  /** Failing only: the part of the headline, "2 môn thuộc nhóm bắt buộc". */
  deficit: string | null;
  /** Unknown only: the part of the unknown headline, "kết quả nhóm bắt buộc". */
  undecided: string | null;
};

function groupCondition(group: GraduationGroupEvaluation): ConditionItem {
  const title = groupTitle(group);
  const { lower, upper, required, unit, remaining, status } = group;
  const progress = lower === null ? `chưa tính được số ${unitWord(unit)} đã đạt`
    : required === null ? `đã đạt ${formatNumber(lower)} ${unit}; tiêu chuẩn chưa ghi số ${unitWord(unit)} yêu cầu`
      : `đã đạt ${formatNumber(lower)}/${formatNumber(required)} ${unit}`;
  const missing = status === "fail" && remaining !== null && remaining > 0 ? remaining : null;
  const note = status !== "unknown" ? null
    : required === null ? "tiêu chuẩn chưa ghi số tín chỉ yêu cầu của nhóm"
      : lower === null ? "có học phần chưa rõ số tín chỉ"
        : group.courseCount === 0 ? "nhóm chưa có học phần trong tiêu chuẩn"
          : upper !== null && upper > lower ? `${formatNumber(upper - lower)} ${unit} có điểm nhưng chưa rõ kết quả`
            : "tiêu chuẩn có mã học phần trùng hoặc thiếu nên chưa đối chiếu được";
  return {
    key: group.id, kind: "group", status, title, progress, note,
    shortfall: missing === null ? null : `còn thiếu ${formatNumber(missing)} ${unit}`,
    deficit: status !== "fail" ? null
      : `${missing === null ? "" : `${formatNumber(missing)} `}${unitWord(unit)} thuộc ${groupInSentence(title)}`,
    undecided: status === "unknown" ? `kết quả ${groupInSentence(title)}` : null,
  };
}

function creditsCondition(credits: NonNullable<GraduationEvaluation["credits"]>): ConditionItem {
  const { lower, upper, required, status, remaining } = credits;
  const extra = lower !== null && upper !== null && upper > lower ? `, thêm ${formatNumber(upper - lower)} TC chưa rõ kết quả` : "";
  const progress = lower === null ? "chưa tính được số tín chỉ đã tích lũy"
    : `đã tích lũy ${formatNumber(lower)}/${formatNumber(required)} TC${credits.source === "calculated" ? " (ước tính)" : ""}${extra}`;
  const missing = status === "fail" && remaining !== null && remaining > 0 ? remaining : null;
  return {
    key: "credits", kind: "credits", status, title: "Tổng số tín chỉ tích lũy", progress,
    shortfall: missing === null ? null : `còn thiếu ${formatNumber(missing)} TC`,
    note: status === "unknown" ? (extra ? "một số học phần có điểm nhưng chưa rõ kết quả" : "chưa xác định được tổng số tín chỉ tích lũy") : null,
    deficit: status === "fail" ? `${missing === null ? "" : `${formatNumber(missing)} `}tín chỉ tích lũy` : null,
    undecided: status === "unknown" ? "tổng số tín chỉ tích lũy" : null,
  };
}

function gpaCondition(gpa: GraduationEvaluation["gpa"]): ConditionItem {
  const { actual, required, status, remaining, scale } = gpa;
  // The server's reason is a sentence; it reads as the continuation of "Điểm trung bình tích lũy: …".
  const reason = gpa.reason.trim() ? lowerFirst(gpa.reason) : "";
  const progress = actual === null ? (status === "unknown" && reason ? reason : "chưa có điểm trung bình tích lũy")
    : `hiện ${formatGpa(shownGpa(actual, required, status))}${required === null ? "" : `, yêu cầu tối thiểu ${formatGpa(required)}`}${gpa.source === "calculated" ? " (tính tham khảo)" : ""}`;
  const missing = status === "fail" && remaining !== null && remaining > 0 ? remaining : null;
  return {
    key: "gpa", kind: "gpa", status, title: `Điểm trung bình tích lũy (hệ ${scale})`, progress,
    shortfall: missing === null ? null : `còn thiếu ${formatGpaShortfall(missing)} điểm`,
    note: status === "unknown" && actual !== null ? reason || "chưa xác định được điểm trung bình tích lũy" : null,
    deficit: status === "fail" ? `${missing === null ? "" : `${formatGpaShortfall(missing)} `}điểm trung bình tích lũy` : null,
    undecided: status === "unknown" ? "điểm trung bình tích lũy" : null,
  };
}

/**
 * Every graduation condition in a fixed order, the same on the graduation page and on the
 * competency page: the standard's groups, the GPA, then the total credits last.
 */
export function conditionItems(evaluation: Pick<GraduationEvaluation, "groups" | "credits" | "gpa">): ConditionItem[] {
  return [
    ...evaluation.groups.map(groupCondition),
    gpaCondition(evaluation.gpa),
    ...(evaluation.credits ? [creditsCondition(evaluation.credits)] : []),
  ];
}

/**
 * Credits the failing groups still need, counted toward the accumulated total: an elective group its
 * missing credits (0 for a group of condition-only (*) courses), a mandatory group the credits of its
 * courses not passed yet. Null when a group's share cannot be told (unknown credits, mixed (*) group).
 */
export function failingGroupCredits(evaluation: Pick<GraduationEvaluation, "groups">): number | null {
  let total = 0;
  for (const group of evaluation.groups) {
    if (group.status !== "fail") continue;
    if (group.kind === "elective") {
      const condition = group.courses.filter((course) => course.conditionOnly).length;
      if (condition && condition === group.courses.length) continue;
      if (condition || group.remaining === null) return null;
      total += group.remaining;
    } else {
      for (const course of group.courses) {
        if (isPassedState(course.state) || course.conditionOnly) continue;
        if (course.credits === null) return null;
        total += course.credits;
      }
    }
  }
  return total;
}

/** The total-credit shortfall is fully explained by the failing groups: finishing them also completes the total. */
export function creditsCoveredByGroups(evaluation: Pick<GraduationEvaluation, "groups" | "credits">): boolean {
  const credits = evaluation.credits;
  if (credits?.status !== "fail" || credits.remaining === null || credits.remaining <= 0) return false;
  const groups = failingGroupCredits(evaluation);
  return groups !== null && groups > 0 && groups + 1e-9 >= credits.remaining;
}

type Verdict = { tone: Tone; glyph: string; text: string };
/**
 * The banner, the same sentence on the graduation page and on the competency page: pass, every
 * failing part with its shortfall (a total-credit shortfall the failing groups already explain is
 * said once, after them), or what is still undecided.
 */
export function verdictHeadline(evaluation: Pick<GraduationEvaluation, "status" | "groups" | "credits" | "gpa">): Verdict {
  const items = conditionItems(evaluation);
  if (evaluation.status === "pass") {
    return { tone: "pass", glyph: "✓", text: "Bạn đã đủ các điều kiện xét tốt nghiệp theo tiêu chuẩn của khóa (tham khảo)." };
  }
  if (evaluation.status === "fail") {
    const covered = creditsCoveredByGroups(evaluation);
    const parts = items.filter((item) => item.status === "fail" && item.deficit && !(covered && item.kind === "credits")).map((item) => item.deficit!);
    const credits = evaluation.credits;
    const failingGroups = evaluation.groups.filter((group) => group.status === "fail");
    const total = covered && credits
      ? ` Tổng số tín chỉ tích lũy (${formatNumber(credits.lower)}/${formatNumber(credits.required)}) cũng sẽ đủ khi bạn hoàn thành ${failingGroups.length === 1 ? groupInSentence(groupTitle(failingGroups[0]!)) : "các nhóm trên"}.`
      : "";
    return {
      tone: "fail", glyph: "✗",
      text: parts.length ? `Hiện tại bạn chưa đủ điều kiện xét tốt nghiệp vì còn thiếu ${joinVi(parts)}.${total}` : "Hiện tại bạn chưa đủ điều kiện xét tốt nghiệp theo bảng điểm.",
    };
  }
  const parts = items.filter((item) => item.status === "unknown" && item.undecided).map((item) => item.undecided!);
  return {
    tone: "unknown", glyph: "?",
    text: parts.length ? `Chưa đủ dữ liệu để kết luận vì chưa xác định được ${joinVi(parts)}.` : "Chưa đủ dữ liệu để kết luận điều kiện xét tốt nghiệp.",
  };
}

type CriteriaRow = { key: string; title: string; actual: string; required: string; status: GradStatus; note: string | null };
const range = (lower: number | null, upper: number | null) =>
  lower === null ? "—" : upper !== null && upper > lower ? `${formatNumber(lower)}–${formatNumber(upper)}` : formatNumber(lower);
/** The criteria table of the competency page: the same conditions, order and numbers as conditionItems. */
export function criteriaRows(evaluation: Pick<GraduationEvaluation, "groups" | "credits" | "gpa">): CriteriaRow[] {
  const { gpa, credits } = evaluation;
  return [
    ...evaluation.groups.map((group) => ({
      key: group.id, title: groupTitle(group), status: group.status, note: null,
      actual: group.lower === null ? "—" : `${range(group.lower, group.upper)} ${group.unit}`,
      required: group.required === null ? "—" : `${formatNumber(group.required)} ${group.unit}`,
    })),
    {
      key: "gpa", title: `Điểm trung bình tích lũy (hệ ${gpa.scale})`, status: gpa.status,
      actual: gpa.actual === null ? "—" : formatGpa(shownGpa(gpa.actual, gpa.required, gpa.status)),
      required: gpa.required === null ? "—" : formatGpa(gpa.required),
      note: gpa.source === "calculated" ? "tính tham khảo từ điểm các học phần" : null,
    },
    ...(credits ? [{
      key: "credits", title: "Tổng số tín chỉ tích lũy", status: credits.status,
      actual: `${range(credits.lower, credits.upper)} TC`, required: `${formatNumber(credits.required)} TC`,
      note: credits.source === "calculated" ? "ước tính, không tính môn điều kiện" : null,
    }] : []),
  ];
}

/** Data warnings of the evaluation, as notes for the student. */
export function warningNotes(evaluation: Pick<GraduationEvaluation, "warnings">): { code: string; text: string }[] {
  return evaluation.warnings.map((warning) => {
    switch (warning.code) {
      case "results_inferred":
        return { code: warning.code, text: `${formatNumber(warning.count ?? 0)} học phần trong tiêu chuẩn có ô Kết quả trống trong PDF (chỉ có biểu tượng), nên Đạt/Chưa đạt được suy ra từ điểm chữ chính thức: A+ đến D là Đạt, F là Chưa đạt.` };
      case "credits_mismatch": {
        const lower = warning.computedLower ?? null, upper = warning.computedUpper ?? null;
        const range = lower === null ? "—" : upper !== null && upper !== lower ? `${formatNumber(lower)}–${formatNumber(upper)}` : formatNumber(lower);
        return { code: warning.code, text: `Tổng số tín chỉ tích lũy in trên bảng điểm là ${formatNumber(warning.printed ?? null)} TC, nhưng các học phần Đạt trong chương trình cộng lại được ${range} TC. Kết quả từng học phần có thể chưa chính xác; hãy đối chiếu với PDF gốc.` };
      }
      case "printed_credits_unreadable":
        return { code: warning.code, text: "Không đọc được dòng Tổng số tín chỉ tích lũy trong bảng điểm, nên số tín chỉ tích lũy là ước tính từ các học phần Đạt." };
      case "ocr_needs_review":
        return { code: warning.code, text: "Bảng điểm được đọc bằng nhận dạng ảnh (OCR) và còn chỗ cần kiểm tra. Hãy đối chiếu kết quả với PDF gốc." };
      case "standard_ambiguous_codes":
        return { code: warning.code, text: "Tiêu chuẩn có mã học phần trùng hoặc thiếu nên một số nhóm chưa đối chiếu được. Khoa sẽ rà soát lại tiêu chuẩn." };
      case "credit_transfer_needed":
        return { code: warning.code, text: `${formatNumber(warning.count ?? 0)} học phần bạn đã học trả nợ với khóa sau được tính là đã đạt. Bạn cần làm thủ tục chuyển điểm các học phần này; nếu không, nhà trường vẫn tính là còn nợ môn.` };
      default:
        return { code: String(warning.code), text: "Dữ liệu bảng điểm có chỗ cần kiểm tra lại." };
    }
  });
}

/** How the credits and the GPA were read, plus the group rules (the "Cách đối chiếu" note). */
export function methodNotes(evaluation: Pick<GraduationEvaluation, "credits" | "gpa">): string[] {
  const notes = [
    "Nhóm bắt buộc phải đạt tất cả học phần, kể cả môn điều kiện (*). Nhóm tự chọn chỉ cần đủ số tín chỉ yêu cầu, không phải học hết các học phần. Môn (*) giúp hoàn thành nhóm nhưng không cộng tín chỉ tích lũy. Học phần miễn thi (MT) được tính là đạt.",
  ];
  if (evaluation.credits?.source === "printed") notes.push("Số tín chỉ tích lũy lấy từ dòng Tổng số tín chỉ tích lũy của học kỳ có kết quả gần nhất trong bảng điểm.");
  if (evaluation.credits?.source === "calculated") notes.push("Số tín chỉ tích lũy là ước tính: cộng tín chỉ các học phần Đạt trong chương trình, mỗi mã học phần một lần, không tính môn điều kiện (*).");
  if (evaluation.gpa.source === "printed") notes.push(`Điểm trung bình lấy từ dòng điểm trung bình tích lũy hệ ${evaluation.gpa.scale} của học kỳ có kết quả gần nhất.`);
  if (evaluation.gpa.source === "calculated") notes.push(`Bảng điểm chưa có điểm trung bình tích lũy hệ ${evaluation.gpa.scale}. Điểm được tính tham khảo theo tín chỉ, lấy điểm cao nhất của mỗi mã học phần và bỏ môn (*)/MT; không quy đổi giữa hệ 4 và hệ 10.`);
  return notes;
}

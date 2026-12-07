// The deterministic "Đề xuất điều cần làm" of the #graduation page, with the two ways of the thesis group.
import { codeKey, joinVi, upperFirst } from "../../shared/text";
import { creditsCoveredByGroups, failingGroupCredits } from "./student-graduation-conditions";
import {
  COURSE_STATES, courseStateText, foldName, formatGpa, formatGpaShortfall, formatNumber, groupInSentence, groupTitle, isPassedState, type Tone,
} from "./student-graduation-format";
import type { GradCourseState, GraduationCourseRow, GraduationEvaluation, GraduationGroupEvaluation } from "./student-graduation-types";

export type SuggestionCourse = { key: string; code: string; name: string; credits: number | null; glyph: string; state: string; tone: Tone; detail: string | null };
export type SuggestionItem = {
  key: string;
  text: string;
  /** Lead of the course list when the text does not end with one ("Các học phần chưa đạt trong nhóm:"). */
  coursesLabel: string | null;
  courses: SuggestionCourse[];
  note: string | null;
  /** A second, fallback path with its own course list (the thesis group's replacement courses). */
  alternative?: { label: string; courses: SuggestionCourse[] } | null;
};

const suggestionCourse = (row: GraduationCourseRow, index: number): SuggestionCourse => ({
  key: `${row.code}:${index}`, code: row.code, name: row.name, credits: row.credits,
  glyph: COURSE_STATES[row.state].glyph, state: courseStateText(row), tone: COURSE_STATES[row.state].tone, detail: null,
});

/* ------------------------------------------------------------ thesis group */

const THESIS_NAME = /\b(do an|khoa luan) tot nghiep\b/;

type ThesisOption = {
  /** The graduation thesis (Đồ án / Khóa luận tốt nghiệp) whose credits alone complete the group. */
  thesis: GraduationCourseRow;
  /** The group's other courses: the replacement path ("học phần thay thế KL/ĐA TN"). */
  replacements: GraduationCourseRow[];
  /** not_started: nothing taken yet; replacement: a replacement course is passed, in progress or graded; thesis_in_progress. */
  path: "not_started" | "replacement" | "thesis_in_progress";
};

/**
 * The thesis rule, identical to the server's graduation advice prompt (apps/api/src/graduation/thesis.ts):
 * in a failing elective group, a course named "Đồ án/Khóa luận tốt nghiệp" whose credits reach the
 * group's requirement is the main path; the other courses are the fallback. Null for other groups.
 */
export function thesisOption(group: GraduationGroupEvaluation): ThesisOption | null {
  if (group.kind !== "elective" || group.status === "pass" || group.required === null) return null;
  const required = group.required;
  const thesis = group.courses.find((course) => THESIS_NAME.test(foldName(course.name)) && course.credits !== null && course.credits >= required);
  if (!thesis) return null;
  const replacements = group.courses.filter((course) => course !== thesis);
  const started = replacements.some((course) => startsReplacementPath(course.state));
  return { thesis, replacements, path: thesis.state === "in_progress" ? "thesis_in_progress" : started ? "replacement" : "not_started" };
}

/** A replacement course in this state puts the student on the replacement path; a failed attempt does not. */
const startsReplacementPath = (state: GradCourseState) => isPassedState(state) || state === "in_progress" || state === "graded_unknown";

/**
 * The way the system recommends, the server's thesisWay (apps/api/src/graduation/thesis.ts, user 2026-11-03): not started,
 * the cumulative GPA on the 4-point scale picks the thesis or the replacement courses; null without such a GPA. An internal
 * setting since 2026-11-10 (user: "cái này như kiểu là cài đặt ngầm trong hệ thống vậy thôi sẽ hiện ra như kiểu đề xuất tất
 * nhiên và vẫn có giữ lại môn đồ án tốt nghiệp do sinh viên chọn hết mà"): the page shows the recommendation as one, never the
 * GPA or the threshold behind it, lists the other way as an option, and follows the way the student chose in Kế hoạch học kỳ.
 */
const THESIS_MIN_GPA = 2.8;
export function thesisWay(path: ThesisOption["path"], gpa: Pick<GraduationEvaluation["gpa"], "actual" | "scale">): "thesis" | "replacement" | null {
  if (path !== "not_started" || gpa.actual === null || gpa.scale !== 4) return null;
  return gpa.actual >= THESIS_MIN_GPA - 1e-9 ? "thesis" : "replacement";
}

/**
 * The way the student chose in Kế hoạch học kỳ (the server's thesisChoice): their own courses of the group there (API
 * StudentGraduation.thesisPlan), the thesis, a replacement course, or both; null when they placed none.
 */
export function plannedThesisWay(option: Pick<ThesisOption, "thesis" | "replacements">, planned: ReadonlySet<string>): "thesis" | "replacement" | "both" | null {
  const has = (code: string) => planned.has(code.trim().toUpperCase());
  const thesis = has(option.thesis.code), replacement = option.replacements.some((course) => has(course.code));
  return thesis && replacement ? "both" : thesis ? "thesis" : replacement ? "replacement" : null;
}
/**
 * Only Chuyên đề tốt nghiệp 1 and 2 replace the thesis when the group has them (user: "là môn học thay thế đồ án tốt
 * nghiệp thôi") and they complete its quota; else every other course (the server's replacementPath).
 */
const TOPIC_NAME = /\bchuyen de tot nghiep\b/;
const replacementPath = (replacements: GraduationCourseRow[], required: number | null) => {
  const topics = replacements.filter((course) => TOPIC_NAME.test(foldName(course.name)));
  const enough = required === null || topics.reduce((sum, course) => sum + (course.credits ?? 0), 0) + 1e-9 >= required;
  return topics.length && enough ? topics : replacements;
};
/** "đồ án tốt nghiệp" or "khóa luận tốt nghiệp", as the course is named. */
const thesisKind = (thesis: Pick<GraduationCourseRow, "name">) => /khoa luan/.test(foldName(thesis.name)) ? "khóa luận tốt nghiệp" : "đồ án tốt nghiệp";

/** Said when the student's plan holds both ways (user 2026-11-10): neutrally, nothing is taken out of the plan. */
const BOTH_WAYS_NOTE = "Kế hoạch học kỳ của bạn có cả hai phương án; chỉ cần một phương án để hoàn thành nhóm.";
const CONFIRM_NOTE = "Hãy xác nhận điều kiện đăng ký với cố vấn học tập.";

/**
 * The thesis group's item (user 2026-11-10: the GPA rule is an internal setting, the student chooses): a path the transcript
 * shows goes on; otherwise the way the student chose in Kế hoạch học kỳ ("như bạn đã chọn trong Kế hoạch học kỳ"), else the
 * way the system recommends ("Đề xuất: …"), never with the GPA or a threshold, and the other way below as an option ("Hoặc
 * … nếu bạn chọn phương án này"). A plan holding both ways only hears that one is enough. Without a recommendation (no GPA
 * on the 4-point scale) the thesis is the program's main option, as before.
 */
function thesisSuggestion(group: GraduationGroupEvaluation, option: ThesisOption, gpa: Pick<GraduationEvaluation["gpa"], "actual" | "scale">,
  planned: ReadonlySet<string> = new Set()): SuggestionItem {
  const title = groupInSentence(groupTitle(group));
  const { thesis, replacements, path } = option;
  const credits = thesis.credits === null ? "" : ` (${formatNumber(thesis.credits)} TC)`;
  const key = `group:${group.id}`;
  const choice = plannedThesisWay(option, planned);
  if (path === "thesis_in_progress") {
    const also = choice === "replacement" || choice === "both" ? `Kế hoạch học kỳ của bạn cũng có học phần thay thế ${thesisKind(thesis)}; chỉ cần một phương án để hoàn thành nhóm.` : null;
    return { key, text: `Hoàn thành ${thesis.name}${credits} bạn đang học: học phần này đủ số tín chỉ của ${title}.`, coursesLabel: null, courses: [suggestionCourse(thesis, 0)], note: also };
  }
  if (path === "replacement") {
    // Same arithmetic as the advice prompt: courses in progress or without a result count once they pass.
    const started = replacements.filter((course) => startsReplacementPath(course.state));
    const pending = started.filter((course) => !isPassedState(course.state));
    const pendingCredits = pending.every((course) => course.credits !== null) ? pending.reduce((sum, course) => sum + course.credits!, 0) : null;
    const need = !pending.length ? group.remaining : group.remaining === null || pendingCredits === null ? null : Math.max(0, group.remaining - pendingCredits);
    const rest = need !== null && need <= 0 ? [] : replacements.filter((course) => !startsReplacementPath(course.state));
    return {
      key,
      text: need !== null && need <= 0 && pending.length
        ? `Hoàn thành ${joinVi(pending.map((course) => course.name))} đang học là đủ số tín chỉ của ${title} theo phương án học phần thay thế ${thesisKind(thesis)}.`
        : need !== null && need > 0
          ? `Học thêm ít nhất ${formatNumber(need)} tín chỉ trong ${title} theo phương án học phần thay thế ${thesisKind(thesis)} mà bạn đã bắt đầu${pending.length ? ` (ngoài ${pending.length > 1 ? "các học phần" : "học phần"} đang học)` : ""}.`
          : `Hoàn thành ${title} theo phương án học phần thay thế ${thesisKind(thesis)} mà bạn đã bắt đầu.`,
      coursesLabel: rest.length ? "Học phần thay thế còn lại:" : null,
      courses: rest.map(suggestionCourse),
      note: `Bạn đã học theo phương án này: ${joinVi(started.map((course) => `${course.name} (${courseStateText(course).toLowerCase()})`))}.`
        + (choice === "thesis" || choice === "both" ? ` Kế hoạch học kỳ của bạn cũng có ${thesis.name}; chỉ cần một phương án để hoàn thành nhóm.` : ""),
    };
  }
  // The replacement path (Chuyên đề tốt nghiệp 1 and 2, else every other course: K28), the student's own courses first.
  const open = (course: GraduationCourseRow) => !isPassedState(course.state);
  const isPlanned = (course: GraduationCourseRow) => planned.has(course.code.trim().toUpperCase());
  const advised = replacementPath(replacements, group.required).filter(open);
  /** "học Chuyên đề Tốt nghiệp 1 và Chuyên đề Tốt nghiệp 2", or the credits to choose among other replacement courses. */
  const replacementWhat = (courses: readonly GraduationCourseRow[]) => courses.length && courses.every((course) => TOPIC_NAME.test(foldName(course.name)))
    ? `học ${joinVi(courses.map((course) => course.name))}`
    : `chọn đủ ${formatNumber(group.remaining ?? group.required)} tín chỉ trong các học phần thay thế ${thesisKind(thesis)}`;
  const way = choice === "thesis" || choice === "replacement" ? choice : thesisWay(path, gpa);
  const own = way !== null && choice === way;
  const note = choice === "both" ? `${BOTH_WAYS_NOTE} ${CONFIRM_NOTE}` : CONFIRM_NOTE;
  if (way === "thesis") {
    return {
      key,
      text: own
        ? `Đăng ký ${thesis.name}${credits} để hoàn thành ${title} như bạn đã chọn trong Kế hoạch học kỳ; một học phần đủ ${formatNumber(group.required)} tín chỉ của nhóm.`
        : `Đề xuất: đăng ký ${thesis.name}${credits} để hoàn thành ${title}; một học phần đủ ${formatNumber(group.required)} tín chỉ của nhóm.`,
      coursesLabel: null,
      courses: [suggestionCourse(thesis, 0)],
      note,
      alternative: advised.length ? { label: `Hoặc ${replacementWhat(advised)} nếu bạn chọn phương án này`, courses: advised.map(suggestionCourse) } : null,
    };
  }
  if (way === "replacement") {
    const courses = own ? [...new Set([...replacements.filter((course) => open(course) && isPlanned(course)), ...advised])] : advised;
    return {
      key,
      text: own ? `${upperFirst(replacementWhat(courses))} để hoàn thành ${title} như bạn đã chọn trong Kế hoạch học kỳ.`
        : `Đề xuất: ${replacementWhat(courses)} để hoàn thành ${title}.`,
      coursesLabel: null,
      courses: courses.map(suggestionCourse),
      note,
      alternative: { label: `Hoặc làm ${thesis.name}${credits} nếu bạn chọn phương án này`, courses: [suggestionCourse(thesis, 0)] },
    };
  }
  const others = replacements.filter(open);
  return {
    key,
    text: `Đăng ký ${thesis.name}${credits} để hoàn thành ${title}. Đây là phương án chính của chương trình: một học phần đủ ${formatNumber(group.required)} tín chỉ của nhóm.`,
    coursesLabel: null,
    courses: [suggestionCourse(thesis, 0)],
    note: `${choice === "both" ? `${BOTH_WAYS_NOTE} ` : ""}Chỉ chọn học phần thay thế khi bạn không làm ${thesisKind(thesis)} theo quy định của Khoa; hãy xác nhận điều kiện đăng ký với cố vấn học tập.`,
    alternative: others.length ? { label: `Phương án thay thế: chọn đủ ${formatNumber(group.remaining ?? group.required)} tín chỉ trong các học phần sau`, courses: others.map(suggestionCourse) } : null,
  };
}

/**
 * The deterministic "Đề xuất điều cần làm" (always shown, AI or not): per failing mandatory group
 * its missing courses, per failing elective group the credits to choose and its not-passed courses
 * (the thesis first when the group has one), the credit and GPA shortfalls (with retake candidates),
 * courses in progress and unread results. thesisPlan: the thesis group's courses the student placed in Kế hoạch học kỳ
 * (API StudentGraduation.thesisPlan), the way they chose.
 */
export function suggestionItems(evaluation: GraduationEvaluation, thesisPlan: readonly string[] = []): SuggestionItem[] {
  const planned = new Set(thesisPlan.map(codeKey));
  const items: SuggestionItem[] = [];
  // A course passed under another code with the same name still counts as owed until its grade is transferred.
  const transfers = evaluation.creditTransfers ?? [];
  if (transfers.length) {
    items.push({
      key: "credit-transfer",
      text: `Làm thủ tục chuyển điểm ${formatNumber(transfers.length)} học phần bạn đã học trả nợ với khóa sau. Trang này đang tính các học phần đó là đã đạt; nếu không chuyển điểm, nhà trường vẫn tính là bạn còn nợ môn.`,
      coursesLabel: null,
      courses: transfers.map((transfer, index) => ({
        key: `transfer:${transfer.code}:${index}`, code: transfer.code, name: transfer.name, credits: transfer.credits,
        glyph: "⇄", state: "Cần chuyển điểm", tone: "info",
        detail: `đã học trả nợ (mã ${transfer.viaCode})`,
      })),
      note: "Liên hệ Phòng Đào tạo hoặc cố vấn học tập để làm thủ tục chuyển điểm.",
    });
  }
  for (const group of evaluation.groups) {
    if (group.status !== "fail") continue;
    const title = groupInSentence(groupTitle(group));
    const open = group.courses.filter((course) => !isPassedState(course.state)).map(suggestionCourse);
    const thesis = thesisOption(group);
    if (group.kind === "mandatory") {
      const count = group.remaining ?? open.length;
      items.push({ key: `group:${group.id}`, text: `Hoàn thành ${formatNumber(count)} môn còn thiếu trong ${title}:`, coursesLabel: null, courses: open, note: null });
    } else if (thesis) {
      items.push(thesisSuggestion(group, thesis, evaluation.gpa, planned));
    } else {
      items.push({
        key: `group:${group.id}`,
        text: group.remaining !== null && group.remaining > 0
          ? `Chọn học thêm ít nhất ${formatNumber(group.remaining)} tín chỉ trong ${title}.`
          : `Chọn học thêm học phần trong ${title} cho đủ số tín chỉ yêu cầu.`,
        coursesLabel: open.length ? "Các học phần bạn chưa đạt trong nhóm:" : null,
        courses: open,
        note: open.length ? "Chỉ cần đủ số tín chỉ của nhóm, không phải học hết các học phần." : "Nhóm không còn học phần nào khác trong tiêu chuẩn; hãy trao đổi với cố vấn học tập.",
      });
    }
  }
  const gpa = evaluation.gpa;
  if (gpa.status === "fail") {
    const target = gpa.required === null ? "" : ` để đạt ${formatGpa(gpa.required)}`;
    items.push({
      key: "gpa",
      text: gpa.remaining !== null && gpa.remaining > 0
        ? `Nâng điểm trung bình tích lũy (hệ ${gpa.scale}) thêm ít nhất ${formatGpaShortfall(gpa.remaining)} điểm${target}.`
        : `Nâng điểm trung bình tích lũy (hệ ${gpa.scale})${target}.`,
      coursesLabel: evaluation.improvementCandidates.length ? "Có thể đăng ký học cải thiện hoặc học lại các học phần điểm thấp:" : null,
      courses: evaluation.improvementCandidates.map((course, index) => ({
        key: `${course.code}:${index}`, code: course.code, name: course.name, credits: course.credits,
        glyph: course.state === "failed" ? "↻" : "↑",
        state: course.state === "failed" ? "Học lại" : "Học cải thiện", tone: course.state === "failed" ? "fail" : "info",
        detail: `điểm ${formatNumber(course.score)}/${course.scale}${course.letter ? ` (${course.letter})` : ""}`,
      })),
      note: evaluation.improvementCandidates.length
        ? "Ưu tiên học phần điểm thấp và nhiều tín chỉ; môn điều kiện (*) và MT không tính vào điểm trung bình."
        : "Hãy trao đổi với cố vấn học tập để chọn học phần học cải thiện.",
    });
  }
  const credits = evaluation.credits;
  if (credits?.status === "fail") {
    const groupCredits = failingGroupCredits(evaluation);
    const remaining = credits.remaining !== null && credits.remaining > 0 ? credits.remaining : null;
    items.push({
      key: "credits", coursesLabel: null, courses: [], note: null,
      text: remaining === null ? `Tích lũy đủ ${formatNumber(credits.required)} tín chỉ theo tiêu chuẩn.`
        : creditsCoveredByGroups(evaluation)
          ? `Tổng số tín chỉ tích lũy (hiện ${formatNumber(credits.lower)}/${formatNumber(credits.required)}) sẽ đủ khi bạn hoàn thành các việc ở trên; không cần học thêm học phần khác.`
          : groupCredits !== null && groupCredits > 0
            ? `Ngoài các nhóm ở trên, tích lũy thêm ít nhất ${formatNumber(remaining - groupCredits)} tín chỉ để đạt ${formatNumber(credits.required)} tín chỉ tích lũy.`
            : `Tích lũy thêm ít nhất ${formatNumber(remaining)} tín chỉ để đạt ${formatNumber(credits.required)} tín chỉ tích lũy.`,
    });
  }
  // A course an earlier item already names (the thesis being written, a missing mandatory course) is not listed again.
  const named = new Set(items.flatMap((item) => [...item.courses, ...(item.alternative?.courses ?? [])].map((course) => course.code)));
  const ongoing = evaluation.inProgress.filter((course) => !named.has(course.code));
  if (ongoing.length) {
    items.push({
      key: "in-progress", text: `Hoàn thành ${formatNumber(ongoing.length)} học phần đang học:`, coursesLabel: null,
      courses: ongoing.map(suggestionCourse), note: null,
    });
  }
  if (evaluation.unknownResults.length) {
    items.push({
      key: "unknown-results", text: `Kiểm tra kết quả ${formatNumber(evaluation.unknownResults.length)} học phần có điểm nhưng chưa rõ Đạt/Chưa đạt:`,
      coursesLabel: null, courses: evaluation.unknownResults.map(suggestionCourse), note: "Đối chiếu với bảng điểm PDF gốc hoặc hỏi Phòng Đào tạo.",
    });
  }
  if (!items.length) {
    items.push({
      key: evaluation.status === "pass" ? "official" : "check", coursesLabel: null, courses: [], note: null,
      text: evaluation.status === "pass" ? "Theo dõi thông báo xét tốt nghiệp chính thức của nhà trường."
        : "Kiểm tra lại bảng điểm đã import và trao đổi với cố vấn học tập nếu cần.",
    });
  }
  return items;
}

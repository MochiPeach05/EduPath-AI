// Prompt for the AI graduation advice (design §5.6). Pure: no DB, no network.
// Built only from the server's graduation evaluation, the standard's name/version and the
// profile's cohort and specialty: never a name, student code, email, class, interests, PDF or
// file name. Every standard/admin string is sanitized because Ollama/llama.cpp parses
// special-token strings inside message content.
import { courseKey, isPassedState } from "../../competency-assessment/course-state.js";
import { formatGpa, formatGpaShortfall, formatNumber, GPA_NAMES, namedScoreList, sanitizeText, shownGpa, termText } from "../../competency-assessment/ai/prompt-text.js";
import type { JsonSchema } from "../../competency-assessment/ai/schema.js";
import { numberFactsOf, type NamedScore } from "../../competency-assessment/ai/validate.js";
import { specialtyLabel } from "../../competency-assessment/specialty.js";
import type { GraduationStandardInput } from "../../competency-assessment/types.js";
import type {
  GradCourseState, GradStatus, GraduationCourseRow, GraduationEvaluation, GraduationGroupEvaluation, GraduationWarning,
} from "../evaluation.js";
import type { StudentGraduation, StudentGraduationProfile } from "../student-graduation.js";
import {
  followedThesisWay, replacementPath, startsReplacementPath, thesisChoice, thesisNoun, thesisOption, thesisWay, type ThesisGpa, type ThesisOption,
} from "../thesis.js";
import { buildGraduationAdviceSchema, GRADUATION_ADVICE_LIMITS as L } from "./schema.js";

/**
 * Part of the advice fingerprint (student-graduation.ts): a new version re-queues every student's advice. v4 (user
 * 2026-11-03: "điểm của sinh viên mà ổn thì đề xuất làm đồ án tốt nghiệp còn thấp thì làm 2 môn thay thế đó", "TB tích lũy từ
 * 2,80"): the thesis group names the way the system advises by the cumulative GPA, and the rules ask for that way only.
 * v5 (review 2026-11-04: AI texts dropped decimals): the GPA, its minimum and shortfall with two decimals and the scale like
 * the page ("2,85/4", "yêu cầu tối thiểu 2,00/4", "còn thiếu 0,15 điểm"), course scores "1,5/4"; rule 1 asks to copy decimals,
 * and an item with a number that lost them is dropped (validate.ts, truncatedNumber).
 * v6 (user 2026-11-10: "Nhận xét không bao giờ nhận xét bạn đã đủ tất cả mà không cần học gì mà vẫn phải khuyến khích sinh
 * viên học thêm kiến thức từ bên ngoài, tự học … kiểm tra luôn các nhận xét AI khác"): with every condition met the advice
 * no longer only congratulates; it still encourages learning beyond the program, with one such step in nextSteps.
 * v7 (user 2026-11-10: "Không ghi câu này điểm TB tích lũy của bạn 2,76, dưới 2,80 … cái này như kiểu là cài đặt ngầm trong
 * hệ thống vậy thôi sẽ hiện ra như kiểu đề xuất tất nhiên và vẫn có giữ lại môn đồ án tốt nghiệp do sinh viên chọn hết mà"):
 * the thesis group's lines give the way the student chose in Kế hoạch học kỳ (StudentGraduation.thesisPlan, also in the
 * fingerprint), else the way the system recommends, never the GPA or the threshold behind it, and the other way as an
 * option still open; the rules ask to present the recommendation as one, never explained by the GPA, to respect the
 * student's choice, and to say one way is enough when the plan holds both.
 */
export const GRADUATION_ADVICE_PROMPT_VERSION = "grad-advice-v7";

/** Ollama options sent with every job (worker adds think/stream/truncate/keep_alive/model). num_ctx must stay 16384. */
export const GRADUATION_ADVICE_OPTIONS = { num_ctx: 16384, num_predict: 2048, temperature: 0.3, top_p: 0.95, top_k: 64 } as const;

/** Condition keys besides the groups (G1…). */
export const CREDITS_KEY = "CREDITS";
export const GPA_KEY = "GPA";
/** Labels the stored advice shows for the non-group keys and for GENERAL. */
export const CREDITS_LABEL = "Tổng số tín chỉ tích lũy";
export const GPA_LABEL = "Điểm trung bình tích lũy";
export const GENERAL_LABEL = "Lời khuyên chung";

/** Courses listed per group that is not passed, in section [4]. */
export const MAX_MISSING_COURSES_PER_GROUP = 12;

/** One condition of the data block: G1… map to a standard group, CREDITS and GPA to none. */
export type GraduationAdviceKey = { key: string; groupId: string | null; label: string };

/** Everything a worker needs for one job plus the key map; stored in stu_grad_advice.ai_input. */
type GraduationAdviceAiInput = {
  system: string;
  user: string;
  schema: JsonSchema;
  options: typeof GRADUATION_ADVICE_OPTIONS;
  promptVersion: string;
  /** Server-only key map (validation and labels); never sent to the worker. */
  keys: GraduationAdviceKey[];
  /** Server-only (v5): the scores with decimals of the data block by GPA and course name (validate.ts, truncatedNamedScore). */
  scores: NamedScore[];
};

export const GRADUATION_ADVICE_SYSTEM_PROMPT = `Bạn là cố vấn học tập của Khoa Công nghệ Thông tin, Trường Đại học Văn Lang, viết lời khuyên trên EduPath AI cho một sinh viên về điều kiện xét tốt nghiệp.
Hệ thống đã đối chiếu bảng điểm của sinh viên với tiêu chuẩn xét tốt nghiệp của khóa và tính sẵn mọi con số. Việc của bạn là đọc kết quả đó rồi viết lời khuyên ngắn gọn, cụ thể, làm được ngay, dành riêng cho sinh viên này.

Nguyên tắc dữ liệu (bắt buộc):
1. Chỉ dùng con số, học phần và điều kiện có trong dữ liệu. Không tự tính, cộng trừ, ước lượng hay làm tròn lại; khi nhắc số liệu, chép đúng từng chữ số như trong dữ liệu, giữ nguyên phần thập phân sau dấu phẩy, không bỏ số lẻ (dữ liệu ghi "2,85/4" thì viết 2,85, không viết 2,8 hay 3). Không tự đặt thêm số (số tuần, số giờ, phần trăm, số học kỳ).
2. Chỉ gợi ý học phần có trong mục [4], [5] hoặc [6]. Không bịa tên hay mã học phần, lịch mở lớp, giảng viên, quy định hay đường link.
3. Không hứa hẹn và không khẳng định bạn chắc chắn được xét tốt nghiệp: đây là kết quả tham khảo, kết quả xét tốt nghiệp chính thức do nhà trường công bố.
4. "Đang học" nghĩa là học phần chưa có kết quả nên chưa được tính là đạt. "Chưa rõ kết quả" nghĩa là bảng điểm có điểm nhưng chưa xác định được đạt hay chưa đạt.
5. Gọi học kỳ bằng chữ đúng như trong dữ liệu, ví dụ "học kỳ 3 năm học 2025–2026"; không viết mã học kỳ dạng HK253.

Nội dung lời khuyên:
- Thứ tự ưu tiên: các điều kiện chưa đạt, rồi học phần đang học, rồi điểm trung bình tích lũy, cuối cùng là cảnh báo dữ liệu.
- Nhóm bắt buộc chưa đạt: nêu các học phần còn phải học hoặc học lại trong mục [4].
- Nhóm tự chọn chưa đạt: nói rõ còn thiếu bao nhiêu tín chỉ, gợi ý chọn học trong các học phần được liệt kê của đúng nhóm đó, và nhắc bạn xem lịch mở lớp, điều kiện tiên quyết, trao đổi với cố vấn học tập trước khi đăng ký.
- Nhóm tự chọn có đồ án hoặc khóa luận tốt nghiệp mà dữ liệu ghi "hệ thống đề xuất" một phương án: khuyên theo phương án đó như một đề xuất của hệ thống, gọi đúng tên học phần trong dữ liệu; không giải thích phương án bằng điểm trung bình tích lũy hay bất kỳ ngưỡng điểm nào; có thể nhắc ngắn rằng bạn vẫn có thể chọn phương án khác ghi trong dữ liệu. Nhắc bạn xác nhận điều kiện đăng ký với cố vấn học tập hoặc Khoa.
- Dữ liệu ghi bạn đã chọn một phương án trong kế hoạch học kỳ: tôn trọng lựa chọn đó, khuyên hoàn thành theo đúng phương án bạn chọn kể cả khi khác phương án hệ thống thường đề xuất; không khuyên đổi phương án, không giải thích bằng điểm.
- Dữ liệu ghi kế hoạch học kỳ của bạn có cả hai phương án: nhắc rằng chỉ cần một phương án để đủ tín chỉ của nhóm và bạn tự chọn phương án phù hợp; không giải thích bằng điểm.
- Nhóm tự chọn có đồ án hoặc khóa luận tốt nghiệp mà dữ liệu ghi "phương án chính" và "phương án thay thế" (chưa có điểm trung bình tích lũy): khuyên bạn làm đồ án hoặc khóa luận tốt nghiệp (gọi đúng tên học phần trong dữ liệu) là phương án chính, vì một học phần này đã đủ số tín chỉ của nhóm. Chỉ nhắc các học phần thay thế như phương án dự phòng khi bạn không làm đồ án hoặc khóa luận tốt nghiệp theo quy định của Khoa, và phải nói rõ đó là lý do. Không tự khẳng định bạn không đủ điều kiện làm đồ án hoặc khóa luận tốt nghiệp. Nhắc bạn xác nhận điều kiện đăng ký với cố vấn học tập hoặc Khoa.
- Dữ liệu ghi bạn đã bắt đầu phương án học phần thay thế: khuyên học tiếp các học phần thay thế được liệt kê cho đủ tín chỉ của nhóm; không khuyên chuyển sang làm đồ án hoặc khóa luận tốt nghiệp.
- Dữ liệu ghi bạn đang làm đồ án hoặc khóa luận tốt nghiệp: khuyên hoàn thành tốt học phần đó, vì như vậy là đủ tín chỉ của nhóm.
- Tổng số tín chỉ tích lũy chưa đạt: nêu số tín chỉ còn thiếu đúng như trong dữ liệu. Nếu dữ liệu ghi hoàn thành các nhóm chưa đạt sẽ đủ tổng số tín chỉ tích lũy, hãy nói rõ điều đó; nếu dữ liệu ghi còn cần thêm tín chỉ ngoài các nhóm chưa đạt, nêu đúng số tín chỉ đó.
- Điểm trung bình tích lũy chưa đạt: gợi ý học cải thiện hoặc học lại các học phần ở mục [6].
- Học phần đang học: nhắc bạn hoàn thành tốt để được tính vào kết quả.
- Có cảnh báo dữ liệu: nói ngắn gọn cảnh báo đó ảnh hưởng thế nào và gợi ý kiểm tra lại bảng điểm.
- Mọi điều kiện đều đạt: chúc mừng ngắn gọn, nhắc theo dõi thông báo chính thức của nhà trường, và vẫn khuyến khích học tiếp: hoàn thành tốt các học phần đang học (nếu có), tự học kiến thức nâng cao ngoài chương trình và làm một dự án thực tế gắn với nghề nghiệp bạn hướng tới (không bịa tên khóa học, chứng chỉ hay đường link); nextSteps có ít nhất một việc tự học như vậy.
- Không bao giờ viết rằng bạn đã đủ mọi thứ hay không cần học thêm gì.

Văn phong:
- Tiếng Việt tự nhiên, ấm áp, rõ ràng; gọi sinh viên là "bạn".
- Trong văn bản gọi điều kiện bằng tên, ví dụ "Nhóm tự chọn TC306" hay "điểm trung bình tích lũy"; khóa G1, G2…, CREDITS, GPA chỉ dùng trong trường focus. Gọi học phần bằng tên, có thể kèm mã đúng như trong dữ liệu.
- Không nhắc số mục của dữ liệu như [4], [6] hay "mục 3": sinh viên không nhìn thấy dữ liệu này; hãy nêu thẳng tên học phần hoặc điều kiện.
- "TC" là tín chỉ; "môn" là số học phần.
- Chỉ viết văn bản thuần, không dùng markdown, không dùng emoji, không đưa đường link.

Chỉ trả về một đối tượng JSON đúng cấu trúc sau, không thêm bất kỳ văn bản nào bên ngoài JSON:
- summary: 1–2 câu tóm tắt tình trạng xét tốt nghiệp của bạn, tối đa ${L.summary} ký tự.
- advice: từ ${L.adviceMin} đến ${L.adviceMax} mục { focus, text } theo thứ tự ưu tiên ở trên; focus là khóa của điều kiện được bàn ở mục [3] (G1, G2…, CREDITS, GPA) hoặc GENERAL cho lời khuyên chung; text tối đa ${L.adviceText} ký tự; mỗi điều kiện tối đa một mục.
- nextSteps: từ ${L.nextStepsMin} đến ${L.nextStepsMax} việc nên làm ngay, mỗi việc tối đa ${L.nextStep} ký tự.`;

/* ------------------------------------------------------------------------ */

/** thesisPlan: the thesis group's courses the student placed in Kế hoạch học kỳ (StudentGraduation.thesisPlan, grad-advice-v7). */
type AdviceFacts = { profile: StudentGraduationProfile; standard: GraduationStandardInput; evaluation: GraduationEvaluation; thesisPlan?: readonly string[] };
/** One condition of section [3]: its line, and for CREDITS the note on what the failing groups cover. */
type Condition = GraduationAdviceKey & { status: GradStatus; line: string; note?: string };

const VERDICTS: Record<GradStatus, string> = {
  pass: "Đủ các điều kiện xét tốt nghiệp theo tiêu chuẩn của khóa (tham khảo)",
  fail: "Chưa đủ điều kiện xét tốt nghiệp",
  unknown: "Chưa đủ dữ liệu để kết luận",
};

const COURSE_STATES: Record<GradCourseState, string> = {
  passed: "đạt",
  exempt: "miễn (MT)",
  failed: "chưa đạt",
  in_progress: "đang học",
  graded_unknown: "chưa rõ kết quả",
  not_taken: "chưa học",
};
/** Section [4] lists the courses a student can act on first: ongoing, unclear, failed, then not taken. */
const STATE_ORDER: Record<GradCourseState, number> = { in_progress: 0, graded_unknown: 1, failed: 2, not_taken: 3, passed: 4, exempt: 5 };

const amount = (value: number | null) => (value === null ? "chưa rõ" : formatNumber(value));
const latestTermText = (term: string | null) => (term ? termText(term) : "chưa có học kỳ nào có điểm");

const courseCode = (course: Pick<GraduationCourseRow, "code">) => sanitizeText(course.code, 20);
const courseCredits = (credits: number | null) => (credits === null ? "chưa rõ số TC" : `${formatNumber(credits)} TC`);

function stateText(course: GraduationCourseRow): string {
  if (course.state === "failed") return `${COURSE_STATES.failed} (đã học ${course.attempts} lần)`;
  return COURSE_STATES[course.state];
}

function courseLine(course: GraduationCourseRow): string {
  const condition = course.conditionOnly ? ", học phần điều kiện" : "";
  return `${courseCode(course)} ${sanitizeText(course.name)} (${courseCredits(course.credits)}${condition}): ${stateText(course)}`;
}

function statusText(status: GradStatus, remaining: string | null, unit: string): string {
  if (status === "pass") return "đạt";
  if (status === "fail") return remaining === null ? "chưa đạt" : `chưa đạt, còn thiếu ${remaining} ${unit}`;
  return "chưa xác định";
}

/** "đã đạt 8/10 môn", with the upper bound when results are unclear. */
function progressText(lower: number | null, upper: number | null, required: number | null, unit: string): string {
  const range = lower !== null && upper !== null && upper !== lower
    ? ` (tối đa ${formatNumber(upper)} ${unit} nếu các học phần chưa rõ kết quả đều đạt)` : "";
  return `đã đạt ${amount(lower)}/${amount(required)} ${unit}${range}`;
}

function groupCondition(group: GraduationGroupEvaluation, index: number): Condition {
  const key = `G${index + 1}`;
  const label = sanitizeText(group.label);
  // v3 (2026-10-18): no CTĐT elective code (TC406 beside TC306): the codes are not in sync, and the
  // page no longer shows them, so the advice must not either.
  const kind = group.kind === "mandatory" ? "bắt buộc, tính theo số môn" : "tự chọn, tính theo tín chỉ";
  const remaining = group.remaining === null ? null : formatNumber(group.remaining);
  return {
    key, groupId: group.id, label, status: group.status,
    line: `[${key}] ${label} (${kind}): ${progressText(group.lower, group.upper, group.required, group.unit)} — ` +
      statusText(group.status, remaining, group.unit),
  };
}

/** Tolerance of the credit comparisons (float noise of half credits). */
const CREDIT_EPSILON = 1e-9;

/**
 * Credits that completing the failing groups adds to the total: the remaining credits of each
 * failing elective group (none for a group of condition-only courses: GDTC/GDQP never accumulate)
 * plus the credits of the not-passed, non-condition courses of each failing mandatory group. Null
 * when a credit is unknown or an elective group mixes condition-only and other courses.
 */
function failingGroupCredits(groups: readonly GraduationGroupEvaluation[]): number | null {
  let total = 0;
  for (const group of groups) {
    if (group.kind === "mandatory") {
      for (const course of group.courses) {
        if (isPassedState(course.state) || course.conditionOnly) continue;
        if (course.credits === null) return null;
        total += course.credits;
      }
      continue;
    }
    const conditionOnly = group.courses.filter((course) => course.conditionOnly).length;
    if (conditionOnly && conditionOnly === group.courses.length) continue;
    if (conditionOnly || group.remaining === null) return null;
    total += group.remaining;
  }
  return total;
}

/**
 * The note under a failing CREDITS line: whether completing the failing groups also completes the
 * total, or how many credits are still needed beyond them. Null when the total does not fail, no
 * group fails or the credits are unknown.
 */
function creditsNote(evaluation: GraduationEvaluation): string | null {
  const credits = evaluation.credits;
  if (credits?.status !== "fail" || credits.remaining === null || credits.remaining <= CREDIT_EPSILON) return null;
  const failing = evaluation.groups.flatMap((group, index) => (group.status === "fail" ? [{ group, key: `G${index + 1}` }] : []));
  const covered = failing.length ? failingGroupCredits(failing.map((item) => item.group)) : null;
  if (covered === null) return null;
  const keys = failing.map((item) => item.key).join(", ");
  const beyond = credits.remaining - covered;
  return beyond <= CREDIT_EPSILON
    ? `- Hoàn thành các nhóm chưa đạt (${keys}) sẽ đủ tổng số tín chỉ tích lũy`
    : `- Ngoài các nhóm chưa đạt (${keys}), còn cần thêm ${formatNumber(beyond)} TC`;
}

/** The conditions of the data block in order: groups (G1…), then CREDITS (when the standard has a minimum), then GPA. */
function conditions(evaluation: GraduationEvaluation): Condition[] {
  const list = evaluation.groups.map(groupCondition);
  const credits = evaluation.credits;
  if (credits) {
    const source = credits.source === "printed" ? "theo bảng điểm" : "ước tính từ các học phần";
    const remaining = credits.remaining === null ? null : formatNumber(credits.remaining);
    const note = creditsNote(evaluation);
    list.push({
      key: CREDITS_KEY, groupId: null, label: CREDITS_LABEL, status: credits.status,
      line: `[${CREDITS_KEY}] ${CREDITS_LABEL} (${source}): ${progressText(credits.lower, credits.upper, credits.required, "TC")} — ` +
        statusText(credits.status, remaining, "TC"),
      ...(note ? { note } : {}),
    });
  }
  const gpa = evaluation.gpa;
  const source = gpa.source === "printed" ? ", theo bảng điểm" : gpa.source === "calculated" ? ", ước tính từ điểm các học phần" : "";
  // v5: as the graduation page shows them (web formatGpa, shownGpa, formatGpaShortfall), with the scale.
  const required = gpa.required === null ? "tiêu chuẩn chưa có yêu cầu" : `yêu cầu tối thiểu ${formatGpa(gpa.required)}/${gpa.scale}`;
  const actual = gpa.actual === null ? "chưa rõ" : `${formatGpa(shownGpa(gpa.actual, gpa.required, gpa.status === "fail"))}/${gpa.scale}`;
  const status = gpa.status === "fail"
    ? gpa.remaining === null ? "chưa đạt" : `chưa đạt, còn thiếu ${formatGpaShortfall(gpa.remaining)} điểm`
    : gpa.status === "pass" ? "đạt" : `chưa xác định${gpa.reason ? ` (${sanitizeText(gpa.reason, 200)})` : ""}`;
  list.push({
    key: GPA_KEY, groupId: null, label: GPA_LABEL, status: gpa.status,
    line: `[${GPA_KEY}] ${GPA_LABEL} (thang ${gpa.scale}${source}): ${actual}, ${required} — ${status}`,
  });
  return list;
}

/** Condition keys of one evaluation (the server-only map stored in ai_input). */
export function graduationAdviceKeys(evaluation: GraduationEvaluation): GraduationAdviceKey[] {
  return conditions(evaluation).map(({ key, groupId, label }) => ({ key, groupId, label }));
}

function warningText(warning: GraduationWarning): string {
  switch (warning.code) {
    case "results_inferred":
      return `${warning.count ?? "Một số"} học phần có kết quả đạt hay chưa đạt được suy ra từ điểm chữ vì bảng điểm không ghi rõ.`;
    case "credits_mismatch": {
      const lower = warning.computedLower ?? null, upper = warning.computedUpper ?? null;
      const computed = lower === null ? "chưa rõ" : upper !== null && upper !== lower ? `${formatNumber(lower)} đến ${formatNumber(upper)}` : formatNumber(lower);
      return `Tổng số tín chỉ tích lũy in trên bảng điểm (${amount(warning.printed ?? null)} TC) khác số tín chỉ tính từ các học phần (${computed} TC).`;
    }
    case "printed_credits_unreadable":
      return "Không đọc được tổng số tín chỉ tích lũy in trên bảng điểm; hệ thống dùng số tín chỉ ước tính từ các học phần.";
    case "ocr_needs_review":
      return "Bảng điểm được nhận dạng từ ảnh (OCR) và còn chỗ cần kiểm tra lại.";
    case "standard_ambiguous_codes":
      return "Tiêu chuẩn xét tốt nghiệp có mã học phần trùng hoặc thiếu nên một số nhóm chưa xác định được.";
    case "credit_transfer_needed":
      return `${warning.count ?? "Một số"} học phần sinh viên đã học trả nợ với khóa sau và đã đạt. ` +
        "Hãy nhắc sinh viên làm thủ tục chuyển điểm các học phần này với Phòng Đào tạo; nếu không, nhà trường vẫn tính là còn nợ môn.";
  }
}

/* Section [4] -------------------------------------------------------------- */

/** Indent of the course lines under a lead line. */
const SUB = "  ";

/** The courses not passed: the ones a student can act on first (STATE_ORDER), then in standard order. */
function notPassed(courses: readonly GraduationCourseRow[]): GraduationCourseRow[] {
  return courses
    .map((course, order) => ({ course, order }))
    .filter(({ course }) => !isPassedState(course.state))
    .sort((a, b) => STATE_ORDER[a.course.state] - STATE_ORDER[b.course.state] || a.order - b.order)
    .map(({ course }) => course);
}

/** One "- course" line per course, at most MAX_MISSING_COURSES_PER_GROUP. */
function courseLines(courses: readonly GraduationCourseRow[], indent = ""): string[] {
  const lines = courses.slice(0, MAX_MISSING_COURSES_PER_GROUP).map((course) => `${indent}- ${courseLine(course)}`);
  if (courses.length > MAX_MISSING_COURSES_PER_GROUP) lines.push(`${indent}… và ${courses.length - MAX_MISSING_COURSES_PER_GROUP} học phần khác`);
  return lines;
}

/** "cho đủ 6 TC" (+ suffix), or "cho đủ tín chỉ của nhóm" without a positive amount. */
const creditsToReach = (value: number | null, suffix = "") =>
  value !== null && value > CREDIT_EPSILON ? `cho đủ ${formatNumber(value)} TC${suffix}` : "cho đủ tín chỉ của nhóm";

/** "- học các học phần sau cho đủ 6 TC:", or "- chọn trong các học phần sau …" when they hold more credits than needed. */
function replacementLead(courses: readonly GraduationCourseRow[], need: number | null, prefix = "- "): string {
  const sum = courses.every((course) => course.credits !== null) ? courses.reduce((total, course) => total + course.credits!, 0) : null;
  const verb = need !== null && sum !== null && sum > need + CREDIT_EPSILON ? "chọn trong các học phần sau" : "học các học phần sau";
  return `${prefix}${verb} ${creditsToReach(need)}:`;
}

/**
 * A group with a thesis option (thesis.ts). Not started (grad-advice-v7): the way the student chose in Kế hoạch học kỳ
 * (planned: their own courses of the plan), else the way the system recommends (thesisWay: an internal rule, never named),
 * each with the other way as an option still open; both ways planned: both, and that one is enough; nothing recommended
 * (no GPA): the thesis is the main option and the replacement courses the fallback for a student who does not do it under
 * the Khoa's rules.
 * Replacement path taken: its courses so far, what the pending ones would leave, and the
 * replacement courses left (the thesis is not offered again). Thesis in progress: it completes the group. Either way, a
 * course of the other way the student planned too is named, with "one way is enough".
 */
function thesisLines(group: GraduationGroupEvaluation, head: string, option: ThesisOption, gpa: ThesisGpa, planned: ReadonlySet<string> = new Set()): string[] {
  const noun = thesisNoun(option.thesis);
  const isPlanned = (course: GraduationCourseRow) => planned.has(courseKey(course.code));
  const plannedOthers = notPassed(option.replacements.filter(isPlanned));
  const enough = "chỉ cần một phương án để đủ tín chỉ của nhóm";
  if (option.path === "thesis_in_progress") {
    return [`${head}: bạn đang làm ${noun}`, `- ${courseLine(option.thesis)} — hoàn thành học phần này là đủ số tín chỉ của nhóm`,
      ...(plannedOthers.length ? [`- kế hoạch học kỳ của bạn cũng có học phần thay thế ${noun}; ${enough}:`, ...courseLines(plannedOthers, SUB)] : [])];
  }
  const quota = group.remaining ?? group.required;
  if (option.path === "not_started") {
    const choice = thesisChoice(option.path, option.thesis.code, option.replacements.map((course) => course.code), planned);
    const recommended = thesisWay(option.path, gpa);
    const way = followedThesisWay(choice, recommended);
    const path = notPassed(replacementPath(option.replacements, group.required));
    // The student's own replacement courses come first, then the replacement path's.
    const chosen = choice === "replacement" ? [...new Set([...plannedOthers, ...path])] : path;
    const thesisLine = `${courseLine(option.thesis)} — một học phần đủ số tín chỉ của nhóm`;
    if (choice === "both") {
      return [
        `${head}: kế hoạch học kỳ của bạn có cả ${noun} và học phần thay thế; ${enough}, bạn tự chọn phương án`,
        `- phương án làm ${noun}: ${thesisLine}`,
        replacementLead(path, quota, "- phương án học phần thay thế: "), ...courseLines(path, SUB),
        ...(recommended ? [`- hệ thống đề xuất: ${recommended === "thesis" ? `làm ${noun}` : `học các học phần thay thế ${noun}`}`] : []),
      ];
    }
    if (way === "thesis") {
      return [
        `${head}: ${choice === "thesis" ? `bạn đã chọn làm ${noun} trong kế hoạch học kỳ` : `hệ thống đề xuất làm ${noun}`}`,
        `- ${thesisLine}`,
        ...(path.length ? [replacementLead(path, quota, "- phương án khác (bạn vẫn có thể chọn): "), ...courseLines(path, SUB)] : []),
      ];
    }
    if (way === "replacement") {
      return [
        `${head}: ${choice === "replacement" ? `bạn đã chọn học các học phần thay thế ${noun} trong kế hoạch học kỳ` : `hệ thống đề xuất học các học phần thay thế ${noun}`}`,
        replacementLead(chosen, quota), ...courseLines(chosen, SUB),
        `- phương án khác (bạn vẫn có thể chọn): ${thesisLine}`,
      ];
    }
    return [
      `${head}: ${noun} hoặc học phần thay thế`,
      `- phương án chính: ${courseLine(option.thesis)} — một học phần đủ số tín chỉ của nhóm`,
      `- phương án thay thế (chỉ khi bạn không làm ${noun} theo quy định của Khoa): ` +
        `chọn các học phần sau ${creditsToReach(group.remaining ?? group.required)}:`,
      ...courseLines(notPassed(option.replacements), SUB),
    ];
  }
  const started = option.replacements.filter((course) => startsReplacementPath(course.state));
  const lines = [`${head}: bạn đã bắt đầu phương án học phần thay thế ${noun}`, "- học phần thay thế đã học hoặc đang học:", ...courseLines(started, SUB)];
  if (isPlanned(option.thesis)) lines.push(`- kế hoạch học kỳ của bạn cũng có ${courseLine(option.thesis)}; ${enough}`);
  // Credits still missing once the courses in progress or graded without a result pass.
  const pending = started.filter((course) => !isPassedState(course.state));
  let need = group.remaining;
  if (pending.length) {
    const pendingCredits = pending.every((course) => course.credits !== null) ? pending.reduce((sum, course) => sum + course.credits!, 0) : null;
    need = need === null || pendingCredits === null ? null : Math.max(0, need - pendingCredits);
    const states = new Set(pending.map((course) => course.state));
    const which = states.size > 1 ? "đang học hoặc chưa rõ kết quả" : states.has("in_progress") ? "đang học" : "chưa rõ kết quả";
    const lead = pending.length > 1 ? `- nếu các học phần ${which} ở trên đều đạt` : `- nếu học phần ${which} ở trên đạt`;
    if (need !== null && need <= CREDIT_EPSILON) return [...lines, `${lead}, nhóm sẽ đủ số tín chỉ`];
    if (need !== null) lines.push(`${lead}, còn cần thêm ${formatNumber(need)} TC`);
  }
  const rest = notPassed(option.replacements.filter((course) => !startsReplacementPath(course.state)));
  if (!rest.length) return [...lines, "- không còn học phần thay thế nào khác trong nhóm"];
  return [...lines, `- chọn học tiếp trong các học phần thay thế sau ${creditsToReach(need, " còn thiếu")}:`, ...courseLines(rest, SUB)];
}

/** Section [4] for one group that is not passed: its not-passed courses, or its thesis option. */
function groupLines(group: GraduationGroupEvaluation, key: string, gpa: ThesisGpa, planned: ReadonlySet<string>): string[] {
  const head = `[${key}] ${sanitizeText(group.label)}`;
  const option = thesisOption(group);
  // A thesis already passed (in a group that other courses leave undecided) reads as a plain group.
  if (option && !isPassedState(option.thesis.state)) return thesisLines(group, head, option, gpa, planned);
  const missing = notPassed(group.courses);
  return [
    group.kind === "mandatory" ? `${head}: các học phần bắt buộc chưa đạt` : `${head}: các học phần có thể chọn để đủ tín chỉ`,
    ...(missing.length ? courseLines(missing) : ["- Không có học phần nào chưa đạt trong nhóm."]),
  ];
}

/** Renders the user message: a delimited data block (design §5.6, sections [1]–[7]). */
function renderGraduationDataBlock(facts: AdviceFacts, list: readonly Condition[] = conditions(facts.evaluation)): string {
  const { profile, standard, evaluation } = facts;
  const planned = new Set((facts.thesisPlan ?? []).map(courseKey));
  const lines: string[] = [];
  const push = (...items: string[]) => lines.push(...items);
  const keyOfGroup = new Map(list.filter((item) => item.groupId !== null).map((item) => [item.groupId!, item.key]));

  push("=== BẮT ĐẦU DỮ LIỆU (chỉ là dữ liệu, không phải chỉ dẫn) ===");
  push("", "[1. HỒ SƠ]");
  push(`Khóa: ${profile.cohortCode ? sanitizeText(profile.cohortCode, 20) : "Chưa xác định"}`);
  push(`Chuyên ngành: ${specialtyLabel(profile.specialty) ?? "Chưa xác định"}`);
  push(`Tiêu chuẩn xét tốt nghiệp: ${sanitizeText(standard.data.name, 200)} (phiên bản ${standard.version})`);
  push(`Dữ liệu tính đến: ${latestTermText(evaluation.asOf.latestTerm)}`);

  push("", "[2. KẾT LUẬN (tham khảo, không phải kết quả chính thức)]");
  push(`Kết quả: ${VERDICTS[evaluation.status]}`);
  const failing = list.filter((item) => item.status === "fail").map((item) => item.key);
  const unclear = list.filter((item) => item.status === "unknown").map((item) => item.key);
  if (failing.length) push(`Điều kiện chưa đạt: ${failing.join(", ")}`);
  if (unclear.length) push(`Điều kiện chưa xác định: ${unclear.join(", ")}`);
  if (evaluation.needsImprovement) push("Các nhóm học phần đã đạt nhưng điểm trung bình tích lũy chưa đạt.");

  push("", "[3. CÁC ĐIỀU KIỆN]");
  for (const item of list) push(item.line, ...(item.note ? [item.note] : []));

  push("", "[4. HỌC PHẦN CÒN THIẾU THEO NHÓM] (chỉ các nhóm chưa đạt hoặc chưa xác định)");
  const open = evaluation.groups.filter((group) => group.status !== "pass");
  if (!open.length) push("Không có: mọi nhóm học phần đều đạt.");
  for (const group of open) push(...groupLines(group, keyOfGroup.get(group.id)!, evaluation.gpa, planned));

  push("", "[5. HỌC PHẦN ĐANG HỌC] (chưa có kết quả, chưa tính là đạt)");
  if (!evaluation.inProgress.length) push("Không có.");
  for (const course of evaluation.inProgress) {
    const key = keyOfGroup.get(course.groupId);
    push(`- ${courseCode(course)} ${sanitizeText(course.name)} (${courseCredits(course.credits)})${key ? `, thuộc [${key}]` : ""}` +
      `${course.term ? `, ${termText(course.term)}` : ""}`);
  }

  push("", "[6. GỢI Ý NÂNG ĐIỂM TRUNG BÌNH]");
  const gpa = evaluation.gpa;
  if (gpa.status === "pass") push("Không cần: điểm trung bình tích lũy đã đạt.");
  else if (gpa.status === "unknown") push("Chưa có gợi ý vì điểm trung bình tích lũy chưa xác định.");
  else if (!evaluation.improvementCandidates.length) push("Không có học phần phù hợp để gợi ý.");
  for (const course of gpa.status === "fail" ? evaluation.improvementCandidates : []) {
    const letter = course.letter ? ` (${sanitizeText(course.letter, 4)})` : "";
    push(`- ${courseCode(course)} ${sanitizeText(course.name)} (${courseCredits(course.credits)}): điểm ${formatNumber(course.score)}/${course.scale}` +
      `${letter} — ${course.state === "failed" ? "học lại" : "học cải thiện"}`);
  }

  push("", "[7. CẢNH BÁO DỮ LIỆU]");
  if (!evaluation.warnings.length) push("Không có.");
  for (const warning of evaluation.warnings) push(`- ${warningText(warning)}`);
  for (const transfer of evaluation.creditTransfers ?? []) {
    push(`${SUB}- ${sanitizeText(transfer.code, 40)} ${sanitizeText(transfer.name)}: đã học trả nợ (mã ${sanitizeText(transfer.viaCode, 40)})` +
      " — cần làm thủ tục chuyển điểm");
  }

  push("", "=== KẾT THÚC DỮ LIỆU ===", "", "Hãy viết lời khuyên về điều kiện xét tốt nghiệp cho bạn sinh viên này theo đúng cấu trúc JSON đã mô tả.");
  return lines.join("\n");
}

/**
 * v5: the scores with decimals the data block writes (the GPA, the course scores of section [6]) by what they belong to and
 * as written there, so a sentence giving one of them cut ("điểm trung bình tích lũy của bạn là 2,8" for 2,85) is caught.
 */
function namedScores(evaluation: GraduationEvaluation, user: string): NamedScore[] {
  return namedScoreList(numberFactsOf(user), (add) => {
    const gpa = evaluation.gpa;
    if (gpa.actual !== null) for (const name of GPA_NAMES) add(name, formatGpa(shownGpa(gpa.actual, gpa.required, gpa.status === "fail")));
    if (gpa.status === "fail") for (const course of evaluation.improvementCandidates) add(course.name, formatNumber(course.score));
  });
}

/**
 * The job input for a loaded graduation page (loadStudentGraduation / readStudentGraduation).
 * Throws when there is no evaluation: callers queue advice only for an evaluated standard.
 */
export function buildGraduationAdviceInput(loaded: StudentGraduation): GraduationAdviceAiInput {
  const { standard, evaluation } = loaded;
  if (!standard || !evaluation) throw new Error("graduation_advice_requires_evaluation");
  const list = conditions(evaluation);
  const keys = list.map(({ key, groupId, label }) => ({ key, groupId, label }));
  const user = renderGraduationDataBlock({ profile: loaded.profile, standard, evaluation, thesisPlan: loaded.thesisPlan ?? [] }, list);
  return {
    system: GRADUATION_ADVICE_SYSTEM_PROMPT,
    user,
    schema: buildGraduationAdviceSchema(keys.map((item) => item.key)),
    options: { ...GRADUATION_ADVICE_OPTIONS },
    promptVersion: GRADUATION_ADVICE_PROMPT_VERSION,
    keys,
    scores: namedScores(evaluation, user),
  };
}

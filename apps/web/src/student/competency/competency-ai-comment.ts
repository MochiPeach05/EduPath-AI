// The AI comment of an assessment: its states, the S/G keys read as names, the previous comment.
import type { AiCommentContext, AiOutput, AiPriority, AiStatus, AssessmentResult, PreviousAiComment, StoredAssessment } from "../../shared/competency-assessment-types";
import { formatVnDateTime } from "../../shared/display-format";
import { escapeRegExp } from "../../shared/text";
import { isRecord, plainText } from "../../shared/values";
import { LEVEL_THRESHOLDS } from "./competency-levels";

/* --------------------------------------------------------------------- AI */

/**
 * Only these statuses change on their own, so only they are polled: a deferred comment (asked for while the AI queue was
 * full) is queued by the server by itself once there is room (2026-11-10).
 */
export const shouldPoll = (status: AiStatus | null | undefined) => status === "queued" || status === "processing" || status === "deferred";

/** POST /:id/ai is offered for these states (disabled only once AI is switched on). */
export function canRegenerate(status: AiStatus, aiEnabled: boolean): boolean {
  return status === "failed" || status === "cancelled" || status === "deferred" || (status === "disabled" && aiEnabled);
}

export function aiStateCopy(status: AiStatus, workerOnline: boolean, aiEnabled: boolean): { title: string; text: string } {
  switch (status) {
    case "disabled": return aiEnabled
      ? { title: "Chưa có nhận xét cho lần đánh giá này", text: "Nhận xét AI vừa được bật. Bạn có thể tạo nhận xét cho kết quả hiện tại." }
      : { title: "Nhận xét AI chưa được bật", text: "Kết quả bên dưới do hệ thống tính và đã đầy đủ. Khi nhận xét AI được bật, bạn có thể nhận thêm lời nhận xét." };
    case "deferred": return { title: "Hàng đợi AI đang đầy", text: "Kết quả tính toán đã sẵn sàng. Hệ thống sẽ tự xếp hàng tạo nhận xét khi hàng đợi có chỗ, bạn không cần làm gì thêm." };
    case "queued": return workerOnline
      ? { title: "Đang xếp hàng tạo nhận xét", text: "Nhận xét thường có sau khoảng 30 giây đến 1 phút, lúc nhiều người dùng có thể lâu hơn. Bạn có thể xem kết quả bên dưới trong lúc chờ." }
      : { title: "Đang chờ máy AI kết nối", text: "Yêu cầu đã được giữ trong hàng đợi và sẽ được xử lý khi máy AI kết nối lại." };
    case "processing": return { title: "EduPath AI đang viết nhận xét", text: "AI viết nhận xét từ kết quả đã tính, thường mất khoảng 30 giây đến 1 phút. Bạn có thể rời trang và quay lại sau." };
    case "failed": return { title: "Chưa tạo được nhận xét", text: "Kết quả tính toán không bị ảnh hưởng." };
    case "cancelled": return { title: "Đã hủy tạo nhận xét", text: "Bạn có thể tạo lại nhận xét bất cứ lúc nào." };
    default: return { title: "Nhận xét từ EduPath AI", text: "" };
  }
}

/**
 * "Điểm mạnh": the result's strengths with at least medium confidence (user, 2026-10-21). One course
 * with a small weight can score high (MLOps 94 from a single 15% link); results stored before the
 * engine applied the same rule are filtered here, so they show it without a new assessment.
 */
export function confidentStrengths(result: Pick<AssessmentResult, "highlights" | "skills">): string[] {
  const confident = new Set(result.skills.filter((skill) => skill.confidence === "medium" || skill.confidence === "high").map((skill) => skill.key));
  return result.highlights.strengths.filter((key) => confident.has(key));
}
/**
 * "Cần củng cố": the result's improvements still below Khá on the current scale. A result stored
 * before comp-calc-v10 listed skills below 70; one at 64 is Khá now (62,5) and is no longer shown.
 */
export function currentImprovements(result: Pick<AssessmentResult, "highlights" | "skills">): string[] {
  const below = new Set(result.skills.filter((skill) => skill.score !== null && skill.score < LEVEL_THRESHOLDS.good).map((skill) => skill.key));
  return result.highlights.improvements.filter((key) => below.has(key));
}

/**
 * Comments written with Gemma's thinking mode: prompt comp-v7 and later on the PC's Ollama. Not on Workers AI (model
 * "@cf/…"): thinking is off there unless AI_THINKING=on (cloudflare.ts, 2026-11-08), so the footer no longer says "có
 * suy luận" for a comment that did not reason (user 2026-11-10: "kiểm tra luôn các nhận xét AI khác").
 */
export function aiReasoned(promptVersion: string | null | undefined, model?: string | null): boolean {
  if (/^@cf\//.test(model ?? "")) return false;
  const match = /^comp-v(\d+)$/.exec(promptVersion ?? "");
  return Boolean(match && Number(match[1]) >= 7);
}

/** "gemma4:e4b" → "Gemma 4 E4B", "@cf/google/gemma-4-26b-a4b-it" → "Gemma 4 26B" (ai-model.ts). */
export { modelLabel, modelPlace } from "../../shared/ai-model";

export type MappedAiOutput = {
  summary: string;
  groupInsights: { key: string; name: string; comment: string }[];
  strengths: { key: string; name: string; comment: string }[];
  improvements: { key: string; name: string; priority: AiPriority; comment: string; courses: { code: string; name: string; reason: string }[] }[];
  careerFit: string;
  gaps: { key: string; name: string; priority: AiPriority; explanation: string; courses: { code: string; name: string; reason: string }[]; selfStudy: string[] }[];
  progress: string;
  nextSteps: string[];
};

const KEY_PATTERN = /(?<![\p{L}\p{N}])[SG]\d{1,3}(?![\p{L}\p{N}])/gu;
const KEY_SEP = "(?:\\s*[-–—:,/]\\s*|\\s+)";
const KEY_OPEN = "[(\\[]";
const KEY_CLOSE = "[)\\]]";
/**
 * Removes internal keys (S01…, G1…) from AI prose. Same rules as the server cleanup
 * (apps/api/src/competency-assessment/ai/key-cleanup.ts), kept here as a safety net for
 * outputs stored before comp-v3: a key next to its own name is dropped with its separator
 * ("API (S12)" → "API", "(API - S12)" → "(API)", "S12 - API" → "API"), a bracketed key
 * elsewhere is dropped and a bare key elsewhere becomes the name.
 */
export function cleanKeyText(text: string, names: ReadonlyMap<string, string>): string {
  let out = text;
  const keys = [...new Set(out.match(KEY_PATTERN) ?? [])].filter((key) => names.has(key));
  if (!keys.length) return text;
  for (const key of keys) {
    const name = names.get(key)!.trim();
    const k = `(?<![\\p{L}\\p{N}])${key}(?![\\p{L}\\p{N}])`;
    if (name) {
      const n = `((?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}]))`;
      const rules = [
        `${n}\\s*${KEY_OPEN}\\s*${k}\\s*${KEY_CLOSE}`,
        `${n}${KEY_SEP}${k}`,
        `${KEY_OPEN}\\s*${k}\\s*${KEY_CLOSE}\\s*${n}`,
        `${k}\\s*${KEY_OPEN}\\s*${n}\\s*${KEY_CLOSE}`,
        `${k}${KEY_SEP}${n}`,
      ];
      for (const rule of rules) out = out.replace(new RegExp(rule, "giu"), "$1");
    }
    out = out.replace(new RegExp(`\\s*${KEY_OPEN}\\s*${k}\\s*${KEY_CLOSE}`, "gu"), "");
    if (name) out = out.replace(new RegExp(k, "gu"), name);
  }
  return out.replace(/ {2,}/g, " ").replace(/\s+([.,;:!?)])/g, "$1").trim();
}
const list = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const priority = (value: unknown): AiPriority => value === "high" || value === "low" ? value : "medium";

/**
 * Maps the model's keys to real names and drops whatever cannot be mapped:
 * unknown skill or group keys, and courses that are not candidates of the
 * engine (the server validates too; this keeps the page safe on its own).
 * `result` is the context of the assessment the comment was written for (keys are per assessment).
 */
export function mapAiOutput(output: AiOutput | null | undefined, result: AiCommentContext): MappedAiOutput | null {
  if (!output || typeof output !== "object") return null;
  const skills = new Map(result.skillDirectory.map((skill) => [skill.key, skill.name]));
  const groups = new Map(result.groups.map((group) => [group.key, group.name]));
  // The model sometimes writes internal keys in prose ("Kiểm thử (S03)", "(API - S12)", "kỹ năng S03").
  const names = new Map<string, string>([...skills, ...groups]);
  const text = (value: unknown) => cleanKeyText(plainText(value), names);
  // A skill below a career threshold (or not studied) is never shown as a strength.
  const careerGap = new Set((result.career?.requirements ?? []).filter((req) => req.skillKey && (req.status === "below" || req.status === "not_studied")).map((req) => req.skillKey!));
  const weak = new Set([...list<{ skillKey?: unknown }>(output.improvements), ...list<{ skillKey?: unknown }>(output.gaps)].map((item) => item?.skillKey));
  const courses = new Map(result.courses.map((course) => [course.code, course.name]));
  for (const course of result.courseSuggestions) courses.set(course.code, course.name);
  const courseList = (value: unknown) => list<{ courseCode: string; reason: string }>(value).filter((course) => courses.has(course?.courseCode))
    .map((course) => ({ code: course.courseCode, name: courses.get(course.courseCode)!, reason: text(course.reason) }));
  const mapped: MappedAiOutput = {
    summary: text(output.summary),
    groupInsights: list<AiOutput["groupInsights"][number]>(output.groupInsights)
      .filter((item) => groups.has(item?.groupKey) && text(item.comment))
      .map((item) => ({ key: item.groupKey, name: groups.get(item.groupKey)!, comment: text(item.comment) })),
    strengths: list<AiOutput["strengths"][number]>(output.strengths)
      .filter((item) => skills.has(item?.skillKey) && text(item.comment) && !weak.has(item.skillKey) && !careerGap.has(item.skillKey))
      .map((item) => ({ key: item.skillKey, name: skills.get(item.skillKey)!, comment: text(item.comment) })),
    improvements: list<AiOutput["improvements"][number]>(output.improvements)
      .filter((item) => skills.has(item?.skillKey) && text(item.comment))
      .map((item) => ({ key: item.skillKey, name: skills.get(item.skillKey)!, priority: priority(item.priority), comment: text(item.comment), courses: courseList(item.courses) })),
    careerFit: text(output.careerFit?.comment),
    gaps: list<AiOutput["gaps"][number]>(output.gaps)
      .filter((item) => skills.has(item?.skillKey))
      .map((item) => ({
        key: item.skillKey, name: skills.get(item.skillKey)!, priority: priority(item.priority), explanation: text(item.explanation),
        courses: courseList(item.courses),
        selfStudy: list<unknown>(item.selfStudy).map(text).filter(Boolean),
      }))
      .filter((item) => item.explanation || item.courses.length || item.selfStudy.length),
    progress: text(output.progress),
    nextSteps: list<unknown>(output.nextSteps).map(text).filter(Boolean),
  };
  return mapped;
}

/** The AI's advice on the target career's own skills that are not among its gaps ("Nâng kỹ năng của vị trí nghề nghiệp"). */
export function careerRaise(output: MappedAiOutput, careerKeys: ReadonlySet<string>): MappedAiOutput["improvements"] {
  const gapKeys = new Set(output.gaps.map((gap) => gap.key));
  return output.improvements.filter((item) => careerKeys.has(item.key) && !gapKeys.has(item.key));
}
/** The comment has something for #skill-gap: fit with the career, its gaps or the career's skills to raise. */
export const hasGapContent = (output: MappedAiOutput, careerKeys: ReadonlySet<string>): boolean =>
  Boolean(output.careerFit || output.gaps.length || careerRaise(output, careerKeys).length);
/** The comment has something for #competency. */
export const hasCompetencyContent = (output: MappedAiOutput): boolean =>
  Boolean(output.summary || output.groupInsights.length || output.strengths.length || output.improvements.length || output.progress || output.nextSteps.length);

/** Over an older comment shown while the newest one is not ready (the wording of Xét tốt nghiệp's previous advice). */
export const PREVIOUS_COMMENT_NOTE = "Nhận xét trước, viết cho kết quả đánh giá cũ — có thể không còn đúng. Nhận xét mới sẽ thay thế khi sẵn sàng.";
/** The note once the newest comment failed or was stopped: no new one is coming by itself (2026-11-10). */
export const previousCommentNote = (status: AiStatus) =>
  status === "failed" || status === "cancelled" ? "Nhận xét trước, viết cho kết quả đánh giá cũ — có thể không còn đúng." : PREVIOUS_COMMENT_NOTE;
/**
 * The line over the older comment when the newest one failed (QA 2026-11-10: the page kept the old comment dimmed without
 * saying the new one failed and what to do): when, why (aiErrorMessage) and the button.
 */
export const failedCommentText = (assessment: Pick<StoredAssessment, "createdAt" | "ai">) =>
  `Lần tạo nhận xét mới cho kết quả đánh giá lúc ${formatVnDateTime(assessment.createdAt)} không thành công. ${aiErrorMessage(assessment.ai.errorCode)} Nhận xét bên dưới là bản trước. Bấm “Tạo lại nhận xét” để thử lần nữa.`;

const textOrNull = (value: unknown) => (typeof value === "string" && value ? value : null);

/** GET /latest previous, or null when it is missing (an older API) or unreadable; missing lists are empty. */
export function normalizePreviousComment(value: unknown): PreviousAiComment | null {
  if (!isRecord(value) || typeof value.assessmentId !== "string" || !isRecord(value.output) || !isRecord(value.context)) return null;
  const { context } = value;
  return {
    assessmentId: value.assessmentId,
    assessmentCreatedAt: textOrNull(value.assessmentCreatedAt),
    model: textOrNull(value.model),
    completedAt: textOrNull(value.completedAt),
    promptVersion: textOrNull(value.promptVersion),
    output: value.output as AiOutput,
    context: {
      skillDirectory: list(context.skillDirectory),
      groups: list(context.groups),
      career: isRecord(context.career) ? { requirements: list(context.career.requirements) } : null,
      courses: list(context.courses),
      courseSuggestions: list(context.courseSuggestions),
    },
  };
}

/** The assessment's own comment, once completed, in the shape of a previous one (what the page remembers). */
export function ownComment(assessment: StoredAssessment): PreviousAiComment | null {
  const { ai } = assessment;
  if (ai.status !== "completed" || !ai.output) return null;
  return { assessmentId: assessment.id, assessmentCreatedAt: assessment.createdAt, model: ai.model, completedAt: ai.completedAt,
    promptVersion: assessment.result.meta.promptVersion, output: ai.output, context: assessment.result };
}

/**
 * The older comment shown dimmed under the AI state box, like Xét tốt nghiệp's previous advice: while the newest comment
 * is not ready (queued, being written, failed, cancelled, deferred, or AI only just switched on), the one the API sends
 * (the newest completed comment of an older assessment), else the newest one this page session has shown for another
 * assessment ("Đánh giá lại" answers with the new assessment alone). None under "Nhận xét AI chưa được bật": no new
 * comment would replace it.
 */
export function previousComment(input: {
  assessment: StoredAssessment | null;
  aiEnabled: boolean;
  served: PreviousAiComment | null | undefined;
  remembered: PreviousAiComment | null;
}): PreviousAiComment | null {
  const { assessment, remembered } = input;
  if (!assessment || ownComment(assessment) || (assessment.ai.status === "disabled" && !input.aiEnabled)) return null;
  return input.served ?? (remembered && remembered.assessmentId !== assessment.id ? remembered : null);
}

/** AI priority tags; worded apart from the career property "Ưu tiên" (preferred). The stored enum stays high/medium/low. */
export const PRIORITY_LABELS: Record<AiPriority, string> = { high: "Cần làm sớm", medium: "Nên làm", low: "Có thể để sau" };

/** Why the AI comment failed, in the student's words. */
const AI_ERROR_MESSAGES: Record<string, string> = {
  ai_timeout: "Máy AI xử lý quá thời gian cho phép.",
  ai_output_truncated: "Nhận xét bị cắt giữa chừng nên chưa dùng được.",
  invalid_ai_output: "Nhận xét chưa khớp với số liệu đã tính nên hệ thống không hiển thị.",
  ollama_unavailable: "Máy AI tạm thời không phản hồi.",
  worker_timeout: "Máy AI chưa xử lý xong trong thời gian cho phép.",
  ai_failed: "Máy AI gặp lỗi khi tạo nhận xét.",
};
export function aiErrorMessage(code: string | null | undefined): string {
  return AI_ERROR_MESSAGES[code ?? ""] ?? "Chưa tạo được nhận xét.";
}

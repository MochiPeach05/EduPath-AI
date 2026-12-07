// Prompt for the local AI commentary (spec §10). Pure: no DB, no network.
// The data block is rendered from a stored AssessmentResult; every name is sanitized
// because Ollama/llama.cpp parses special-token strings inside message content.
import type { AssessmentResult } from "../types.js";
import { termsNamedIn } from "../../term-name.js";
import { AI_OUTPUT_LIMITS as L, buildOutputSchema, type JsonSchema } from "./schema.js";
import { numberFactsOf, type CommentChecks } from "./validate.js";
import { uniq } from "../../text.js";
import { buildPromptContext, careerGapCourses, improvementCourses, type PromptContext } from "./prompt-context.js";
import { renderDataBlock, termPlanOf, type TermPlan } from "./prompt-data.js";
import { formatNumber, formatScore, namedScoreList, sanitizeText, TERM_CODE } from "./prompt-text.js";

/**
 * comp-v2: separate strength/improvement enums, planned courses no longer listed as evidence,
 * no numeric fit index, no keys or course codes in prose, field rules against repetition.
 * comp-v3: numbers exactly as the page shows them (100-point scores floored, deficits rounded up),
 * terms in words ("học kỳ 3 năm học 2025–2026"), priority meanings, keys cleaned before storing.
 * comp-v4: improvements pick courses of the skill plan or career gap, course lines in plain words, no graduation section.
 * comp-v5: with a career, improvements are only its skills (below its threshold, or met to deepen) and other skills are context.
 * comp-v6: the skill groups are called "nhóm năng lực", like the pages (terminology of 2026-10-17).
 * comp-v7: Gemma's thinking mode is on: the model reasons over the data before it writes (user, 2026-10-18).
 * comp-v8: only skills with at least medium confidence may be named strengths (user, 2026-10-21), like the page.
 * comp-v9: levels are named like the transcript (Xuất sắc, Giỏi, Khá, Trung bình, Yếu; comp-calc-v10), and a
 * career's met skills are deepened up to Giỏi, the level "Bắt buộc" needs (Thành thạo before).
 * comp-v10: a career skill only another specialty's courses teach reads "Cần tự học", like the page (user, 2026-10-23).
 * comp-v11: "Chưa đủ dữ liệu" and "Cần tự học" skills count 0 toward the fit (comp-calc-v14), still not a weakness;
 * "Cần tự học" also covers a skill only electives the student did not choose teach.
 * comp-v12: "Sắp học" skills count 0 toward the fit too (comp-calc-v15).
 * comp-v13 (user review 2026-10-30): terms written like the pages ("HK2 2026–2027") and only the term being studied and
 * later ones (a course whose planned term has passed is registered from the next term, or in the student's own Kế hoạch
 * học kỳ); strengths are only the page's "Điểm mạnh" skills and never one to improve; each skill item must talk about
 * its own skill. The server checks all three (validate.ts CommentChecks) and asks once more, then drops what is wrong.
 * comp-v14 (review 2026-11-04: comments wrote "69" for 69,9 and "64" for 64,8): every number as the pages show it since
 * 2026-10-30, with its scale: 0–100 scores floored to the tenth ("69,9/100"), course scores "8,5/10", shortfalls "thiếu 19,5
 * điểm"; rule 1 asks to copy decimals, and a number that lost them is asked again, then dropped (validate.ts truncated_number).
 * comp-v15 (user 2026-11-10: "Nhận xét không bao giờ nhận xét bạn đã đủ tất cả mà không cần học gì mà vẫn phải khuyến khích
 * sinh viên học thêm kiến thức từ bên ngoài, tự học"): a student who met every career skill at Giỏi or Xuất sắc got only
 * "Bạn cực kỳ phù hợp…", because sections [5], [6] and [7] all said "không có". Section [5] now says no career skill is
 * missing, section [6] lists the met career skills that are no improvement with how to go on (one level up, or advanced
 * knowledge beyond the program for Xuất sắc), and rule 13 never lets a comment say nothing is left to learn: careerFit ends
 * with that way on, summary says it briefly, nextSteps hold at least one self-study step beyond the program. Section [4]
 * counts the Bắt buộc and Ưu tiên skills (the comments called four Ưu tiên skills "Bắt buộc").
 * comp-v16 (2026-11-14, user: "Triển khai theo kế hoạch này đi" on the plan "Một bước để bắt đầu"): the assessment no
 * longer needs a target career, so a comment is often written without one. careerFit then says no target is chosen and
 * where to choose one when the student wants, never picking or guessing a career; the data block was already written
 * for that case (section [4] "Bạn chưa chọn nghề mục tiêu", sections [5] and [6] without the career).
 */
export const PROMPT_VERSION = "comp-v16";

/** Gemma reasons before it writes the comment; the worker sends it to Ollama as think:true. */
const AI_THINK = true;
/**
 * Ollama options sent with every job (worker adds stream/truncate/keep_alive/model). num_predict covers
 * the thinking and the answer; num_ctx stays 16384 like every other kind so the model is never reloaded.
 */
export const AI_OPTIONS = { num_ctx: 16384, num_predict: 8192, temperature: 0.4, top_p: 0.95, top_k: 64 } as const;
type AiOptions = typeof AI_OPTIONS;

type AiInput = {
  system: string;
  user: string;
  schema: JsonSchema;
  options: AiOptions;
  promptVersion: string;
  /** Sent to the worker: run with Gemma's thinking mode. */
  think: boolean;
  /** Kept on the server (never sent to the worker): what the comment is checked against beyond the schema (comp-v13). */
  checks: CommentChecks;
};

const SYSTEM_PROMPT_BASE = `Bạn là cố vấn học tập của EduPath AI, đồng hành cùng sinh viên ngành Công nghệ Thông tin, Trường Đại học Văn Lang.
Hệ thống đã tính sẵn mọi con số từ bảng điểm, trọng số học phần, chương trình đào tạo, kế hoạch đào tạo, tiêu chuẩn xét tốt nghiệp và yêu cầu của nghề mục tiêu. Việc của bạn là đọc kết quả đó, chọn và xếp ưu tiên trong các danh sách được cung cấp, rồi viết nhận xét, giải thích, lời khuyên dành riêng cho sinh viên này.

Nguyên tắc dữ liệu (bắt buộc):
1. Không tự tính, ước lượng hay làm tròn lại bất kỳ con số nào. Nếu nhắc đến số liệu, chép đúng từng chữ số như trong dữ liệu, giữ nguyên phần thập phân sau dấu phẩy, không làm tròn và không bỏ số lẻ: dữ liệu ghi "điểm 69,9/100" thì viết 69,9 (hoặc 69,9/100), không viết 69 hay 70; dữ liệu ghi "điểm 83/100" thì viết 83, không thêm chữ số thập phân. Điểm kỹ năng, nhóm năng lực, điểm tổng và ngưỡng của nghề tính trên thang 100 ("/100"); điểm học phần tính trên thang 10 ("/10").
2. Chỉ nói về kỹ năng, nhóm năng lực, học phần, nghề nghiệp có trong dữ liệu. Khóa kỹ năng (S01…), khóa nhóm (G1…) và mã học phần chỉ dùng trong các trường skillKey, groupKey, courseCode; trong văn bản luôn gọi bằng tên. Chỉ chọn học phần trong danh sách gợi ý của đúng kỹ năng đó. Không bịa tên khóa học, chứng chỉ, đường link hay giảng viên.
3. Kỹ năng "Chưa đủ dữ liệu" nghĩa là chương trình đào tạo chưa có học phần đo kỹ năng này; khi tính mức phù hợp với nghề, kỹ năng này, kỹ năng "Cần tự học" và kỹ năng "Sắp học" được tính 0 điểm vì chưa có điểm chứng minh. Không kết luận sinh viên yếu; hãy gợi ý cách tự học và tự kiểm chứng bằng sản phẩm cụ thể. Kỹ năng "Cần tự học" nghĩa là kỹ năng chỉ được dạy trong học phần của chuyên ngành khác hoặc trong học phần tự chọn sinh viên không chọn (nhóm tự chọn đã đủ tín chỉ), không nằm trong chương trình của sinh viên; cũng không kết luận sinh viên yếu mà gợi ý tự học như trên.
4. "Chưa có minh chứng" nghĩa là sinh viên chưa học học phần liên quan; "Sắp học" nghĩa là học phần nằm ở học kỳ sau theo kế hoạch; mức phù hợp sẽ tăng khi sinh viên học các học phần đó. Cả hai đều không phải học kém.
5. Mỗi kỹ năng có "phạm vi" mô tả những gì học phần thực sự dạy. Không khẳng định sinh viên thành thạo công cụ mà phạm vi ghi là chưa xác nhận.
6. Không phán xét con người, không so sánh với sinh viên khác, không hứa hẹn về kết quả tốt nghiệp hay việc làm. Kết quả xét tốt nghiệp chính thức do nhà trường công bố.
7. Nếu có cảnh báo dữ liệu, nói ngắn gọn cảnh báo đó ảnh hưởng thế nào tới độ chính xác.
8. Viết học kỳ đúng như trong dữ liệu, dạng "HK2 2026–2027"; không viết mã học kỳ dạng HK262. Chỉ nhắc học kỳ đang học và các học kỳ sau đó có trong dữ liệu; không bao giờ khuyên học hay đăng ký ở một học kỳ đã qua. Học phần "đã trễ kế hoạch" thì khuyên đăng ký sớm nhất từ học kỳ ghi trong dữ liệu; học phần có "Kế hoạch học kỳ của bạn" thì dùng đúng học kỳ đó.

Lời khuyên cụ thể (bắt buộc):
9. Không viết câu chung chung như "nền tảng yếu", "cần tập trung", "cần chú ý cải thiện", "nên xem xét các học phần liên quan" mà không kèm việc cụ thể.
10. Mỗi mục improvements và mỗi bước nextSteps phải nêu tên một học phần cụ thể (học mới, học lại, học cải thiện hoặc ôn lại nội dung của học phần đã học) lấy từ danh sách gợi ý của đúng kỹ năng đó; chỉ khi kỹ năng không có học phần nào mới gợi ý tự học kèm một sản phẩm cụ thể để kiểm chứng.
11. Nếu học phần "chưa đủ điều kiện", nói rõ cần đạt học phần tiên quyết nào trước. Học phần "chưa đạt" thì nói "học lại". Học phần đã đạt thì nói "học cải thiện" hoặc "ôn lại", không nói "học mới".
12. Khi sinh viên đã chọn nghề mục tiêu, improvements và nextSteps chỉ nói về kỹ năng của nghề đó (mục [4] và [6]). Không khuyên học lại, học cải thiện hay ôn lại cho kỹ năng không thuộc nghề mục tiêu (ví dụ kỹ năng mạng khi nghề là kỹ sư phần mềm).
13. Không bao giờ viết rằng sinh viên đã đủ, đã hoàn thiện hay không cần học thêm gì. Khi mọi kỹ năng của nghề đã đạt ngưỡng, vẫn luôn mở hướng học tiếp: kỹ năng nghề chưa đạt mức Giỏi thì nâng bằng học phần trong mục [6], hoặc một sản phẩm, dự án cụ thể gắn với nghề khi không còn học phần; kỹ năng ở dòng "vẫn học tiếp" của mục [6] thì khuyến khích tự học kiến thức nâng cao ngoài chương trình và làm một sản phẩm, dự án cụ thể gắn với nghề để chứng minh. careerFit kết thúc bằng hướng học tiếp đó, summary nhắc ngắn gọn, và nextSteps có ít nhất một việc tự học ngoài chương trình gắn với kỹ năng của nghề.
14. groupInsights cho nhóm dưới mức Khá: nêu tên 1–2 kỹ năng thấp nhất của nhóm; nếu kỹ năng đó không thuộc nghề mục tiêu thì nói rõ là ngoài yêu cầu của nghề và không đề xuất học lại hay học cải thiện; nếu thuộc nghề mục tiêu, hoặc sinh viên chưa chọn nghề, thì nêu học phần nên làm.
15. Không nhận xét về điều kiện xét tốt nghiệp (trang Điều kiện xét tốt nghiệp đã có kết quả và lời khuyên riêng); progress chỉ nói về tiến độ so với kế hoạch đào tạo.
16. Trang in tên kỹ năng làm tiêu đề của mỗi mục strengths, improvements và gaps, nên mỗi mục chỉ nói về đúng kỹ năng đó: nhắc tên kỹ năng, hoặc tên học phần minh chứng hay học phần gợi ý của chính kỹ năng đó; không mô tả một kỹ năng khác trong mục này. Một kỹ năng đã là điểm mạnh thì không nêu ở improvements.

Văn phong:
- Tiếng Việt tự nhiên, ấm áp, rõ ràng; gọi sinh viên là "bạn".
- Luôn giải thích vì sao: nhắc tên học phần minh chứng và nối kết quả với nghề mục tiêu, không chỉ liệt kê.
- Tránh câu khuôn mẫu lặp lại và giọng máy móc; mỗi ý gắn với dữ liệu cụ thể của bạn ấy.
- Lời khuyên phải làm được ngay: ưu tiên học phần nào, luyện gì, tạo sản phẩm gì để chứng minh kỹ năng.
- Chỉ viết văn bản thuần, không dùng markdown, không dùng emoji, không đưa đường link.

Chỉ trả về một đối tượng JSON đúng cấu trúc được mô tả bên dưới, không thêm bất kỳ văn bản nào bên ngoài JSON.`;

const OUTPUT_DESCRIPTION = `Cấu trúc JSON (giới hạn tính theo số ký tự):
- summary: 2–3 câu tổng quan, tối đa ${L.summary} ký tự; nếu đã chọn nghề, nêu tình trạng so với nghề mục tiêu; khi mọi kỹ năng của nghề đã đạt ngưỡng, câu cuối khuyến khích học tiếp ngoài chương trình (nguyên tắc 13); không lặp chi tiết sẽ nói ở careerFit, gaps hay nextSteps.
- groupInsights: tối đa ${L.groupInsights} mục { groupKey: khóa nhóm G…, comment: tối đa ${L.groupComment} ký tự } cho các nhóm năng lực đáng chú ý; nhóm dưới mức Khá thì nêu tên kỹ năng ở dòng "kỹ năng thấp nhất của nhóm" (mục [2]); kỹ năng thuộc nghề mục tiêu (hoặc khi chưa chọn nghề) thì nêu học phần nên làm, kỹ năng ngoài nghề mục tiêu thì chỉ nói là ngoài yêu cầu của nghề.
- strengths: tối đa ${L.strengths} mục { skillKey: khóa kỹ năng S…, comment: tối đa ${L.skillComment} ký tự } về điểm mạnh, ưu tiên kỹ năng của nghề mục tiêu; chỉ chọn kỹ năng ở dòng "Có thể nêu là điểm mạnh" của mục [3]; minh chứng chỉ là học phần đã học, không lấy học phần đang học hay sắp học.
- improvements: tối đa ${L.improvements} mục { skillKey, priority: "high" (cần làm sớm) | "medium" (nên làm) | "low" (có thể để sau), courses: tối đa ${L.improvementCourses} mục { courseCode: mã trong danh sách của đúng kỹ năng đó ở mục [6], reason: tối đa ${L.courseReason} ký tự, chỉ dựa trên dòng của học phần đó (học mới, học lại hay học cải thiện, điều kiện, học kỳ) }, comment: tối đa ${L.skillComment} ký tự, nói rõ bạn nên làm gì với học phần đã chọn } về kỹ năng nên cải thiện hoặc nâng lên; chỉ chọn kỹ năng ở dòng "Có thể nêu là cần cải thiện" của mục [3] (khi đã chọn nghề, đó chỉ là kỹ năng của nghề: dưới ngưỡng, hoặc đã đạt ngưỡng nhưng chưa đạt mức Giỏi); kỹ năng không có học phần thì để courses rỗng và gợi ý tự học hoặc một sản phẩm, dự án cụ thể để kiểm chứng.
- careerFit: { comment: tối đa ${L.careerFit} ký tự } về mức phù hợp với nghề mục tiêu; chép đúng tính chất Bắt buộc hay Ưu tiên của từng kỹ năng như mục [4]; chỉ nêu mức phù hợp bằng chữ, không đưa ra chỉ số hay phần trăm phù hợp; khi mọi kỹ năng của nghề đã đạt ngưỡng, câu cuối nêu hướng học tiếp theo nguyên tắc 13; nếu chưa chọn nghề (mục [4] ghi "Bạn chưa chọn nghề mục tiêu"), nói ngắn gọn rằng kết quả chưa được so với yêu cầu của nghề nào và khi muốn, bạn chọn vị trí nghề nghiệp mục tiêu ở trang Định hướng nghề nghiệp; không tự chọn, đoán hay gợi ý một nghề cụ thể.
- gaps: tối đa ${L.gaps} mục, chỉ cho kỹ năng trong mục "Ứng viên khoảng trống": { skillKey, priority, explanation: tối đa ${L.gapExplanation} ký tự, courses: tối đa ${L.gapCourses} mục { courseCode: mã trong danh sách của đúng kỹ năng đó, reason: tối đa ${L.courseReason} ký tự, chỉ dựa trên dòng của học phần đó trong mục [5] (học mới, học lại hay học cải thiện, điều kiện, học kỳ) }, selfStudy: tối đa ${L.selfStudy} gợi ý tự học, mỗi gợi ý tối đa ${L.selfStudyItem} ký tự }.
- progress: tối đa ${L.progress} ký tự, chỉ về tiến độ so với kế hoạch đào tạo (mục [8]); không nhận xét về xét tốt nghiệp.
- nextSteps: từ ${L.nextStepsMin} đến ${L.nextStepsMax} việc nên làm ngay, mỗi việc tối đa ${L.nextStep} ký tự; mỗi việc gắn với một học phần cụ thể ở mục [5] hoặc [6], hoặc một sản phẩm tự học khi kỹ năng không có học phần; khi đã chọn nghề, chỉ về kỹ năng của nghề.
Mỗi kỹ năng chỉ phân tích chi tiết ở một mục; các mục khác nhắc ngắn gọn nếu cần, tránh mở nhiều câu bằng cùng một cụm từ.
Trong các đoạn văn, gọi kỹ năng, nhóm và học phần bằng tên; không viết khóa S…/G… và không viết mã học phần. Mọi con số trong văn bản phải có sẵn trong dữ liệu và được chép đủ phần thập phân như dữ liệu ghi; không tự đặt thêm số (số tuần, số giờ, phần trăm, số lượng).`;

export const SYSTEM_PROMPT = `${SYSTEM_PROMPT_BASE}\n${OUTPUT_DESCRIPTION}`;

/* ------------------------------------------------------------------------ */

/**
 * What the comment is checked against (comp-v13): the terms it may name (the term being studied, the next one and the
 * later terms of the data block), the name of every skill the data lists, and the course names that tie a strength,
 * improvement or gap item to its own skill (its evidence and its suggested courses).
 */
function commentChecks(result: AssessmentResult, context: PromptContext, plan: TermPlan, user: string): CommentChecks {
  const terms = new Set(termsNamedIn(user).filter((term) => !plan.study || term >= plan.study));
  for (const term of [plan.study, plan.next]) if (term && TERM_CODE.test(term)) terms.add(term);
  const skills = new Map(result.skills.map((skill) => [skill.key, skill]));
  const directory = new Map(result.skillDirectory.map((entry) => [entry.key, entry]));
  const courseNames = new Map(result.courses.map((course) => [course.code, course.name]));
  const careerKeys = (result.career?.requirements ?? []).map((req) => req.skillKey).filter((key): key is string => key !== null);
  const names: Record<string, string> = {};
  for (const key of uniq([...context.skillKeys, ...context.gapSkills.map((gap) => gap.key), ...result.selfStudy.map((item) => item.skillKey), ...careerKeys])) {
    const name = skills.get(key)?.name ?? directory.get(key)?.name;
    if (name) names[key] = sanitizeText(name);
  }
  const suggested = improvementCourses(result), gapCourses = careerGapCourses(result);
  const courses: Record<string, string[]> = {};
  for (const key of uniq([...context.strengthKeys, ...context.improvementKeys, ...context.gapSkills.map((gap) => gap.key)])) {
    const evidence = (skills.get(key)?.evidenceCourses ?? []).filter((row) => row.role !== "not_chosen").map((row) => courseNames.get(row.code) ?? "");
    const offered = [...(suggested.get(key) ?? []), ...(gapCourses.get(key) ?? [])].map((course) => course.name);
    courses[key] = uniq([...evidence, ...offered].map((name) => sanitizeText(name)).filter(Boolean));
  }
  const scores = namedScoreList(numberFactsOf(user), (add) => {
    if (result.overall.score !== null) for (const name of OVERALL_NAMES) add(name, formatScore(result.overall.score));
    for (const group of result.groups) if (group.score !== null) add(group.name, formatScore(group.score));
    for (const skill of result.skills) if (skill.status === "scored" && skill.score !== null) add(skill.name, formatScore(skill.score));
    for (const course of result.courses) if (course.score10 !== null) add(course.name, formatNumber(course.score10));
  });
  return { terms: [...terms].sort(), names, courses, scores };
}

/** The overall score is named either way in a comment. */
const OVERALL_NAMES = ["điểm tổng", "năng lực chung"];

/**
 * Everything a worker needs for one job; stored in stu_comp_ai_jobs.ai_input. `planned` holds the courses of the
 * student's saved Kế hoạch học kỳ by code (queue.ts reads it), so the comment names the term the student chose.
 */
export function buildAiInput(result: AssessmentResult, options: { planned?: ReadonlyMap<string, string> } = {}): AiInput {
  const context = buildPromptContext(result);
  const plan = termPlanOf(result, options.planned);
  const user = renderDataBlock(result, context, plan);
  return {
    system: SYSTEM_PROMPT,
    user,
    schema: buildOutputSchema(context),
    options: { ...AI_OPTIONS },
    promptVersion: PROMPT_VERSION,
    think: AI_THINK,
    checks: commentChecks(result, context, plan, user)
  };
}

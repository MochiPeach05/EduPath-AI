// Nhận xét AI of both pages: the panel with its states, the parts of a comment and the previous comment.
import { Icon } from "../common/student-icons";
import type { PreviousAiComment, StoredAssessment } from "../../shared/competency-assessment-types";
import { careerSkillKeys } from "./competency-career";
import {
  PRIORITY_LABELS, aiErrorMessage, aiReasoned, aiStateCopy, canRegenerate, mapAiOutput, modelLabel, modelPlace, shouldPoll, type MappedAiOutput, careerRaise, failedCommentText,
  hasCompetencyContent, hasGapContent, previousCommentNote,
} from "./competency-ai-comment";
import { formatVnDateTime } from "../../shared/display-format";
import { isAdvisorView } from "../common/advisor-view";
import type { CompetencyView } from "./CompetencyParts";

/* --------------------------------------------------------------------- AI */

/**
 * previous: an older comment shown dimmed under the state box while this assessment's comment is not ready, read with its
 * own assessment's names (previousComment); the panel's footer stays the one of the current state.
 */
export function AiPanel({ assessment, aiEnabled, workerOnline, busy, onRegenerate, onCancel, view, previous }: { assessment: StoredAssessment; aiEnabled: boolean; workerOnline: boolean; busy: boolean; onRegenerate: () => void; onCancel: () => void; view: CompetencyView; previous: PreviousAiComment | null }) {
  const { ai, result } = assessment;
  const mapped = ai.status === "completed" ? mapAiOutput(ai.output, result) : null;
  const pending = shouldPoll(ai.status);
  const copy = aiStateCopy(ai.status, workerOnline, aiEnabled);
  // The newest comment failed while an older one stays below, dimmed: say so, when and what to do (QA 2026-11-10).
  const failedOverPrevious = ai.status === "failed" && previous !== null && previousContent(previous, view) !== null;
  return <section id="scomp-ai" tabIndex={-1} className="sw-panel scomp-section scomp-ai" aria-labelledby="scomp-ai-title">
    <div className="scomp-section-heading"><div className="scomp-ai-heading"><span className="scomp-ai-icon"><Icon name="spark" /></span><h2 id="scomp-ai-title">{view === "gap" ? "Nhận xét từ EduPath AI về khoảng trống kỹ năng" : "Nhận xét từ EduPath AI"}</h2><span className="scomp-ai-tag">AI</span></div></div>
    {mapped ? view === "gap" ? <AiGapContent output={mapped} hasCareer={Boolean(result.career)} careerKeys={careerSkillKeys(result)} /> : <AiContent output={mapped} /> : <div className={`scomp-ai-state${pending ? " scomp-ai-pending" : ""}${ai.status === "failed" ? " scomp-ai-failed" : ""}`}>
      {pending && <span className="sr-job-spinner" aria-hidden="true" />}
      <strong>{ai.status === "completed" ? "Chưa hiển thị được nhận xét" : failedOverPrevious ? "Chưa tạo được nhận xét mới" : copy.title}</strong>
      <p>{failedOverPrevious ? failedCommentText(assessment) : ai.status === "failed" ? `${aiErrorMessage(ai.errorCode)} ${copy.text}` : ai.status === "completed" ? "Nhận xét đã lưu không đọc được. Kết quả tính toán bên dưới vẫn đầy đủ." : copy.text}</p>
      {pending && <ol className="sr-job-steps" aria-label="Tiến trình tạo nhận xét"><li>1. Đã tính kết quả</li><li aria-current={ai.status === "queued" || ai.status === "deferred" ? "step" : undefined}>2. {ai.status === "deferred" ? "Chờ hàng đợi có chỗ" : workerOnline ? "Xếp hàng" : "Chờ máy AI"}</li><li aria-current={ai.status === "processing" ? "step" : undefined}>3. Viết nhận xét</li></ol>}
    </div>}
    {(canRegenerate(ai.status, aiEnabled) || pending) && <div className="scomp-actions">
      {canRegenerate(ai.status, aiEnabled) && <button type="button" className="sw-outline" disabled={busy} onClick={onRegenerate}><Icon name="refresh" />{ai.status === "disabled" ? "Tạo nhận xét" : "Tạo lại nhận xét"}</button>}
      {pending && !isAdvisorView() && <button type="button" className="sr-secondary" disabled={busy} onClick={onCancel}>Hủy tạo nhận xét</button>}
    </div>}
    {!mapped && previous && <PreviousComment comment={previous} view={view} note={previousCommentNote(ai.status)} />}
    <p className="scomp-ai-footer">{ai.status === "completed" ? `${modelLabel(ai.model)}${aiReasoned(result.meta.promptVersion, ai.model) ? " có suy luận" : ""}, ${modelPlace(ai.model)} · tạo lúc ${formatVnDateTime(ai.completedAt)}. ` : ""}Nhận xét do AI viết dựa trên kết quả đã tính, có thể chưa chính xác — hãy đối chiếu số liệu và trao đổi với cố vấn học tập.</p>
  </section>;
}

/** The competency part of the AI comment: overall picture, groups, strengths, what to improve and how. */
function AiContent({ output }: { output: MappedAiOutput }) {
  return <div className="scomp-ai-body">
    {output.summary && <p className="scomp-prose scomp-ai-summary">{output.summary}</p>}
    {output.groupInsights.length > 0 && <div className="scomp-ai-block"><h3>Theo nhóm năng lực</h3><ul>{output.groupInsights.map((item) => <li key={item.key}><strong>{item.name}.</strong> {item.comment}</li>)}</ul></div>}
    <div className="scomp-ai-columns">
      {output.strengths.length > 0 && <div className="scomp-ai-block"><h3>Điểm mạnh</h3><ul>{output.strengths.map((item) => <li key={item.key}><strong>{item.name}.</strong> {item.comment}</li>)}</ul></div>}
      {output.improvements.length > 0 && <div className="scomp-ai-block"><h3>Nên cải thiện</h3><ul>{output.improvements.map((item) => <li key={item.key}>
        <strong>{item.name}</strong> <span className="scomp-priority">{PRIORITY_LABELS[item.priority]}</span>. {item.comment}
        {item.courses.length > 0 && <ul className="scomp-ai-sub">{item.courses.map((course) => <li key={course.code}>Học phần {course.name} ({course.code}){course.reason && `: ${course.reason}`}</li>)}</ul>}
      </li>)}</ul></div>}
    </div>
    {output.progress && <div className="scomp-ai-block"><h3>Tiến độ học tập</h3><p className="scomp-prose">{output.progress}</p></div>}
    {output.nextSteps.length > 0 && <div className="scomp-ai-block"><h3>Bước tiếp theo</h3><ol>{output.nextSteps.map((step) => <li key={step}>{step}</li>)}</ol></div>}
  </div>;
}

/**
 * The gap part of the AI comment: fit with the target career, the gaps worth closing first with their
 * courses, and the AI's advice on raising the career's own skills (never the skills outside the career).
 */
function AiGapContent({ output, hasCareer, careerKeys }: { output: MappedAiOutput; hasCareer: boolean; careerKeys: Set<string> }) {
  const raise = careerRaise(output, careerKeys);
  if (!output.careerFit && !output.gaps.length && !raise.length) return <p className="scomp-meta">{hasCareer ? "Nhận xét lần này không có phần riêng về khoảng trống kỹ năng. Kết quả tính toán bên dưới vẫn đầy đủ." : "Chọn vị trí nghề nghiệp mục tiêu rồi đánh giá lại để có nhận xét về khoảng trống kỹ năng."}</p>;
  return <div className="scomp-ai-body">
    {output.careerFit && <div className="scomp-ai-block"><h3>Với vị trí nghề nghiệp mục tiêu</h3><p className="scomp-prose">{output.careerFit}</p></div>}
    {output.gaps.length > 0 && <div className="scomp-ai-block"><h3>Khoảng trống nên ưu tiên</h3><ul>{output.gaps.map((gap) => <li key={gap.key}>
      <strong>{gap.name}</strong> <span className="scomp-priority">{PRIORITY_LABELS[gap.priority]}</span>{gap.explanation && <>. {gap.explanation}</>}
      {gap.courses.length > 0 && <ul className="scomp-ai-sub">{gap.courses.map((course) => <li key={course.code}>Học phần {course.name} ({course.code}){course.reason && `: ${course.reason}`}</li>)}</ul>}
      {gap.selfStudy.length > 0 && <ul className="scomp-ai-sub">{gap.selfStudy.map((tip) => <li key={tip}>Tự học: {tip}</li>)}</ul>}
    </li>)}</ul></div>}
    {raise.length > 0 && <div className="scomp-ai-block"><h3>Nâng kỹ năng của vị trí nghề nghiệp</h3><ul>{raise.map((item) => <li key={item.key}>
      <strong>{item.name}</strong> <span className="scomp-priority">{PRIORITY_LABELS[item.priority]}</span>. {item.comment}
      {item.courses.length > 0 && <ul className="scomp-ai-sub">{item.courses.map((course) => <li key={course.code}>Học phần {course.name} ({course.code}){course.reason && `: ${course.reason}`}</li>)}</ul>}
    </li>)}</ul></div>}
  </div>;
}

/**
 * An older comment kept, dimmed, under the state box until the new one is ready (user 2026-11-05: every AI comment like
 * Xét tốt nghiệp's "Lời khuyên trước, viết cho dữ liệu cũ"). Its keys are read with its own assessment's names; nothing
 * shows when it has no part for this page.
 */
/** The older comment read with its own assessment's names, or null when it has no part for this page. */
function previousContent(comment: PreviousAiComment, view: CompetencyView): MappedAiOutput | null {
  const mapped = mapAiOutput(comment.output, comment.context);
  if (!mapped || (view === "gap" ? !hasGapContent(mapped, careerSkillKeys(comment.context)) : !hasCompetencyContent(mapped))) return null;
  return mapped;
}

function PreviousComment({ comment, view, note }: { comment: PreviousAiComment; view: CompetencyView; note: string }) {
  const mapped = previousContent(comment, view);
  const careerKeys = careerSkillKeys(comment.context);
  if (!mapped) return null;
  return <div className="scomp-ai-previous scomp-ai-dimmed">
    <p className="scomp-ai-old">{note}</p>
    {view === "gap" ? <AiGapContent output={mapped} hasCareer={Boolean(comment.context.career)} careerKeys={careerKeys} /> : <AiContent output={mapped} />}
    <p className="scomp-ai-old-meta">{modelLabel(comment.model)}{aiReasoned(comment.promptVersion, comment.model) ? " có suy luận" : ""}, {modelPlace(comment.model)} · tạo lúc {formatVnDateTime(comment.completedAt)}.</p>
  </div>;
}

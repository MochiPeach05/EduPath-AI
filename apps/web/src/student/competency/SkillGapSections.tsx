// Sections of the Khoảng trống kỹ năng page: career fit, the gap table and its history, the courses that close the gaps.
import { useState } from "react";
import { Icon } from "../common/student-icons";
import type { AssessmentResult, CareerRequirementResult, CourseSuggestion, SkillPlan, SupportCourse } from "../../shared/competency-assessment-types";
import { courseTermText, nextTermOf, relatedSkillNames, studyTermOf } from "./student-competency-data";
import {
  FIT_SCALE, careerDataText, careerThresholdsLine, courseStanding, eligibilityDisplay, fitLevelOf, fitScoreOf, careerSummaryText, gapStatusDisplay, isGap, needsSelfStudy, plansFor,
  scoreDifference, sortRequirements, type StatusTone, noGapText, scoreSources, scoreSourcesText,
} from "./competency-career";
import type { MappedAiOutput } from "./competency-ai-comment";
import { formatDifference, formatNumber, formatScore } from "./competency-format";
import { gapHistory, historyYears } from "./competency-history";
import { LevelBadge, FitBadge, ScoreBar, StatusText, Section, type Terms } from "./CompetencyParts";

/* ------------------------------------------------- "Khoảng trống kỹ năng" page */

/**
 * "Thang mức phù hợp": the five fit levels like "Thang mức năng lực" (same bounds and badges, 2026-10-22)
 * with the student's own marked, and how the điểm phù hợp is counted.
 */
function FitScale({ career }: { career: NonNullable<AssessmentResult["career"]> }) {
  const level = fitLevelOf(career);
  const own = level === "insufficient_data"
    ? "Vị trí nghề nghiệp này chưa có kỹ năng nào tính được điểm nên chưa xếp mức (Chưa đủ dữ liệu)." : null;
  return <details className="scomp-legend scomp-fit-legend"><summary>Thang mức phù hợp</summary>
    <ul>{FIT_SCALE.map((item) => <li key={item.code}>
      <span className="scomp-fit-scale-name"><FitBadge level={item.code} />{item.code === level && <span className="scomp-career-tag">Mức của bạn</span>}</span>
      <span className="scomp-legend-range">{item.range}</span>
      <span>{item.text}</span>
    </li>)}</ul>
    <p className="scomp-meta">Cùng ngưỡng với Thang mức năng lực ở trang Đánh giá năng lực.</p>
    {own && <p className="scomp-meta">{own}</p>}
    <p className="scomp-meta">Cách tính điểm phù hợp: trung bình điểm các kỹ năng của vị trí nghề nghiệp, kỹ năng Bắt buộc tính gấp đôi kỹ năng Ưu tiên; kỹ năng chưa có điểm (chưa học, sắp học, cần tự học, chưa đủ dữ liệu) tính 0 điểm. Kỹ năng chỉ có học phần miễn/công nhận chưa được tính.</p>
  </details>;
}

const NO_REQUIREMENTS_TEXT = "Vị trí nghề nghiệp này chưa có yêu cầu kỹ năng trong danh mục nên chưa so sánh được.";
/** No skill left to act on (isGap): every skill met, or the scored ones met and those still to come counted 0 (noGapText). */
const allMetText = (career: NonNullable<AssessmentResult["career"]>) => { const text = noGapText(career); return text.zero ? `${text.met} ${text.zero}` : text.met; };

/** "✓ …" only for what is reached; the skills that count 0 in the fit (Sắp học) are said apart, without the tick. */
function NoGapLines({ career }: { career: NonNullable<AssessmentResult["career"]> }) {
  const text = noGapText(career);
  return <><p className="scomp-prose sg-status-pass">✓ {text.met}</p>{text.zero && <p className="scomp-prose">{text.zero}</p>}</>;
}

/**
 * Khoảng trống kỹ năng without a target career (plan "Một bước để bắt đầu", 2026-11-14, mockup F): the page compares the
 * student with one vị trí nghề nghiệp, chosen on Định hướng nghề nghiệp. assessed: there is an assessment, which the API
 * renews by itself once a target is chosen; without one, "Đánh giá năng lực" comes next.
 */
export function NoTargetGap({ assessed }: { assessed: boolean }) {
  return <section className="sw-panel scomp-section sgap-no-target" aria-labelledby="sgap-no-target-title"><div className="sw-empty scomp-empty">
    <span className="scomp-empty-icon" aria-hidden="true"><Icon name="target" /></span>
    <h3 id="sgap-no-target-title">Chọn vị trí nghề nghiệp mục tiêu để xem kỹ năng còn thiếu</h3>
    <p>{assessed ? "Trang này so năng lực của bạn với yêu cầu của một vị trí nghề nghiệp. Bạn chọn vị trí ở Định hướng nghề nghiệp, EduPath AI tính lại ngay."
      : "Trang này so năng lực của bạn với yêu cầu của một vị trí nghề nghiệp. Hãy chọn vị trí ở Định hướng nghề nghiệp, rồi bấm “Đánh giá năng lực” để xem kỹ năng còn thiếu."}</p>
    <a className="sw-primary" href="#career">Mở Định hướng nghề nghiệp</a>
  </div></section>;
}

/** targetName: the target career chosen since this assessment, which was made without one. */
export function GapSummary({ result, targetName = null }: { result: AssessmentResult; targetName?: string | null }) {
  const career = result.career;
  if (!career) return <Section id="sgap-summary" title="Mức phù hợp với vị trí nghề nghiệp mục tiêu">
    <div className="sw-empty scomp-empty"><h3>Cần đánh giá lại với vị trí nghề nghiệp mục tiêu</h3><p>Kết quả đánh giá này được tính khi bạn chưa chọn vị trí nghề nghiệp mục tiêu. Bấm “Đánh giá lại” để biết kỹ năng nào đã đạt, kỹ năng nào còn thiếu và học phần nên học{targetName ? <> với vị trí <strong>{targetName}</strong></> : null}.</p></div>
  </Section>;
  // "Kỹ năng còn thiếu" (isGap): below, not studied, "Cần tự học" and "Chưa đủ dữ liệu"; "Sắp học" comes with the plan.
  const missing = sortRequirements(career.requirements).filter(isGap);
  const level = fitLevelOf(career);
  return <Section id="sgap-summary" title="Mức phù hợp với vị trí nghề nghiệp mục tiêu" description={<>So với yêu cầu của vị trí nghề nghiệp <strong>{career.nameVi}</strong> ({career.nameEn}).{career.deleted && " Vị trí này không còn trong danh mục; bạn nên chọn vị trí nghề nghiệp khác."}</>}>
    <div className="scomp-fit-summary">
      <div className="scomp-fit-score"><span className="scomp-kicker">Mức phù hợp</span>
        {level !== "insufficient_data" && <p className="scomp-big"><strong>{formatScore(fitScoreOf(career.requirements))}</strong><span>/100</span></p>}
        <p className="scomp-score-tags"><FitBadge level={level} /></p>
      </div>
      <ul className="scomp-fit-facts">
        <li>{careerSummaryText(career)}</li>
        <li>{careerDataText(career)}</li>
      </ul>
    </div>
    <div className="sgap-missing">
      <h3>Kỹ năng còn thiếu{missing.length > 0 && <span className="scomp-count">{missing.length.toLocaleString("vi-VN")}</span>}</h3>
      {missing.length ? <ul>{missing.map((req) => <li key={req.requirementId}>
        <strong>{req.skillName ?? req.title}</strong>
        <span className={req.isRequired ? "scomp-required" : "scomp-code"}>{req.priorityLabel}</span>
        <StatusText {...gapStatusDisplay(req)} />
        {req.deficitBandLabel && req.status === "below" && <span className="scomp-code">{req.deficitBandLabel}</span>}
      </li>)}</ul>
        : career.requirements.length ? <NoGapLines career={career} /> : <p className="scomp-meta">{NO_REQUIREMENTS_TEXT}</p>}
    </div>
    <p className="scomp-meta">{careerThresholdsLine(career, result.meta.calcVersion)} Kỹ năng chưa có điểm (chưa học, sắp học, cần tự học, chưa đủ dữ liệu) tính 0 điểm khi tính mức phù hợp{career.requirements.some((req) => req.status === "upcoming") ? "; điểm sẽ tăng khi bạn học các học phần sắp học." : "."}</p>
    <FitScale career={career} />
  </Section>;
}

export function GapTable({ result }: { result: AssessmentResult }) {
  const [gapsOnly, setGapsOnly] = useState(false);
  const career = result.career;
  if (!career) return null;
  const rows = sortRequirements(career.requirements).filter((req) => !gapsOnly || isGap(req));
  // The courses of another specialty that teach a "Cần tự học" skill, as "Name (CODE)".
  const names = new Map(result.courses.map((course) => [course.code, course.name]));
  const otherCourses = (req: CareerRequirementResult) => (result.skills.find((skill) => skill.key === req.skillKey)?.otherSpecialtyCourses ?? [])
    .map((code) => (names.get(code) ? `${names.get(code)} (${code})` : code));
  const courses = new Map(result.courses.map((course) => [course.code, course]));
  const sources = (req: CareerRequirementResult) => {
    const skill = req.score !== null ? result.skills.find((item) => item.key === req.skillKey) : undefined;
    return skill ? scoreSourcesText(scoreSources(skill, courses)) : "";
  };
  return <Section id="scomp-career" title="Báo cáo chi tiết khoảng trống kỹ năng" description="Từng kỹ năng mà vị trí nghề nghiệp yêu cầu: điểm hiện tại của bạn, ngưỡng cần đạt, mức thiếu hụt và trạng thái.">
    {/* The same words and rule as "Kỹ năng còn thiếu" above (isGap); "Sắp học" stays out of both (2026-10-25 audit). */}
    <label className="scomp-toggle"><input type="checkbox" checked={gapsOnly} onChange={(event) => setGapsOnly(event.target.checked)} />Chỉ kỹ năng còn thiếu</label>
    <div className="scomp-table-scroll" tabIndex={0} role="region" aria-labelledby="scomp-career-caption">
      <table className="scomp-table scomp-gap-table">
        <caption id="scomp-career-caption">Kỹ năng của vị trí nghề nghiệp {career.nameVi}: điểm hiện tại so với ngưỡng</caption>
        <thead><tr><th scope="col">Kỹ năng</th><th scope="col">Tính chất</th><th scope="col">Hiện tại</th><th scope="col">Ngưỡng</th><th scope="col">Chênh lệch</th><th scope="col">Trạng thái</th></tr></thead>
        <tbody>{rows.map((req) => <GapRow key={req.requirementId} req={req} otherCourses={otherCourses(req)} sources={sources(req)} />)}
          {!rows.length && <tr><td colSpan={6}>{career.requirements.length ? allMetText(career) : NO_REQUIREMENTS_TEXT}</td></tr>}
        </tbody>
      </table>
    </div>
  </Section>;
}

const GAP_STATUS_WORDS: Record<CareerRequirementResult["status"], string> = { met: "Đạt ngưỡng", below: "Dưới ngưỡng", upcoming: "Sắp học", not_studied: "Chưa học", no_data: "Chưa đủ dữ liệu" };

/** STU-GAP-07: each career skill at the end of every graded term, against its threshold. */
export function GapHistory({ result }: { result: AssessmentResult }) {
  const history = gapHistory(result);
  if (!history) return null;
  const selfStudy = new Set(result.career!.requirements.filter(needsSelfStudy).map((req) => req.requirementId));
  const statusWord = (status: CareerRequirementResult["status"], requirementId: string) =>
    (status === "no_data" && selfStudy.has(requirementId) ? "Cần tự học" : GAP_STATUS_WORDS[status]);
  return <Section id="sgap-history" title="Theo dõi mức độ cải thiện kỹ năng" description={`Điểm từng kỹ năng của vị trí nghề nghiệp ${result.career!.nameVi} vào cuối mỗi học kỳ đã có điểm. Xanh có dấu ✓ là đạt ngưỡng, đỏ là chưa đạt.`}>
    {history.state === "empty" ? <p className="scomp-meta">Bảng điểm chưa có học kỳ nào có điểm nên chưa theo dõi được.</p>
      : history.state === "outdated" ? <p className="scomp-meta">Kết quả này được tính trước khi có phần theo dõi kỹ năng của vị trí nghề nghiệp. Bấm “Đánh giá lại” để xem kỹ năng của bạn thay đổi qua từng học kỳ.</p>
        : <>
          <p className="scomp-prose">{history.sentence}</p>
          <div className="scomp-table-scroll" tabIndex={0} role="region" aria-labelledby="sgap-history-caption">
            <table className="scomp-table scomp-gap-history">
              <caption id="sgap-history-caption">Điểm từng kỹ năng của vị trí nghề nghiệp ở cuối mỗi học kỳ</caption>
              <thead>
                <tr><th scope="col" rowSpan={2}>Kỹ năng</th>
                  {historyYears(history.points).map((year) => <th key={year.schoolYear} scope="colgroup" colSpan={year.rows.length} className="scomp-gap-year">Năm học {year.schoolYear}</th>)}
                  <th scope="col" rowSpan={2} className="scomp-num">Thay đổi</th></tr>
                <tr>{history.points.map((point, index) => <th key={point.term} scope="col" className="scomp-num">HK{point.semester}{index === history.points.length - 1 && <small>Mới nhất</small>}</th>)}</tr>
              </thead>
              <tbody>{history.rows.map((row) => <tr key={row.requirementId}>
                <th scope="row"><span className="scomp-cell-title">{row.name}</span><small>{row.priorityLabel} · ngưỡng {formatScore(row.threshold)}</small></th>
                {row.cells.map((cell) => <td key={cell.term} className="scomp-num">{cell.score === null
                  ? <span className="scomp-zero" title={cell.status ? statusWord(cell.status, row.requirementId) : undefined}>—</span>
                  : <span className={cell.status === "met" ? "sg-status-pass" : "sg-status-fail"} title={cell.status ? statusWord(cell.status, row.requirementId) : undefined}>{formatScore(cell.score)}{cell.status === "met" && " ✓"}</span>}</td>)}
                <td className="scomp-num">{row.change === null ? <span className="scomp-zero">—</span>
                  : <span className={row.change ? "scomp-gap-change" : "scomp-zero"}>{formatDifference(row.change)}</span>}</td>
              </tr>)}</tbody>
              <tfoot><tr><th scope="row">Kỹ năng đạt ngưỡng</th>{history.points.map((point) => <td key={point.term} className="scomp-num">{point.career!.met}/{point.career!.total}</td>)}<td /></tr></tfoot>
            </table>
          </div>
          <p className="scomp-meta">“—”: ở học kỳ đó, kỹ năng chưa có điểm (chưa học, sắp học, cần tự học hoặc chưa đủ dữ liệu); di chuột lên ô để xem trạng thái. “Thay đổi” là điểm hiện tại trừ điểm đầu tiên. Học lại ở học kỳ sau không làm đổi điểm của học kỳ trước.</p>
        </>}
  </Section>;
}

/** sources: the courses the score comes from ("Từ …", scoreSourcesText), "" without a score. */
function GapRow({ req, otherCourses, sources }: { req: CareerRequirementResult; otherCourses: string[]; sources: string }) {
  const status = gapStatusDisplay(req);
  const difference = scoreDifference(req);
  return <tr>
    <th scope="row"><span className="scomp-cell-title">{req.skillName ?? req.title}</span>{req.skillName && req.skillName !== req.title && <small>{req.title}</small>}</th>
    <td data-label="Tính chất"><span className={req.isRequired ? "scomp-required" : undefined}>{req.priorityLabel}</span></td>
    <td data-label="Hiện tại"><span className="scomp-bullet"><ScoreBar score={req.score} level={req.level} threshold={req.threshold} /><strong>{formatScore(req.score)}</strong></span>{req.levelLabel && req.level !== "no_evidence" && <small>{req.levelLabel}</small>}{sources && <small>{sources}</small>}</td>
    <td className="scomp-num" data-label="Ngưỡng">{formatScore(req.threshold)}</td>
    <td className="scomp-num" data-label="Chênh lệch">{difference === null ? "—" : formatDifference(difference)}{req.deficitBandLabel && <small>{req.deficitBandLabel}</small>}</td>
    <td data-label="Trạng thái"><StatusText {...status} />{req.status === "no_data" && <small>{req.noDataReason === "other_specialty"
      ? `Chỉ có trong học phần của chuyên ngành khác${otherCourses.length ? `: ${otherCourses.join(", ")}` : ""}.`
      : req.noDataReason === "elective_not_chosen"
        ? "Chỉ có trong học phần tự chọn bạn không chọn (nhóm tự chọn đã đủ tín chỉ)."
        : "Chương trình đào tạo chưa có học phần đo kỹ năng này — không phải điểm yếu."}</small>}</td>
  </tr>;
}

const STANDING_GLYPH: Record<StatusTone, string> = { pass: "✓", fail: "✗", unknown: "?", neutral: "○" };
function CourseCard({ course, terms }: { course: CourseSuggestion; terms: Terms }) {
  const eligibility = eligibilityDisplay(course.eligibility, course.missing);
  const standing = courseStanding(course);
  // One line names the career skills the course helps (the engine's reason); "Giúp rèn kỹ năng: …" repeated it (2026-10-25 audit).
  return <li className="scomp-course">
    <div className="scomp-course-head"><strong>{course.name}</strong><span className="scomp-code">{course.code}</span></div>
    <dl className="scomp-course-facts">
      <div><dt>Tín chỉ</dt><dd>{formatNumber(course.credits)}</dd></div>
      <div><dt>Học kỳ</dt><dd>{courseTermText(course, terms.study, terms.next)}</dd></div>
      <div className="scomp-course-wide"><dt>Tình trạng của bạn</dt><dd><StatusText tone={standing.tone} glyph={STANDING_GLYPH[standing.tone]} text={standing.text} /></dd></div>
      <div className="scomp-course-wide"><dt>{course.kind === "improve" ? "Đăng ký học cải thiện" : "Điều kiện đăng ký"}</dt><dd><StatusText {...eligibility} /></dd></div>
    </dl>
    <p className="scomp-course-reason">{course.reason}</p>
    {course.reviewNotes.length > 0 && <p className="scomp-meta">Cần xác nhận: {course.reviewNotes.join("; ")}</p>}
  </li>;
}

/** One course of a weak skill: what to do with it, where the student stands, and whether it can be registered. */
function PlanCourseLine({ course, terms }: { course: SupportCourse; terms: Terms }) {
  const standing = courseStanding(course);
  const action = course.kind === "improve" ? "Học cải thiện" : course.state === "failed" ? "Học lại" : course.state === "in_progress" ? "Đang học" : "Học mới";
  const registering = course.kind === "take" && course.state !== "in_progress";
  return <li>
    <div className="scomp-plan-course-head"><span className="scomp-plan-action">{action}</span><strong>{course.name}</strong><span className="scomp-code">{course.code} · {formatNumber(course.credits)} TC</span></div>
    <div className="scomp-plan-course-facts">
      <StatusText tone={standing.tone} glyph={STANDING_GLYPH[standing.tone]} text={standing.text} />
      {registering && <StatusText {...eligibilityDisplay(course.eligibility, course.missing)} />}
      {course.kind === "take" && <span>{courseTermText(course, terms.study, terms.next)}</span>}
    </div>
    {/* The prerequisite text to confirm with the faculty, as on the course cards. */}
    {registering && course.reviewNotes.length > 0 && <p className="scomp-meta">Cần xác nhận: {course.reviewNotes.join("; ")}</p>}
  </li>;
}

function SkillPlans({ plans, career, terms }: { plans: SkillPlan[]; career: string | null; terms: Terms }) {
  const deepen = career !== null;
  return <>
    <h3 className="scomp-subtitle">{deepen ? "Nâng kỹ năng của vị trí nghề nghiệp lên mức Giỏi" : "Kỹ năng cần củng cố (dưới mức Khá)"}</h3>
    <p className="scomp-meta">{deepen
      ? `Kỹ năng của vị trí nghề nghiệp ${career} mà bạn đã đạt ngưỡng nhưng chưa lên mức Giỏi (từ 80), kèm học phần còn có thể học. Khi không còn học phần, hãy rèn thêm bằng một dự án gắn với vị trí này.`
      : "Kỹ năng ở mức Trung bình hoặc Yếu, kèm học phần cụ thể để học cải thiện hoặc học mới. Học phần đã đạt có thể đăng ký học cải thiện theo quy chế của trường."}</p>
    {plans.length ? <ul className="scomp-plan-cards">{plans.map((plan) => {
      const courses = [...plan.improve, ...plan.take];
      return <li key={plan.skillKey}>
        <div className="scomp-course-head"><strong>Kỹ năng: {plan.name}</strong><LevelBadge level={plan.level} label={`${plan.levelLabel} · ${formatScore(plan.score)}`} /></div>
        {courses.length ? <ul className="scomp-plan-courses">{courses.map((course) => <PlanCourseLine key={`${course.kind}:${course.code}`} course={course} terms={terms} />)}</ul>
          : <p className="scomp-meta">{deepen
            ? "Bạn đã học hết học phần đo kỹ năng này trong chương trình; hãy làm một dự án nhỏ gắn với vị trí nghề nghiệp để rèn thêm và có sản phẩm minh chứng."
            : "Không còn học phần nào trong chương trình của bạn để học thêm cho kỹ năng này; hãy tự học và làm một sản phẩm nhỏ để kiểm chứng."}</p>}
      </li>;
    })}</ul> : <p className="scomp-meta">{deepen ? "Mọi kỹ năng của vị trí nghề nghiệp đã đạt mức Giỏi hoặc đã nằm trong phần khoảng trống ở trên." : "Không có kỹ năng nào dưới mức Khá."}</p>}
  </>;
}

export function CoursesSection({ result, ai }: { result: AssessmentResult; ai: MappedAiOutput | null }) {
  const take = result.courseSuggestions.filter((course) => course.kind === "take");
  const improve = result.courseSuggestions.filter((course) => course.kind === "improve");
  const aiTips = new Map((ai?.gaps ?? []).map((gap) => [gap.key, gap.selfStudy]));
  const courseNames = new Map(result.courses.map((course) => [course.code, course.name]));
  const plans = plansFor(result);
  const terms: Terms = { study: studyTermOf(result), next: nextTermOf(result) };
  return <Section id="scomp-courses" title="Học phần nên ưu tiên và kỹ năng cần tự học" description={result.career ? `Học phần cụ thể cho các kỹ năng của vị trí nghề nghiệp ${result.career.nameVi}: kỹ năng chưa đạt ngưỡng và kỹ năng có thể nâng lên mức Giỏi. Mỗi học phần ghi rõ bạn đã học chưa, điểm hiện tại và đã đủ điều kiện đăng ký chưa.` : "Chọn vị trí nghề nghiệp mục tiêu để nhận gợi ý học phần theo khoảng trống kỹ năng."}>
    {result.career && <>
      <h3 className="scomp-subtitle">Học phần nên học</h3>
      {take.length ? <ol className="scomp-course-list">{take.map((course) => <CourseCard key={course.code} course={course} terms={terms} />)}</ol> : <p className="scomp-meta">Không còn học phần nào cần học thêm cho các kỹ năng chưa đạt của vị trí nghề nghiệp.</p>}
      <h3 className="scomp-subtitle">Học cải thiện</h3>
      {improve.length ? <><p className="scomp-meta">Học phần bạn đã đạt nhưng điểm thấp hơn ngưỡng của kỹ năng mà vị trí nghề nghiệp yêu cầu. Có thể đăng ký học cải thiện theo quy chế của trường.</p><ol className="scomp-course-list">{improve.map((course) => <CourseCard key={course.code} course={course} terms={terms} />)}</ol></> : <p className="scomp-meta">Không có học phần nào cần học cải thiện.</p>}
    </>}
    {plans.length > 0 && <SkillPlans plans={plans} career={result.career?.nameVi ?? null} terms={terms} />}
    {/* Only skills no course of the student's own program is left for: the AI roadmap's practice suggestions on Tổng quan are
        another list (user 2026-10-30: "Tổng quan liệt kê 4 kỹ năng nên tự học, nhưng … Không có kỹ năng nào cần tự học"). */}
    <h3 className="scomp-subtitle">Kỹ năng cần tự học ngoài chương trình</h3>
    {result.selfStudy.length ? <ul className="scomp-selfstudy">{result.selfStudy.map((item) => {
      // Only similar skills with a score (comp-calc-v17; older results also listed skills still to come).
      const related = relatedSkillNames(result, item);
      const tips = aiTips.get(item.skillKey) ?? [];
      const other = item.otherSpecialtyCourses.map((code) => courseNames.get(code) ? `${courseNames.get(code)} (${code})` : code);
      return <li key={item.skillKey}>
        <div className="scomp-course-head"><strong>Kỹ năng: {item.name}</strong><span className={item.isRequired ? "scomp-required" : "scomp-code"}>{item.isRequired ? "Bắt buộc" : "Ưu tiên"}</span></div>
        <p className="scomp-meta">{item.reasonLabel}</p>
        <p className="scomp-meta">{other.length ? `Học phần đo kỹ năng này thuộc chuyên ngành khác, không nằm trong chương trình của bạn: ${other.join(", ")}.` : "Không có học phần nào trong chương trình đào tạo của bạn để đăng ký cho kỹ năng này."}</p>
        {related.length > 0 && <p className="scomp-meta">Kỹ năng gần giống đã đo (tham khảo, không thay thế): {related.join(", ")}</p>}
        {tips.length > 0 && <div className="scomp-ai-tip"><span className="scomp-ai-tag">AI</span><ul>{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul></div>}
      </li>;
    })}</ul> : <p className="scomp-meta">{result.career
      ? "Chương trình của bạn có học phần cho mọi kỹ năng của vị trí nghề nghiệp này, nên không có kỹ năng nào phải tự học ngoài chương trình."
      : "Chọn vị trí nghề nghiệp mục tiêu để biết kỹ năng nào của vị trí đó phải tự học ngoài chương trình."}</p>}
  </Section>;
}

// Sections of the Đánh giá năng lực page: overview, history by term, progress against the plan, graduation check.
import { useMemo, useState } from "react";
import { Icon } from "../common/student-icons";
import { useLiveData } from "../../shared/use-live-data";
import type { AssessmentResult } from "../../shared/competency-assessment-types";
import { choiceLabel, skillName } from "./student-competency-data";
import { groupEvidenceCounts } from "./competency-skills";
import { CONFIDENCE_LABELS, LEVEL_SCALE, levelSentence, levelText } from "./competency-levels";
import { COURSE_STATE_LABELS, fitLevelOf, fitScoreOf, careerSummaryText } from "./competency-career";
import { confidentStrengths, currentImprovements } from "./competency-ai-comment";
import { formatDifference, formatNumber, formatScore } from "./competency-format";
import { historySentence, historyYears, historyTermName } from "./competency-history";
import { nextCourseCount, overallIsPooled, countsFromStudyTerm } from "./competency-calc-versions";
import { termName } from "../../shared/display-format";
import { readGraduation } from "../graduation/student-graduation-api";
import { GRADUATION_API } from "../graduation/student-graduation-data";
import { unresolvedCopy } from "../graduation/student-graduation-standard";
import { verdictHeadline } from "../graduation/student-graduation-conditions";
import type { GraduationEvaluation } from "../graduation/student-graduation-types";
import { LEVEL_TICKS, SKILL_TICKS, LevelBadge, FitBadge, ScoreBar, Section } from "./CompetencyParts";

/* ------------------------------------------------- "Đánh giá năng lực" page */

export function Overview({ result }: { result: AssessmentResult }) {
  const { overall, career } = result;
  const names = (keys: string[]) => keys.map((key) => ({ key, name: skillName(result, key) })).filter((item): item is { key: string; name: string } => Boolean(item.name));
  const strengths = names(confidentStrengths(result)), improvements = names(currentImprovements(result));
  return <Section id="scomp-overview" title="Tổng quan" className="scomp-overview">
    <div className="scomp-overview-grid">
      <div className="scomp-score-card">
        <span className="scomp-kicker">Điểm năng lực tổng</span>
        <p className="scomp-big"><strong>{formatScore(overall.score)}</strong><span>/100</span></p>
        <p className="scomp-score-tags"><LevelBadge level={overall.level} label={overall.levelLabel} />{overall.confidence && <span className="scomp-confidence">{CONFIDENCE_LABELS[overall.confidence]}</span>}</p>
        <p className="scomp-prose">{levelSentence(overall.level)}</p>
        <p className="scomp-meta">Dựa trên {overall.basis.skillsWithEvidence.toLocaleString("vi-VN")}/{overall.basis.applicableSkills.toLocaleString("vi-VN")} kỹ năng có minh chứng từ {overall.basis.evidenceCourses.toLocaleString("vi-VN")} học phần.{overallIsPooled(result.meta.calcVersion)
          ? " Điểm tổng gộp tất cả các kỹ năng đó, tính cùng cách với điểm nhóm."
          : ` Điểm tổng của kết quả này là trung bình của ${overall.groupsWithScore.toLocaleString("vi-VN")} nhóm (cách tính cũ); bấm “Đánh giá lại” để tính theo cách mới, gộp tất cả kỹ năng như điểm nhóm.`}</p>
      </div>
      <div className="scomp-groups">
        <h3>Theo nhóm năng lực</h3>
        <ul>{result.groups.map((group) => { const counts = groupEvidenceCounts(result.skills, group.key); return <li key={group.key}>
          <div className="scomp-group-label"><strong>{group.name}</strong><span>{counts.withEvidence.toLocaleString("vi-VN")}/{counts.total.toLocaleString("vi-VN")} kỹ năng có minh chứng</span></div>
          <ScoreBar score={group.score} level={group.level} ticks={LEVEL_TICKS} />
          <div className="scomp-group-value"><strong>{formatScore(group.score)}</strong><span>{levelText(group.level, group.levelLabel)}</span></div>
        </li>; })}</ul>
        <div className="scomp-axis-row" aria-hidden="true"><span /><div className="scomp-axis">{SKILL_TICKS.map((tick) => <span key={tick} style={{ left: `${tick}%` }}>{formatNumber(tick)}</span>)}</div><span /></div>
      </div>
      <div className="scomp-fit-tile">
        <span className="scomp-kicker">Mức phù hợp với vị trí nghề nghiệp</span>
        {career ? <>
          <p className="scomp-score-tags">{fitLevelOf(career) !== "insufficient_data" && <strong className="scomp-fit-label">{formatScore(fitScoreOf(career.requirements))}<small>/100</small></strong>}<FitBadge level={fitLevelOf(career)} /></p>
          <p>{career.nameVi}</p>
          <p className="scomp-meta">{careerSummaryText(career)}</p>
          <a className="sw-text-link" href="#skill-gap">Xem Khoảng trống kỹ năng <Icon name="arrow" /></a>
        </> : <>
          <strong className="scomp-fit-label">Chưa chọn vị trí nghề nghiệp</strong>
          <p className="scomp-meta">Chọn vị trí nghề nghiệp mục tiêu để biết kỹ năng nào cần bổ sung.</p>
          <a className="sw-text-link" href="#career">Chọn vị trí nghề nghiệp mục tiêu <Icon name="arrow" /></a>
        </>}
      </div>
    </div>
    {(strengths.length > 0 || improvements.length > 0) && <div className="scomp-chips">
      {strengths.length > 0 && <div><span className="scomp-chip-title">Điểm mạnh</span><ul>{strengths.map((item) => <li key={item.key} className="scomp-chip">{item.name}</li>)}</ul></div>}
      {improvements.length > 0 && <div><span className="scomp-chip-title">Cần củng cố</span><ul>{improvements.map((item) => <li key={item.key} className="scomp-chip scomp-chip-soft">{item.name}</li>)}</ul></div>}
    </div>}
    <details className="scomp-legend"><summary>Thang mức năng lực</summary>
      <ul>{LEVEL_SCALE.map((item) => <li key={item.code}><LevelBadge level={item.code} label={item.label} /><span className="scomp-legend-range">{item.range}</span><span>{item.text}</span></li>)}</ul>
      <p className="scomp-meta">Cùng ngưỡng với xếp loại học lực trên bảng điểm (điểm hệ 4 × 25): 3,6 → 90 · 3,2 → 80 · 2,5 → 62,5 · 2,0 → 50.</p>
    </details>
  </Section>;
}

/** STU-COMP-07: the competency at the end of each graded term, grouped by school year. */
export function HistorySection({ result }: { result: AssessmentResult }) {
  const history = result.history;
  const years = useMemo(() => historyYears(history ?? []), [history]);
  const sentence = history ? historySentence(history) : null;
  const columns = 5 + result.groups.length;
  return <Section id="scomp-history" title="Theo dõi năng lực theo học kỳ" description="Điểm năng lực tính lũy kế đến cuối mỗi học kỳ, chỉ từ các học phần đã có kết quả đến học kỳ đó, theo cùng cách tính và trọng số hiện hành. Nhờ đó bạn thấy năng lực của mình thay đổi thế nào qua từng năm học.">
    {!history ? <p className="scomp-meta">Kết quả này được tính trước khi có phần theo dõi theo học kỳ. Bấm “Đánh giá lại” để xem năng lực của bạn qua từng năm, từng học kỳ.</p>
      : !history.length ? <p className="scomp-meta">Bảng điểm chưa có học kỳ nào có điểm nên chưa theo dõi được.</p> : <>
        {sentence && <p className="scomp-prose">{sentence}</p>}
        <div className="scomp-table-scroll" tabIndex={0} role="region" aria-labelledby="scomp-history-caption">
          <table className="scomp-table scomp-history-table">
            <caption id="scomp-history-caption">Điểm năng lực tổng và điểm từng nhóm năng lực ở cuối mỗi học kỳ (thang 100)</caption>
            <thead><tr>
              <th scope="col">Học kỳ</th>
              <th scope="col" className="scomp-num">Học phần có kết quả</th>
              <th scope="col">Điểm năng lực tổng</th>
              <th scope="col">Mức</th>
              {result.groups.map((group) => <th key={group.key} scope="col" className="scomp-num">{group.name}</th>)}
              <th scope="col" className="scomp-num">Thay đổi</th>
            </tr></thead>
            {years.map((year) => <tbody key={year.schoolYear}>
              <tr className="scomp-year-row"><th colSpan={columns} scope="rowgroup">Năm học {year.schoolYear}<span>Cuối năm: {formatScore(year.end.overall.score)} · {levelText(year.end.overall.level, year.end.overall.levelLabel)}</span></th></tr>
              {year.rows.map((row) => <tr key={row.term} className={row.latest ? "scomp-history-latest" : undefined}>
                <th scope="row">{historyTermName(row)}{row.latest && <span className="scomp-career-tag">Mới nhất</span>}</th>
                <td className="scomp-num">{row.gradedCourses.toLocaleString("vi-VN")}</td>
                <td><span className="scomp-bullet"><ScoreBar score={row.overall.score} level={row.overall.level} ticks={LEVEL_TICKS} /><strong>{formatScore(row.overall.score)}</strong></span></td>
                <td><LevelBadge level={row.overall.level} label={row.overall.levelLabel} /></td>
                {result.groups.map((group) => { const value = row.groups.find((item) => item.key === group.key); return <td key={group.key} className="scomp-num">
                  {value && value.score !== null ? <><strong>{formatScore(value.score)}</strong><small>{levelText(value.level, value.levelLabel)}</small></> : <span className="scomp-zero">—</span>}
                </td>; })}
                <td className="scomp-num">{row.change === null ? <span className="scomp-zero">—</span>
                  : <span className={row.change > 0 ? "sg-status-pass" : row.change < 0 ? "sg-status-unknown" : "scomp-zero"}>{formatDifference(row.change)}</span>}</td>
              </tr>)}
            </tbody>)}
          </table>
        </div>
        <p className="scomp-meta">Điểm của học kỳ trước không thay đổi khi bạn học lại sau đó: mỗi dòng chỉ dùng kết quả có đến học kỳ đó. Học kỳ đang học chưa có điểm nên chưa có trong bảng.</p>
      </>}
  </Section>;
}

/**
 * A plan choice as the student reads it: "Chọn 1 trong 3 môn sau" over the options listed (choiceLabel, comp-calc-v17; results
 * stored before kept the plan's "Chọn1 trong 3" or "trong 4" over 3 options). A credit choice's label is the engine's own.
 */
const planChoiceLabel = (entry: { label: string; unit: "course" | "credit"; required: number; options: readonly unknown[] }) =>
  entry.unit === "course" ? choiceLabel(entry.label, entry.required, entry.options.length) : entry.label;

export function ProgressSection({ result }: { result: AssessmentResult }) {
  const progress = result.progress;
  const late = (progress?.lateCount ?? 0) > 0;
  // Late is amber, not red: red is kept for a course not passed (user 2026-10-30: "Màu đỏ nên để dành cho Chưa đạt").
  return <Section id="scomp-progress" title="Tiến độ so với kế hoạch đào tạo">
    {!progress ? <p className="scomp-meta">Chưa xác định được kế hoạch đào tạo áp dụng cho bạn nên chưa so sánh được tiến độ.</p> : <>
      <p className={`scomp-plan-status ${late ? "scomp-plan-late" : "scomp-plan-ok"}`}>
        <span aria-hidden="true">{late ? "!" : "✓"}</span>
        <span>{late ? `Chậm so với kế hoạch: ${progress.lateCount.toLocaleString("vi-VN")} học phần · ${formatNumber(progress.lateCredits)} TC chưa hoàn thành đúng học kỳ dự kiến.` : "Đúng kế hoạch: bạn đã hoàn thành mọi học phần theo kế hoạch đào tạo đến học kỳ hiện tại."}</span>
      </p>
      {!countsFromStudyTerm(result.meta.calcVersion) && result.transcript.inProgress > 0 && <p className="scomp-meta">Kết quả này được tính khi hệ thống còn lấy học kỳ có điểm gần nhất làm học kỳ hiện tại, nên học kỳ bạn đang học bị ghi là học kỳ tới. Bấm “Đánh giá lại” để cập nhật.</p>}
      <dl className="sg-stats scomp-stats">
        <div><dt>Học kỳ hiện tại (suy từ bảng điểm)</dt><dd>{progress.currentTerm ? termName(progress.currentTerm) : "—"}</dd></div>
        <div><dt>Chậm so với kế hoạch</dt><dd className={late ? "sg-status-unknown" : "sg-status-pass"}>{progress.lateCount.toLocaleString("vi-VN")} <small>học phần · {formatNumber(progress.lateCredits)} TC</small></dd></div>
        {/* "Học kỳ tới" here is the Kế hoạch đào tạo's; Tổng quan's comes from Lộ trình AI (user 2026-10-30: name them apart). */}
        <div><dt>Học kỳ tới theo Kế hoạch đào tạo{progress.nextTerm ? ` (${termName(progress.nextTerm)})` : ""}</dt><dd>{nextCourseCount(progress, result.meta.calcVersion).toLocaleString("vi-VN")} <small>học phần · {formatNumber(progress.nextCredits)} TC</small></dd></div>
      </dl>
      <div className="scomp-two-columns">
        <div><h3 className={`scomp-subtitle ${late ? "sg-status-unknown" : "sg-status-pass"}`}>{late ? "Chậm so với kế hoạch" : "Đúng kế hoạch"}</h3>{progress.late.length ? <ul className="scomp-plan-list scomp-plan-list-late">{progress.late.map((entry, index) => <li key={index}>
          {entry.kind === "course" ? <><strong>{entry.name}</strong> <span className="scomp-code">{entry.code}</span><small>{formatNumber(entry.credits)} TC · kế hoạch {termName(entry.termCode)} · {COURSE_STATE_LABELS[entry.state]}</small></>
            : entry.kind === "choice" ? <><strong>{planChoiceLabel(entry)}</strong><small>Còn thiếu {entry.missing.toLocaleString("vi-VN")} {entry.unit === "course" ? "học phần" : "TC"} · kế hoạch {termName(entry.termCode)}</small><small>Lựa chọn: {entry.options.map((option) => option.name).join(", ")}</small></>
              : <><strong>{entry.label}</strong><small>Đã đạt {entry.passed}/{entry.required} · kế hoạch {termName(entry.termCode)}</small></>}
        </li>)}</ul> : <p className="scomp-meta sg-status-pass">Bạn đang theo đúng kế hoạch đào tạo.</p>}</div>
        <div><h3 className="scomp-subtitle">Học kỳ tới theo Kế hoạch đào tạo</h3>{progress.next.length ? <ul className="scomp-plan-list">{progress.next.map((entry, index) => <li key={index}>
          {entry.kind === "course" ? <><strong>{entry.name}</strong> <span className="scomp-code">{entry.code}</span><small>{formatNumber(entry.credits)} TC</small></>
            : entry.kind === "choice" ? <><strong>{planChoiceLabel(entry)}</strong><small>Chọn {entry.remaining.toLocaleString("vi-VN")} {entry.unit === "course" ? "học phần" : "TC"} trong: {entry.options.map((option) => option.name).join(", ")}</small></>
              : <><strong>{entry.label}</strong><small>Đã đạt {entry.passed}/{entry.required}</small></>}
        </li>)}</ul> : <p className="scomp-meta">Kế hoạch đào tạo chưa có học phần nào cho học kỳ tới.</p>}</div>
      </div>
      {progress.informationalSections.length > 0 && <details className="scomp-legend"><summary>Mục chỉ để tham khảo, không tính là chậm ({progress.informationalSections.length})</summary><ul>{progress.informationalSections.map((section, index) => <li key={index}><strong>{choiceLabel(section.label)}</strong> · {termName(section.termCode)}<span>{section.options.map((option) => option.name).join(", ")}</span></li>)}</ul></details>}
    </>}
  </Section>;
}

/** Only the verdict and the way to the graduation page; the criteria and what to do live there (user, 2026-10-17). */
function GraduationVerdict({ evaluation }: { evaluation: GraduationEvaluation }) {
  const verdict = verdictHeadline(evaluation);
  return <div className={`scomp-grad-verdict scomp-grad-${verdict.tone}`}>
    <p><span className="scomp-grad-glyph" aria-hidden="true">{verdict.glyph}</span><span>{verdict.text}</span></p>
    <a className="sw-outline scomp-grad-detail" href="#graduation">Xem chi tiết <Icon name="arrow" /></a>
  </div>;
}

/**
 * The graduation check of the graduation page (GET /api/student/graduation, computed on the server
 * when the page opens), never the copy stored with the assessment: both screens show the same
 * criteria, numbers, order and reasons.
 */
export function GraduationSection() {
  const [revision, setRevision] = useState(0);
  const live = useLiveData(GRADUATION_API, revision, readGraduation);
  const data = live.data;
  const unresolved = data && !data.standard ? unresolvedCopy(data) : null;
  return <Section id="scomp-graduation" title="Xét tốt nghiệp (tham khảo)">
    {!data ? live.loading ? <p className="scomp-meta">Đang tải kết quả xét tốt nghiệp…</p>
      : <div className="sr-error" role="alert">{live.error ?? "Chưa tải được kết quả xét tốt nghiệp."}<button type="button" onClick={() => setRevision((value) => value + 1)}>Thử lại</button></div>
      : unresolved ? <div className="scomp-grad-unresolved"><strong>{unresolved.title}</strong><p className="scomp-meta">{unresolved.text}</p>{unresolved.action && <a className="sw-outline" href={unresolved.action.href}>{unresolved.action.label}</a>}</div>
        : !data.evaluation ? <p className="scomp-meta">Chưa có bảng điểm để đối chiếu. <a className="sw-text-link" href="#profile">Import bảng điểm</a></p>
          : <GraduationVerdict evaluation={data.evaluation} />}
  </Section>;
}

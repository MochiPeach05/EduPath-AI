// The skills section of Đánh giá năng lực: the level chart and the skill table with its filters.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AssessmentResult, SkillResult } from "../../shared/competency-assessment-types";
import { isOverdue, nextTermOf, overdueText, plannedCourseNote, studyTermOf } from "./student-competency-data";
import {
  CHART_LEVELS, EMPTY_SKILL_FILTERS, LEVEL_COLUMNS, bucketSkills, chartLevelLabel, filterSkills, levelChart, noCreditSkill, levelSummary, skillGroupKeys, type ChartLevel,
  type LevelBar, type LevelSegment, type SkillFilters,
} from "./competency-skills";
import { CONFIDENCE_LABELS, LEVEL_LABELS, LEVEL_SCALE, UNSCORED_STATES, displayLevel } from "./competency-levels";
import { COURSE_STATE_LABELS, scoreSources, scoreSourcesText } from "./competency-career";
import { formatNumber, formatPercent, formatScore, upcomingText } from "./competency-format";
import { termName } from "../../shared/display-format";
import { SKILL_TICKS, LevelBadge, Section, type Terms } from "./CompetencyParts";

const scrollToSection = (id: string) => {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  target.focus({ preventScroll: true });
};

const LEVEL_COLUMN_LABELS: Record<(typeof LEVEL_COLUMNS)[number], string> = { ...LEVEL_LABELS, upcoming: "Sắp học", not_studied: "Chưa học", no_score: "Chưa có điểm", exempt: "Miễn/công nhận" };

const CHART_TIP_SKILLS = 5;
const CHART_RANGES: Partial<Record<ChartLevel, string>> = Object.fromEntries(LEVEL_SCALE.map((level) => [level.code, level.range]));
/** What the tooltip says about the level itself, after the count. */
function segmentNote(segment: LevelSegment): string {
  if (segment.level === "upcoming") return "Đang học hoặc sẽ học học phần đo các kỹ năng này ở học kỳ sau — không phải điểm yếu";
  if (segment.level === "not_studied") return "Học phần đo các kỹ năng này đã qua học kỳ trong kế hoạch mà bạn chưa học, hoặc không có trong kế hoạch";
  if (segment.level === "no_score") return "Đã học học phần liên quan nhưng bảng điểm chưa có điểm số, nên chưa đánh giá được";
  if (segment.level === "exempt") return "Học phần được miễn hoặc công nhận nên không có điểm";
  return `Điểm kỹ năng ${CHART_RANGES[segment.level] ?? ""}`;
}
/** The tooltip box opens toward the middle of the plot so it never leaves the card. */
const tipSide = (segment: LevelSegment) => (segment.start + segment.end) / 2 < 0.35 ? "start" : (segment.start + segment.end) / 2 > 0.65 ? "end" : "middle";
/**
 * Opens the tooltip below the mark when there is no room above it (under the sticky header, and under the strip stuck
 * below it when staff work in the student's page, advisor-view.css) and more room below.
 */
function placeTip(button: HTMLElement) {
  const tip = button.querySelector<HTMLElement>(".scomp-tip");
  if (!tip) return;
  const bar = button.getBoundingClientRect(), height = tip.getBoundingClientRect().height;
  const top = (document.querySelector(".sw-advisor-banner") ?? document.querySelector(".sw-topbar"))?.getBoundingClientRect().bottom ?? 0;
  const above = bar.top - top, below = window.innerHeight - bar.bottom;
  button.dataset.tip = above < height + 12 && below > above ? "below" : "above";
}

/** A segment is never narrower than this (px), so one skill can still be pointed at and tapped (2026-10-25: 4 px at 500 px wide). */
const CHART_MIN_SEGMENT = 14;
function ChartSegment({ bar, segment, last, scaleWidth, onSelect }: { bar: LevelBar; segment: LevelSegment; last: boolean; scaleWidth: number; onSelect: () => void }) {
  // The count rides inside the segment only when it fits with padding; otherwise the tooltip and the table carry it.
  const fits = scaleWidth > 0 && (segment.end - segment.start) * scaleWidth - 2 >= String(segment.count).length * 8 + 12;
  const rest = segment.count - CHART_TIP_SKILLS;
  // Width by count (flex-grow) within the bar, at least CHART_MIN_SEGMENT: the count, the tooltip and the table stay exact.
  return <button type="button" className={`scomp-chart-seg scomp-chart-${segment.level}${last ? " is-last" : ""}`}
    style={{ flexGrow: segment.count }}
    aria-label={`${bar.name}: ${segment.count} kỹ năng ${segment.label}, ${formatPercent(segment.share)} số kỹ năng của nhóm. Bấm để xem các kỹ năng này.`} onClick={onSelect}
    onPointerEnter={(event) => placeTip(event.currentTarget)} onFocus={(event) => placeTip(event.currentTarget)}>
    <span className="scomp-chart-fill" aria-hidden="true">{fits && <span className="scomp-chart-value">{segment.count.toLocaleString("vi-VN")}</span>}</span>
    <span className={`scomp-tip scomp-chart-tip scomp-chart-tip-${tipSide(segment)}`} aria-hidden="true">
      <span className="scomp-tip-head"><i className={`scomp-chart-key scomp-chart-${segment.level}`} /><strong>{segment.count.toLocaleString("vi-VN")} kỹ năng</strong><span>{segment.label}</span></span>
      <span>{bar.name} · {formatPercent(segment.share)} số kỹ năng của nhóm</span>
      <span>{segmentNote(segment)}</span>
      <span className="scomp-tip-list">{segment.skills.slice(0, CHART_TIP_SKILLS).map((skill) => <span key={skill.key}><span>{skill.name}</span>{skill.score !== null && <b>{formatScore(skill.score)}</b>}</span>)}
        {rest > 0 && <span className="scomp-tip-more">và {rest.toLocaleString("vi-VN")} kỹ năng khác</span>}</span>
      <span className="scomp-tip-hint">Bấm để xem danh sách</span>
    </span>
  </button>;
}

/** "Bảng phân tích mức độ thành thạo" as one stacked bar per group on a shared count axis (user, 2026-10-17). */
function LevelChart({ result, onSelect }: { result: AssessmentResult; onSelect: (group: string, level: ChartLevel) => void }) {
  const { axis, bars } = useMemo(() => levelChart(result), [result]);
  // "Chưa có điểm" and exempt are rare: in the legend only when a bar has them.
  const levels = CHART_LEVELS.filter((level) => (level !== "exempt" && level !== "no_score" && level !== "not_studied") || bars.some((bar) => bar.segments.some((segment) => segment.level === level)));
  const scaleRef = useRef<HTMLDivElement>(null);
  const [scaleWidth, setScaleWidth] = useState(0);
  useLayoutEffect(() => {
    const element = scaleRef.current;
    if (!element) return;
    setScaleWidth(element.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setScaleWidth(entry.contentRect.width); });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const grid = <span className="scomp-chart-grid" aria-hidden="true">{axis.ticks.map((tick) => <i key={tick} style={{ left: `${(tick / axis.max) * 100}%` }} />)}</span>;
  return <figure className="scomp-chart" aria-labelledby="scomp-chart-caption">
    <figcaption id="scomp-chart-caption" className="scomp-meta">Số kỹ năng ở từng mức trong mỗi nhóm. Di chuột vào một đoạn để xem chi tiết, bấm để xem đúng các kỹ năng đó.</figcaption>
    <ul className="scomp-chart-legend" aria-label="Chú thích màu">{levels.map((level) => <li key={level}><i className={`scomp-chart-key scomp-chart-${level}`} aria-hidden="true" />{chartLevelLabel(level)}</li>)}</ul>
    <div className="scomp-chart-rows">
      {bars.map((bar) => <div key={bar.key} className="scomp-chart-row">
        <div className="scomp-chart-label"><strong>{bar.name}</strong><span><LevelBadge level={bar.level} label={bar.levelLabel} />{bar.score !== null && <span>Điểm nhóm {formatScore(bar.score)}</span>}</span></div>
        <div className="scomp-chart-scale">
          {grid}
          <div className="scomp-chart-bar" style={{ width: `${(bar.total / axis.max) * 100}%`, minWidth: `${bar.segments.length * CHART_MIN_SEGMENT}px` }}>
            {bar.segments.map((segment, index) => <ChartSegment key={segment.level} bar={bar} segment={segment} last={index === bar.segments.length - 1} scaleWidth={scaleWidth} onSelect={() => onSelect(bar.key, segment.level)} />)}
            <span className="scomp-chart-total">{bar.total.toLocaleString("vi-VN")} kỹ năng</span>
          </div>
        </div>
      </div>)}
      <div className="scomp-chart-row scomp-chart-axis" aria-hidden="true">
        <span />
        <div className="scomp-chart-scale" ref={scaleRef}>{axis.ticks.map((tick) => <span key={tick} style={{ left: `${(tick / axis.max) * 100}%` }}>{tick.toLocaleString("vi-VN")}</span>)}</div>
      </div>
      <div className="scomp-chart-row scomp-chart-unit" aria-hidden="true"><span /><p>Số kỹ năng</p></div>
    </div>
  </figure>;
}

export function SkillsSection({ result }: { result: AssessmentResult }) {
  const [filters, setFilters] = useState<SkillFilters>(EMPTY_SKILL_FILTERS);
  const filtered = useMemo(() => filterSkills(result.skills, filters), [result.skills, filters]);
  const buckets = useMemo(() => bucketSkills(result, filtered, filters.group), [result, filtered, filters.group]);
  const summary = useMemo(() => levelSummary(result), [result]);
  const defaultOpen = (id: string) => result.groups.some((group) => group.key === id);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const isOpen = (id: string) => expanded[id] ?? defaultOpen(id);
  const allOpen = buckets.length > 0 && buckets.every((bucket) => isOpen(bucket.id));
  const courses = useMemo(() => new Map(result.courses.map((course) => [course.code, course])), [result.courses]);
  const groups = useMemo(() => new Map(result.groups.map((group) => [group.key, group])), [result.groups]);
  const terms: Terms = { study: studyTermOf(result), next: nextTermOf(result) };
  const set = (patch: Partial<SkillFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const filtering = (Object.keys(EMPTY_SKILL_FILTERS) as (keyof SkillFilters)[]).some((key) => filters[key] !== EMPTY_SKILL_FILTERS[key]);
  // A segment of the chart (or a count in its table view) filters the list below to exactly those skills.
  const show = (group: string, level: string) => {
    setFilters({ ...EMPTY_SKILL_FILTERS, group, level });
    setExpanded((current) => ({ ...current, [level === "upcoming" || level === "not_studied" || level === "no_score" ? level : group]: true }));
    scrollToSection("scomp-skill-list");
  };
  return <Section id="scomp-skills" title="Bảng phân tích mức độ thành thạo theo nhóm năng lực" description={`${result.skills.length.toLocaleString("vi-VN")} kỹ năng, chia theo nhóm. Mỗi kỹ năng được chấm theo thang 0–100 từ điểm các học phần minh chứng, theo trọng số học phần do Khoa cấu hình, rồi xếp vào một mức thành thạo.`}>
    <div className="scomp-value">
      <h3>Kết quả này cho biết gì?</h3>
      <ul>
        <li><strong>Xuất sắc, Giỏi, Khá:</strong> kỹ năng bạn đã nắm chắc qua các học phần đã học; có thể ghi vào hồ sơ xin việc và dùng ngay trong dự án.</li>
        <li><strong>Trung bình, Yếu:</strong> kỹ năng nên ôn lại hoặc học cải thiện; học phần cụ thể cho từng kỹ năng có ở trang <a className="sw-text-link" href="#skill-gap">Khoảng trống kỹ năng</a>.</li>
        <li><strong>Sắp học:</strong> bạn đang học hoặc chưa học tới học phần đo kỹ năng đó — không phải điểm yếu.</li>
        <li><strong>Chưa học:</strong> học phần đo kỹ năng đó đã qua học kỳ trong kế hoạch mà bạn chưa học, hoặc không có trong kế hoạch; hãy đăng ký ở học kỳ tới.</li>
        <li><strong>Chưa có điểm:</strong> bạn đã học học phần liên quan nhưng bảng điểm chưa có điểm số, nên chưa đánh giá được.</li>
        <li><strong>Độ tin cậy:</strong> cho biết kết quả dựa trên bao nhiêu minh chứng; độ tin cậy thấp nghĩa là mới có ít học phần đo kỹ năng này.</li>
      </ul>
    </div>
    <LevelChart result={result} onSelect={show} />
    <details className="scomp-legend scomp-chart-table"><summary>Xem dạng bảng</summary><div className="scomp-table-scroll" tabIndex={0} role="region" aria-labelledby="scomp-level-caption">
      <table className="scomp-table scomp-level-table">
        <caption id="scomp-level-caption">Số kỹ năng ở từng mức thành thạo trong mỗi nhóm. Bấm vào một con số để xem đúng các kỹ năng đó.</caption>
        <thead><tr><th scope="col">Nhóm năng lực</th><th scope="col" className="scomp-num">Điểm nhóm</th><th scope="col">Mức của nhóm</th>{LEVEL_COLUMNS.map((level) => <th key={level} scope="col" className="scomp-num">{LEVEL_COLUMN_LABELS[level]}</th>)}</tr></thead>
        <tbody>{summary.map((row) => <tr key={row.key}>
          <th scope="row">{row.name}<small>{row.total.toLocaleString("vi-VN")} kỹ năng</small></th>
          <td className="scomp-num"><strong>{formatScore(row.score)}</strong></td>
          <td><LevelBadge level={row.level} label={row.levelLabel} /></td>
          {LEVEL_COLUMNS.map((level) => <td key={level} className="scomp-num">{row.counts[level] > 0
            ? <button type="button" className="scomp-count-button" aria-label={`${row.counts[level]} kỹ năng ${LEVEL_COLUMN_LABELS[level]} trong nhóm ${row.name}`} onClick={() => show(row.key, level)}>{row.counts[level].toLocaleString("vi-VN")}</button>
            : <span className="scomp-zero">0</span>}</td>)}
        </tr>)}</tbody>
      </table>
    </div></details>
    <div className="scomp-filters" id="scomp-skill-list" tabIndex={-1}>
      <label>Nhóm<select value={filters.group} onChange={(event) => set({ group: event.target.value })}><option value="">Tất cả nhóm</option>{result.groups.map((group) => <option key={group.key} value={group.key}>{group.name}</option>)}</select></label>
      <label>Mức<select value={filters.level} onChange={(event) => set({ level: event.target.value })}><option value="">Tất cả mức</option>{[...LEVEL_SCALE, ...UNSCORED_STATES].map((level) => <option key={level.code} value={level.code}>{level.label}</option>)}</select></label>
      <label>Độ tin cậy<select value={filters.confidence} onChange={(event) => set({ confidence: event.target.value })}><option value="">Tất cả</option><option value="high">Cao</option><option value="medium">Trung bình</option><option value="low">Thấp</option></select></label>
      <label className="scomp-search">Tìm kỹ năng<input type="search" value={filters.search} onChange={(event) => set({ search: event.target.value })} placeholder="Tên kỹ năng hoặc mã học phần…" /></label>
      <label className="scomp-toggle"><input type="checkbox" checked={filters.careerOnly} onChange={(event) => set({ careerOnly: event.target.checked })} />Chỉ kỹ năng của vị trí nghề nghiệp</label>
      <label className="scomp-toggle"><input type="checkbox" checked={filters.needsWork} onChange={(event) => set({ needsWork: event.target.checked })} />Chỉ kỹ năng cần củng cố</label>
      <button type="button" className="sr-secondary" onClick={() => setExpanded(Object.fromEntries(buckets.map((bucket) => [bucket.id, !allOpen])))}>{allOpen ? "Thu gọn tất cả" : "Mở rộng tất cả"}</button>
    </div>
    <p className="scomp-meta">Mỗi thanh là điểm của một kỹ năng trên thang 0–100; vạch 50 · 62,5 · 80 · 90 là ngưỡng Trung bình, Khá, Giỏi và Xuất sắc. Di chuột vào một dòng để xem chi tiết, bấm để xem học phần minh chứng.</p>
    <p className="scomp-meta" aria-live="polite">{filtered.length.toLocaleString("vi-VN")} kỹ năng phù hợp bộ lọc{filtering && <> · <button type="button" className="scomp-link-button" onClick={() => setFilters(EMPTY_SKILL_FILTERS)}>Xem tất cả kỹ năng</button></>}</p>
    {buckets.map((bucket) => { const group = groups.get(bucket.id); return <details key={bucket.id} className="scomp-bucket" open={isOpen(bucket.id)} onToggle={(event) => { const open = event.currentTarget.open; if (open !== isOpen(bucket.id)) setExpanded((current) => ({ ...current, [bucket.id]: open })); }}>
      <summary><strong>{bucket.title} ({bucket.skills.length.toLocaleString("vi-VN")})</strong>{group && group.score !== null && <span>Điểm nhóm {formatScore(group.score)} · {group.levelLabel}</span>}{bucket.note && <span>{bucket.note}</span>}</summary>
      {bucket.skills.some((skill) => skill.score !== null) && <div className="scomp-skill-axis" aria-hidden="true"><span /><span>Kỹ năng</span>
        <span className="scomp-skill-track">{SKILL_TICKS.map((tick) => <span key={tick} style={{ left: `${tick}%` }}>{formatNumber(tick)}</span>)}</span></div>}
      <ul className="scomp-skill-list">{bucket.skills.map((skill) => <SkillRow key={skill.key} skill={skill} courses={courses} groups={groups} terms={terms} />)}</ul>
    </details>; })}
    {!buckets.length && <p className="sw-empty">Không có kỹ năng nào phù hợp bộ lọc.</p>}
  </Section>;
}

type CourseFact = AssessmentResult["courses"][number];
type EvidenceRow = SkillResult["evidenceCourses"][number];
const ROLE_NOTES: Partial<Record<EvidenceRow["role"], string>> = { not_chosen: "Học phần tự chọn bạn không chọn", in_progress: "Đang học", exempt: "Miễn/công nhận", studied: "Đã học" };
/** An evidence course without a score: a planned one is "Sắp học · <term>" when its term is ahead, else "Chưa học" (like the skill). */
const roleNote = (row: EvidenceRow, course: CourseFact | undefined, terms: Terms) =>
  row.role === "planned" ? plannedCourseNote(course?.plannedTerm ?? null, terms.study) : ROLE_NOTES[row.role];
/** The "Học kỳ" of an evidence course: its attempt, else its planned term, said as passed when it is (2026-10-25 audit: "Dự kiến HK213"). */
function evidenceTerm(row: EvidenceRow, course: CourseFact | undefined, terms: Terms): string {
  if (course?.term) return termName(course.term);
  if (row.role === "not_chosen" || !course?.plannedTerm) return "—";
  return isOverdue({ term: course.plannedTerm, state: course.state }, terms.study) ? overdueText(course.plannedTerm, terms.next) : `Dự kiến ${termName(course.plannedTerm)}`;
}
const TIP_COURSES = 3;
const courseScore = (course: CourseFact | undefined) => course?.score10 === null || course?.score10 === undefined
  ? (course?.letter ?? "—") : `${formatNumber(course.score10)}${course.letter ? ` · ${course.letter}` : ""}`;
/** Said in place of a bar when the skill has no score. */
function noScoreText(skill: SkillResult): string {
  // A course without credits (K27/K28 GDTC/GDQP before comp-calc-v17) is a condition, not outside the student's choices.
  if (noCreditSkill(skill)) return "Học phần không tính tín chỉ";
  if (skill.status === "not_applicable") return "Ngoài lựa chọn học phần của bạn";
  if (skill.level === "exempt") return "Miễn/công nhận, không có điểm";
  const level = displayLevel(skill);
  if (level === "no_score") return "Chưa có điểm";
  if (level === "not_studied") return "Chưa học";
  return upcomingText(skill.upcomingTerm);
}

function SkillRow({ skill, courses, groups, terms }: { skill: SkillResult; courses: Map<string, CourseFact>; groups: Map<string, AssessmentResult["groups"][number]>; terms: Terms }) {
  // A skill in several groups is listed under each one; its details name them all (2026-10-22).
  const groupNames = skillGroupKeys(skill).map((key) => groups.get(key)?.name).filter((name): name is string => Boolean(name));
  const score = skill.score === null ? null : Math.max(0, Math.min(100, skill.score));
  // Coverage counts only the student's own path (electives chosen, own specialty); say so when other courses are listed (v14).
  const ownPathOnly = skill.evidenceCourses.some((row) => row.role === "not_chosen") || skill.otherSpecialtyCourses.length > 0;
  const facts = `${skill.confidence ? CONFIDENCE_LABELS[skill.confidence] : "Chưa xác định độ tin cậy"} · độ phủ ${formatPercent(skill.coverage)}${ownPathOnly ? " (chỉ tính học phần trong lựa chọn của bạn)" : ""}`;
  const moreCourses = skill.evidenceCourses.length - TIP_COURSES;
  // The courses the score comes from, beside it: many skills share one course and so one score (user 2026-10-30: "68" everywhere).
  const sources = skill.score !== null ? scoreSourcesText(scoreSources(skill, courses)) : "";
  return <li><details className="scomp-skill">
    <summary onPointerEnter={(event) => placeTip(event.currentTarget)} onFocus={(event) => placeTip(event.currentTarget)}>
      <span className="scomp-skill-name">{skill.name}{skill.careerSkill && <span className="scomp-career-tag">Vị trí nghề nghiệp mục tiêu</span>}{sources && <small className="scomp-skill-from" title={sources}>{sources}</small>}</span>
      <span className="scomp-skill-track">
        <span className="scomp-skill-grid" aria-hidden="true">{SKILL_TICKS.map((tick) => <i key={tick} style={{ left: `${tick}%` }} />)}</span>
        {score !== null ? <>
          <span className={`scomp-skill-bar scomp-chart-${skill.level}`} style={{ width: `${score}%` }} aria-hidden="true" />
          <span className="scomp-skill-score" style={{ left: `calc(${score}% + 6px)` }}>{formatScore(skill.score)}</span>
        </> : <span className="scomp-skill-none">{noScoreText(skill)}</span>}
        <span className="sr-only">{skill.score !== null ? `${skill.levelLabel} · ` : ""}{facts}</span>
        <span className="scomp-tip scomp-skill-tip" aria-hidden="true">
          <span className="scomp-tip-head"><i className={`scomp-chart-key scomp-chart-${displayLevel(skill) ?? skill.level}`} /><strong>{skill.score !== null ? `${formatScore(skill.score)} điểm` : noScoreText(skill)}</strong>{skill.score !== null && <span>{skill.levelLabel}</span>}</span>
          <span>{skill.name}{skill.careerSkill ? " · kỹ năng của vị trí nghề nghiệp mục tiêu" : ""}</span>
          <span>{facts}</span>
          {skill.evidenceCourses.length > 0 && <span className="scomp-tip-list">{skill.evidenceCourses.slice(0, TIP_COURSES).map((row) => { const course = courses.get(row.code); const note = row.role !== "score" ? roleNote(row, course, terms) : undefined; return <span key={row.code}>
            <span>{course?.name ?? row.code} ({row.code})</span><b>{note ?? courseScore(course)}</b></span>; })}
            {moreCourses > 0 && <span className="scomp-tip-more">và {moreCourses.toLocaleString("vi-VN")} học phần khác</span>}</span>}
          <span className="scomp-tip-hint">Bấm để xem học phần minh chứng</span>
        </span>
      </span>
    </summary>
    <div className="scomp-skill-body">
      <p className="scomp-meta">{skill.score !== null ? `${formatScore(skill.score)} điểm · ${skill.levelLabel}` : noScoreText(skill)} · {facts}</p>
      {groupNames.length > 1 && <p className="scomp-meta">Thuộc các nhóm năng lực: {groupNames.join(", ")}. Điểm kỹ năng được tính vào từng nhóm.</p>}
      {skill.scope && <p className="scomp-prose"><strong>Phạm vi: </strong>{skill.scope}</p>}
      {skill.status === "not_applicable" && <p className="scomp-meta">{skill.notApplicableReason === "other_specialty" ? "Kỹ năng này chỉ có trong học phần của chuyên ngành khác." : skill.notApplicableReason === "elective_not_chosen" ? "Kỹ năng này nằm trong nhóm tự chọn bạn đã chọn đủ bằng học phần khác." : "Học phần đo kỹ năng này không có tín chỉ."}</p>}
      {/* No table of headers only when no course of the student's own path measures the skill (2026-10-25 audit). */}
      {skill.evidenceCourses.length > 0 && <div className="scomp-table-scroll" tabIndex={0} role="region" aria-label={`Học phần minh chứng của ${skill.name}`}>
        <table className="scomp-table scomp-evidence">
          <caption>Học phần minh chứng của {skill.name}</caption>
          <thead><tr><th scope="col">Mã</th><th scope="col">Tên học phần</th><th scope="col">TC</th><th scope="col">Điểm</th><th scope="col">Kết quả</th><th scope="col">Số lần học</th><th scope="col">Trọng số</th><th scope="col">Học kỳ</th><th scope="col">Tỷ trọng</th></tr></thead>
          <tbody>{skill.evidenceCourses.map((row) => {
            const course = courses.get(row.code);
            const note = row.role !== "score" ? roleNote(row, course, terms) : undefined;
            return <tr key={row.code}>
              <td>{row.code}</td>
              <td>{course?.name ?? "—"}{note && <small>{note}</small>}</td>
              <td className="scomp-num">{formatNumber(course?.credits)}</td>
              <td className="scomp-num">{course?.score10 === null || course?.score10 === undefined ? (course?.letter ?? "—") : `${formatNumber(course.score10)}${course.letter ? ` · ${course.letter}` : ""}`}</td>
              <td>{course ? (course.state === "not_taken" ? "Chưa đăng ký" : COURSE_STATE_LABELS[course.state]) : "—"}</td>
              <td className="scomp-num">{course ? course.attempts.toLocaleString("vi-VN") : "—"}</td>
              <td className="scomp-num">{formatNumber(row.weight)}</td>
              <td>{evidenceTerm(row, course, terms)}</td>
              <td className="scomp-num">{formatPercent(row.share)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      {skill.otherSpecialtyCourses.length > 0 && <p className="scomp-meta">Học phần chuyên ngành khác cũng đo kỹ năng này: {skill.otherSpecialtyCourses
        .map((code) => (courses.get(code)?.name ? `${courses.get(code)!.name} (${code})` : code)).join(", ")}</p>}
    </div>
  </details></li>;
}

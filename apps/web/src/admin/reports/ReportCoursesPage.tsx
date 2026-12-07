// The Môn đề xuất page: the courses the AI roadmaps suggest, their ranking and the students behind one course.

import { useEffect, useState } from "react";
import { filtersToSearch, reportUrl, useReport, type ReportState } from "./admin-report-api";
import { ColumnChart, countText, type BarPart, type Column } from "./admin-report-charts";
import type { CourseHow, CourseRow, CourseStudents, CoursesReport } from "./admin-report-types";
import { HOW_ORDER, HOW_TEXT } from "./admin-report-text";
import { Badge, Loading, People, PickPanel, Rank, headOf, scopeFilters, studentLine, type Shell } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-09 Môn đề xuất */

const howParts = (row: CourseRow): BarPart[] => [
  { label: HOW_TEXT.new.label, value: row.newStudents, color: HOW_TEXT.new.color },
  { label: HOW_TEXT.retake.label, value: row.retake, color: HOW_TEXT.retake.color },
  { label: HOW_TEXT.improve.label, value: row.improve, color: HOW_TEXT.improve.color },
];
const howCount = (row: CourseRow, how: CourseHow) => (how === "new" ? row.newStudents : how === "retake" ? row.retake : row.improve);
/** How many courses the chart draws and how many the ranking lists at first. */
const COURSE_COLUMNS = 12;
const COURSE_ROWS = 10;

export function CoursesView({ data, selected, setSelected, students, navigate }: {
  data: CoursesReport; selected: string | null; setSelected: (code: string) => void; students: ReportState<CourseStudents> | null; navigate: (path: string) => void;
}) {
  const items = data.courses.all.items;
  const pickedIndex = Math.max(0, items.findIndex((row) => row.code === selected));
  const picked = items[pickedIndex];
  const [shown, setShown] = useState(COURSE_ROWS);
  // The picked course is always in the list, also when it sits past the rows shown so far.
  const listed = Math.max(shown, pickedIndex + 1);
  const charted = items.slice(0, COURSE_COLUMNS);
  const cohortMax = picked ? Math.max(1, ...data.courses.byCohort.map((cohort) => cohort.items.find((row) => row.code === picked.code)?.total ?? 0)) : 1;
  return <>
    <section className="rp-statcard" aria-labelledby="rp-courses-title">
      <div className="rp-stathead"><div><h2 id="rp-courses-title">Lượt đề xuất theo môn</h2><p>{countText(data.withRoadmap)} sinh viên đã có Lộ trình AI · {countText(items.length)} môn được đề xuất{items.length > charted.length ? ` · biểu đồ vẽ ${countText(charted.length)} môn đứng đầu` : ""}</p></div>
        <div className="rp-statcells">{HOW_ORDER.map((how) => <div key={how} className="rp-statcell"><span><i style={{ background: HOW_TEXT[how].color }} aria-hidden="true" />{HOW_TEXT[how].label}</span><b>{countText(items.reduce((sum, row) => sum + howCount(row, how), 0))}</b></div>)}</div></div>
      <div className="rp-statbody">{charted.length ? <ColumnChart ranks label="Số sinh viên được đề xuất mỗi môn, chia theo cách học" selected={picked?.code} onSelect={setSelected}
        columns={charted.map((row): Column => ({ key: row.code, label: row.code, name: `${row.name} (${row.code})`, parts: howParts(row) }))} />
        : <p className="rp-empty">Chưa có môn nào được AI đề xuất trong phạm vi lọc.</p>}</div>
    </section>
    {picked && <div className="rp-row rp-row-top">
      <section className="rp-card rp-half-wide" aria-labelledby="rp-course-rank">
        <div><h2 id="rp-course-rank">Bảng xếp hạng môn được đề xuất</h2><p className="rp-head-meta">Bấm một môn để xem sinh viên được đề xuất</p></div>
        <div className="rp-courses">{items.slice(0, listed).map((row, index) => <button key={row.code} type="button" className="rp-course" aria-pressed={picked.code === row.code} onClick={() => setSelected(row.code)}>
          <Rank index={index} square />
          <span><b>{row.name}</b><span className="rp-course-tags"><span className="rp-code">{row.code}</span>{HOW_ORDER.filter((how) => howCount(row, how) > 0).map((how) => <span key={how}><i style={{ background: HOW_TEXT[how].color }} aria-hidden="true" />{HOW_TEXT[how].label} {countText(howCount(row, how))}</span>)}</span></span>
          <span><b>{countText(row.total)}</b> <small>sinh viên</small></span>
        </button>)}</div>
        {items.length > listed && <button type="button" className="rp-btn" style={{ justifySelf: "start" }} onClick={() => setShown(listed + COURSE_ROWS)}>Xem thêm {countText(Math.min(COURSE_ROWS, items.length - listed))} môn</button>}
      </section>
      <PickPanel id="rp-course-picked" eyebrow={`Môn đang chọn · hạng ${pickedIndex + 1}`} title={picked.name} code={picked.code} tiles={HOW_ORDER.map((how) => ({ label: HOW_TEXT[how].label, value: howCount(picked, how), tone: HOW_TEXT[how].tone }))}>
        {data.courses.byCohort.length > 0 && <div className="rp-stack" style={{ gap: 8 }}><h3 className="rp-sub-title">Theo khóa</h3>
          <ul className="rp-cohort-mini">{data.courses.byCohort.map((cohort) => { const value = cohort.items.find((row) => row.code === picked.code)?.total ?? 0; return <li key={cohort.cohort}><b>{cohort.cohort}</b>
            <span className="rp-meter rp-meter-full" style={{ height: 8 }}><i style={{ width: `${(value / cohortMax) * 100}%` }} /></span><span>{countText(value)}</span></li>; })}</ul></div>}
        <People state={students} navigate={navigate} empty="Không có sinh viên nào được đề xuất môn này trong phạm vi lọc." title={(count) => `${countText(count)} sinh viên được đề xuất`}
          row={(item: CourseStudents["items"][number]) => ({ sub: studentLine(item.studentCode ?? "Chưa có MSSV", item.cohort, item.specialtyName), badge: <Badge tone={HOW_TEXT[item.how].tone}>{HOW_TEXT[item.how].label}</Badge> })} />
      </PickPanel>
    </div>}
  </>;
}

export function CoursesPage({ shell }: { shell: Shell }) {
  const filters = scopeFilters(shell.filters);
  const [chosen, setChosen] = useState<string | null>(null);
  const key = filtersToSearch(filters);
  useEffect(() => setChosen(null), [key]);
  const state = useReport<CoursesReport>(reportUrl("/courses", filters));
  const items = state.data?.courses.all.items ?? [];
  const selected = items.some((row) => row.code === chosen) ? chosen : items[0]?.code ?? null;
  const students = useReport<CourseStudents>(selected ? reportUrl("/courses/students", filters, { code: selected }) : null);
  return <>{headOf(shell, "courses", state.data)}
    <Loading state={state}>{(data) => <CoursesView data={data} selected={selected} setSelected={setChosen} students={selected ? students : null} navigate={shell.navigate} />}</Loading></>;
}

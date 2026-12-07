// The Tiến độ page: credits against the study plan, the students by progress status and their list with its Excel export.

import { useState, type ReactNode } from "react";
import { useTableSort } from "../common/table-sort";
import { filtersToSearch, reportUrl, useReport } from "./admin-report-api";
import { Card, ColumnChart, Legend, Ring, STATUS_COLORS, StackBar, countText, gpaText, percent, type Column } from "./admin-report-charts";
import type { CohortSplit, CreditAverages, ProgressCounts, ProgressReport, ProgressStatus, ProgressStudent } from "./admin-report-types";
import { LEVEL_TEXT, STATUS_ORDER, STATUS_TEXT, progressParts, statusCount, vars } from "./admin-report-text";
import { Badge, ExportButton, Loading, Pager, ProfileLink, SearchBox, Who, headOf, sortQuery, usePageFor, type Shell } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-02/03 Tiến độ */

function CreditsCell({ student }: { student: ProgressStudent }) {
  if (student.passedCredits === null || !student.totalCredits) return <>—</>;
  const late = student.status === "late";
  return <span className="rp-credit" data-tip={`${countText(student.passedCredits)} TC đã đạt / ${countText(student.totalCredits)} TC của CTĐT${student.expectedCredits !== null ? `\nKế hoạch đến hết học kỳ trước: ${countText(student.expectedCredits)} TC` : ""}`}>
    <span className="rp-meter rp-meter-credit"><i className={late ? "rp-late" : undefined} style={{ width: `${Math.min(100, (student.passedCredits / student.totalCredits) * 100)}%` }} />
      {student.expectedCredits !== null && <s style={{ left: `${Math.min(99, (student.expectedCredits / student.totalCredits) * 100)}%` }} />}</span>
    <small>{countText(student.passedCredits)}/{countText(student.totalCredits)} TC{student.expectedCredits !== null ? ` · kế hoạch ${countText(student.expectedCredits)}` : ""}</small>
  </span>;
}

/** "82/104 TC": a cohort's mean passed credits over its mean planned credits, as "Tín chỉ so với kế hoạch" writes them. */
export const creditsText = (credits: CreditAverages) =>
  (credits.students && credits.passed !== null && credits.expected !== null ? `${countText(Math.round(credits.passed))}/${countText(Math.round(credits.expected))} TC` : "chưa có");

function PlanCard({ counts, credits, cohort }: { counts: ProgressCounts; credits: CohortSplit<CreditAverages>; cohort: string }) {
  const comparable = counts.onTrack + counts.late;
  return <Card id="rp-plan" className="rp-narrow" title="Tín chỉ so với kế hoạch">
    <div className="rp-plan"><Ring share={comparable ? counts.onTrack / comparable : 0} label="Sinh viên đạt đủ tín chỉ kế hoạch" size={76} color={STATUS_COLORS.good} />
      <p><b>{countText(counts.onTrack)}/{countText(comparable)}</b> sinh viên so được với kế hoạch đang đạt đủ số tín chỉ kế hoạch đào tạo đặt ra.</p></div>
    {credits.byCohort.length > 0 && <ul className="rp-bullets">{credits.byCohort.map((item) => {
      const known = item.students > 0 && item.passed !== null && item.expected !== null && Boolean(item.total);
      const behind = known && item.passed! < item.expected!;
      return <li key={item.cohort} data-tip={known ? `${item.cohort}: trung bình ${countText(Math.round(item.passed!))} TC đã đạt, kế hoạch ${countText(Math.round(item.expected!))} TC, chương trình ${countText(Math.round(item.total!))} TC\n${countText(item.students)} sinh viên so được với kế hoạch` : `${item.cohort}: chưa có sinh viên so được với kế hoạch`} tabIndex={0}>
        <b className={item.cohort === cohort ? "rp-picked-text" : undefined}>{item.cohort}</b>
        <span className="rp-meter rp-meter-bullet">{known && <><i className={behind ? "rp-late" : undefined} style={{ width: `${Math.min(100, (item.passed! / item.total!) * 100)}%` }} /><s style={{ left: `${Math.min(99, (item.expected! / item.total!) * 100)}%` }} /></>}</span>
        <span>{creditsText(item)}</span></li>;
    })}</ul>}
    <p className="rp-note">Thanh: tín chỉ đã đạt trung bình của khóa. Vạch đen: mức kế hoạch đào tạo đến hết học kỳ trước. Mỗi thanh tính trên tổng tín chỉ của chương trình.</p>
  </Card>;
}

export function ProgressView({ data, status, setStatus, q, setQ, page, setPage, pageSize, sortHeader, exportUrl, navigate, cohort = "" }: {
  data: ProgressReport; status: "all" | ProgressStatus; setStatus: (status: "all" | ProgressStatus) => void; q: string; setQ: (q: string) => void; page: number; setPage: (page: number) => void; pageSize: number;
  sortHeader: (label: ReactNode, column: string, className?: string) => ReactNode; exportUrl: string; navigate: (path: string) => void; cohort?: string;
}) {
  const counts = data.counts.all;
  return <>
    <Card id="rp-progress-summary" title={`Tình trạng tiến độ của ${countText(counts.total)} sinh viên`} actions={<span className="rp-note">Bấm một tình trạng để lọc danh sách bên dưới</span>}>
      <StackBar className="rp-pipeline" label="Tỉ lệ sinh viên theo tình trạng tiến độ" parts={progressParts(counts)} />
      <div className="rp-blocks">{STATUS_ORDER.map((key) => {
        const text = STATUS_TEXT[key], value = statusCount(counts, key), share = percent(value, counts.total);
        return <button key={key} type="button" className="rp-block" aria-pressed={status === key} style={vars({ "--tone": text.color, "--soft": text.soft })} onClick={() => setStatus(status === key ? "all" : key)}>
          <span className="rp-block-top"><b>{countText(value)}</b><span>{share}%</span></span>
          <span className="rp-block-name"><i className="rp-dot" aria-hidden="true" />{text.label}</span>
          <span className="rp-block-bar" aria-hidden="true"><i style={{ width: `${share}%` }} /></span>
        </button>;
      })}</div>
    </Card>
    <div className="rp-row">
      <Card id="rp-progress-cohorts" className="rp-wide" title="Số sinh viên theo khóa" actions={<Legend items={STATUS_ORDER.map((key) => [STATUS_TEXT[key].label, STATUS_TEXT[key].color] as const)} label="Tình trạng" />}>
        {data.counts.byCohort.length ? <ColumnChart label="Số sinh viên của từng khóa theo tình trạng tiến độ"
          columns={data.counts.byCohort.map((item): Column => ({ key: item.cohort, label: item.cohort, parts: progressParts(item), strong: item.cohort === cohort }))} />
          : <p className="rp-empty">Chưa có sinh viên trong phạm vi lọc.</p>}
      </Card>
      <PlanCard counts={counts} credits={data.credits} cohort={cohort} />
    </div>
    <section className="rp-card" aria-labelledby="rp-progress-list">
      <div className="rp-card-head rp-card-tools"><h2 id="rp-progress-list">{status === "all" ? "Danh sách sinh viên" : `Sinh viên ${STATUS_TEXT[status].label.toLowerCase()}`} <span className="rp-count">{countText(data.page.total)}</span></h2>
        <div className="rp-card-actions"><SearchBox id="rp-q" value={q} onChange={setQ} /><ExportButton url={exportUrl} fallbackName="bao-cao-tien-do.xlsx" /></div></div>
      <div className="rp-table-wrap" tabIndex={0} role="region" aria-label="Danh sách sinh viên theo tiến độ"><table className="rp-table rp-students">
        <thead><tr>{sortHeader("Sinh viên", "name")}{sortHeader("Khóa", "cohort")}{sortHeader("Mã lớp", "className")}{sortHeader("Tên CVHT", "advisor")}{sortHeader("Chuyên ngành", "specialty")}{sortHeader("Tín chỉ đã đạt", "credits")}{sortHeader("GPA tích lũy", "gpa", "rp-num")}{sortHeader("Tình trạng", "status")}<th scope="col" className="rp-action">Thao tác</th></tr></thead>
        <tbody>{data.page.items.length ? data.page.items.map((student) => <tr key={student.userId}>
          <td><Who name={student.name} sub={student.studentCode ?? "Chưa có MSSV"} seed={student.userId} mono /></td>
          <td>{student.cohort ?? "—"}</td><td className="rp-class">{student.className ?? "—"}</td>
          <td>{student.advisorName ?? (student.className ? <small>Chưa phân công</small> : "—")}</td>
          <td>{student.specialtyName ?? "Chưa xác định"}</td><td><CreditsCell student={student} /></td><td className="rp-num rp-gpa">{gpaText(student.gpa)}</td>
          <td><span className="rp-chips"><Badge tone={STATUS_TEXT[student.status].tone}>{STATUS_TEXT[student.status].label}</Badge>{student.risk && <Badge tone={LEVEL_TEXT[student.risk].tone}>{LEVEL_TEXT[student.risk].label}</Badge>}</span></td>
          <td className="rp-action"><ProfileLink userId={student.userId} name={student.name} navigate={navigate} /></td>
        </tr>) : <tr><td colSpan={9} className="rp-empty">Không có sinh viên phù hợp với bộ lọc.</td></tr>}</tbody>
      </table></div>
      <Pager total={data.page.total} page={page} pageSize={pageSize} setPage={setPage} unit="sinh viên" />
    </section>
  </>;
}

const PROGRESS_PAGE = 10;
export function ProgressPage({ shell }: { shell: Shell }) {
  const { filters } = shell;
  const [status, setStatus] = useState<"all" | ProgressStatus>("all");
  const [page, setPage] = usePageFor(`${filtersToSearch(filters)}|${status}`);
  const { sort, sortHeader } = useTableSort(() => setPage(1));
  const query = { status: status === "all" ? null : status, ...sortQuery(sort) };
  const state = useReport<ProgressReport>(reportUrl("/progress", filters, { ...query, page, pageSize: PROGRESS_PAGE }));
  return <>{headOf(shell, "progress", state.data)}
    <Loading state={state}>{(data) => <ProgressView data={data} status={status} setStatus={setStatus} q={filters.q} setQ={(q) => shell.setFilters({ ...filters, q })} page={page} setPage={setPage} pageSize={PROGRESS_PAGE}
      sortHeader={sortHeader} exportUrl={reportUrl("/progress.xlsx", filters, query)} navigate={shell.navigate} cohort={filters.cohort} />}</Loading></>;
}

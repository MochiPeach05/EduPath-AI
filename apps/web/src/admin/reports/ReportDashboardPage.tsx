// The Thống kê page: KPI cards, GPA by term and by band, progress by cohort, competency, fit, the statistics table and the recent log.

import { useState } from "react";
import { Icon } from "../common/admin-account-shared";
import { REPORT_PATHS } from "../admin-navigation";
import { meaningClass } from "../../shared/display-format";
import { sortRows, useTableSort, type SortRule, type TableSort } from "../common/table-sort";
import { AUDIT_API, reportUrl, useReport, type ReportState } from "./admin-report-api";
import {
  Card, Donut, Gauge, Legend, LineChart, Ring, SERIES_COLORS, STATUS_COLORS, Segmented, ShareColumns, Sparkline, StackBar, countText, gpaText, percent, scoreOrDash,
} from "./admin-report-charts";
import type {
  AuditPage, AverageRow, AverageTable, CohortSplit, CompetencyGroups, DashboardKpis, DashboardReport, FitSummary, GpaBands, GpaPoint, ProgressCounts,
} from "./admin-report-types";
import { EMPTY_ASSESSED, EMPTY_SCOPE, bandParts, dataBaseText, fitParts, gpaColumnTip, progressParts, termLabel, updatedText } from "./admin-report-text";
import { KindChip, Loading, PageLink, PartList, Word, headOf, scopeFilters, type Shell } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-01 Thống kê */

/** One line under a KPI: what is counted, its number and share of the students, and a bar of that share. */
function KpiStat({ label, value, whole, fill }: { label: string; value: number; whole: number; fill?: string }) {
  const share = percent(value, whole);
  return <li><span>{label}</span><span className="rp-kpi-stat-value"><b>{countText(value)}</b><small>{share}%</small></span>
    <span className="rp-meter rp-meter-full" aria-hidden="true"><i className={fill} style={{ width: `${share}%` }} /></span></li>;
}

function KpiCards({ kpis, sparkline, navigate }: { kpis: DashboardKpis; sparkline: number[]; navigate: (path: string) => void }) {
  return <div className="rp-kpis">
    <div className="rp-kpi rp-kpi-blue"><div className="rp-kpi-top"><span className="rp-kpi-icon rp-blue"><Icon name="users" /></span><span>Sinh viên</span></div>
      <div className="rp-kpi-body"><b className="rp-kpi-value">{countText(kpis.students)}</b><Ring share={kpis.students ? kpis.withTranscript / kpis.students : 0} label="Đã tải bảng điểm" size={62} /></div>
      <ul className="rp-kpi-stats" aria-label="Sinh viên đã có dữ liệu">
        <KpiStat label="Đã tải bảng điểm" value={kpis.withTranscript} whole={kpis.students} />
        <KpiStat label="Đã đánh giá năng lực" value={kpis.assessed} whole={kpis.students} fill="rp-teal-fill" />
      </ul></div>
    <div className="rp-kpi rp-kpi-violet"><div className="rp-kpi-top"><span className="rp-kpi-icon rp-violet"><Icon name="chart" /></span><span>GPA tích lũy trung bình</span></div>
      <div className="rp-kpi-body"><b className="rp-kpi-value" data-tip={dataBaseText(kpis.withData, kpis.withTranscript)} tabIndex={0}>{gpaText(kpis.gpa)}<small>/ 4</small></b>
        <Sparkline values={sparkline} label="GPA trung bình tích lũy qua các học kỳ" /></div>
      <div className="rp-kpi-foot">{kpis.gpaChange === null ? <span>Chưa đủ học kỳ để so sánh</span> : <><span className={`rp-delta ${kpis.gpaChange >= 0 ? "rp-up" : "rp-down"}`}>{kpis.gpaChange >= 0 ? "▲" : "▼"} {gpaText(Math.abs(kpis.gpaChange))}</span> so với {termLabel(kpis.gpaChangeFrom)}</>}
        <span className="rp-kpi-base"><b>{countText(kpis.withData)}</b> bảng điểm có dữ liệu</span></div></div>
    <div className="rp-kpi rp-kpi-teal"><div className="rp-kpi-top"><span className="rp-kpi-icon rp-teal"><Icon name="spark" /></span><span>Năng lực trung bình</span></div>
      <div className="rp-kpi-body"><b className="rp-kpi-value">{scoreOrDash(kpis.competency)}<small>/ 100</small></b><Gauge value={kpis.competency} size="mini" label="Năng lực trung bình" /></div>
      <div className="rp-kpi-foot"><Word word={kpis.competencyLevel} /><span><b>{countText(kpis.assessed)}</b> sinh viên đã đánh giá</span></div></div>
    <div className="rp-kpi rp-kpi-amber"><div className="rp-kpi-top"><span className="rp-kpi-icon rp-amber"><Icon name="target" /></span><span>Phù hợp vị trí mục tiêu</span></div>
      <div className="rp-kpi-body"><b className="rp-kpi-value">{scoreOrDash(kpis.fit)}<small>/ 100</small></b><Gauge value={kpis.fit} size="mini" color={SERIES_COLORS.amber} label="Điểm phù hợp với vị trí nghề nghiệp mục tiêu trung bình" /></div>
      <div className="rp-kpi-foot"><Word word={kpis.fitLabel} /><span>điểm phù hợp trung bình</span></div></div>
    <div className="rp-kpi rp-kpi-red"><div className="rp-kpi-top"><span className="rp-kpi-icon rp-red"><Icon name="bell" /></span><span>Có cảnh báo chậm tiến độ</span></div>
      <div className="rp-kpi-body rp-kpi-body-stack"><b className="rp-kpi-value">{countText(kpis.risk + kpis.warn)}</b>
        <StackBar className="rp-split" label="Sinh viên có cảnh báo theo mức" parts={[{ label: "Nguy cơ", value: kpis.risk, color: STATUS_COLORS.bad }, { label: "Cần chú ý", value: kpis.warn, color: STATUS_COLORS.warn }]} /></div>
      <div className="rp-kpi-foot"><span className={`rp-chip ${meaningClass("bad")}`}>{countText(kpis.risk)} nguy cơ</span><span className={`rp-chip ${meaningClass("warn")}`}>{countText(kpis.warn)} cần chú ý</span>
        <PageLink to={REPORT_PATHS.risk} navigate={navigate} label="Xem sinh viên có cảnh báo">Xem</PageLink></div></div>
  </div>;
}

function GpaCard({ points }: { points: GpaPoint[] }) {
  const latest = (pick: (point: GpaPoint) => number | null) => [...points].reverse().map(pick).find((value) => value !== null) ?? null;
  return <Card id="rp-gpa" className="rp-wide" title="Điểm trung bình theo học kỳ"
    actions={<Legend lines items={[["GPA TB tích lũy", SERIES_COLORS.cumulative, gpaText(latest((point) => point.cumulativeGpa))], ["GPA TB học kỳ", SERIES_COLORS.term, gpaText(latest((point) => point.termGpa))]]} />}>
    <LineChart terms={points.map((point) => point.term)} label="GPA trung bình tích lũy và GPA trung bình học kỳ qua các học kỳ" emptyText={EMPTY_SCOPE}
      series={[{ key: "cum", label: "Tích lũy", color: SERIES_COLORS.cumulative, values: points.map((point) => point.cumulativeGpa), area: true },
        { key: "term", label: "Học kỳ", color: SERIES_COLORS.term, values: points.map((point) => point.termGpa) }]}
      columnTip={(index) => gpaColumnTip(points, index)} />
  </Card>;
}

function BandCard({ bands }: { bands: GpaBands }) {
  const parts = bandParts(bands);
  // The bands add up to the transcripts with data, the same base as every GPA figure of the page.
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return <Card id="rp-bands" className="rp-narrow" title="Xếp loại học lực">
    {total === 0 ? <p className="rp-empty">{EMPTY_SCOPE}</p> : <>
      <div className="rp-donut-center" data-tip={dataBaseText(total, bands.withTranscript)}><Donut parts={parts} center={countText(total)} sub="bảng điểm" label="Xếp loại học lực theo GPA tích lũy" size={170} unit="bảng điểm" /></div>
      <PartList parts={parts} total={total} ranges />
    </>}
  </Card>;
}

function CohortProgressCard({ split, cohort, navigate }: { split: CohortSplit<ProgressCounts>; cohort: string; navigate: (path: string) => void }) {
  const parts = progressParts(split.all);
  return <Card id="rp-progress" title="Tiến độ học tập theo khóa" actions={<PageLink to={REPORT_PATHS.progress} navigate={navigate}>Xem danh sách</PageLink>}>
    <Legend items={parts.map((part) => [part.label, part.color, part.value] as const)} label="Tình trạng" />
    {split.byCohort.length ? <ShareColumns label="Tình trạng tiến độ của từng khóa"
      columns={split.byCohort.map((item) => ({ key: item.cohort, label: item.cohort, sub: `${countText(item.total)} SV`, parts: progressParts(item), strong: item.cohort === cohort }))} />
      : <p className="rp-empty">Chưa có sinh viên trong phạm vi lọc.</p>}
  </Card>;
}

function CompetencyCard({ groups }: { groups: CompetencyGroups }) {
  const lowest = groups.lowest.slice(0, 3);
  return <Card id="rp-competency" title="Năng lực theo nhóm">
    {!groups.groups.some((group) => group.score !== null) && !lowest.length ? <p className="rp-empty">{EMPTY_ASSESSED}</p> : <>
      <div className="rp-gauges">{groups.groups.map((group) => <div key={group.name} className="rp-gauge-box" data-tip={`${group.name}: ${scoreOrDash(group.score)} / 100 · ${countText(group.students)} sinh viên`} tabIndex={0}>
        <Gauge value={group.score} ticks="marks" label={group.name} /><b>{group.name}</b><Word word={group.level} /></div>)}</div>
      {lowest.length > 0 && <div className="rp-divided"><h3 className="rp-sub-title">Kỹ năng thấp nhất</h3>
        <ul className="rp-mini-list">{lowest.map((skill) => <li key={skill.name} data-tip={`${skill.name}${skill.group ? ` (${skill.group})` : ""}: ${scoreOrDash(skill.score)} / 100 · ${countText(skill.students)} sinh viên có điểm`} tabIndex={0}>
          <span>{skill.name}</span><span className="rp-meter rp-meter-full"><i className="rp-teal-fill" style={{ width: `${Math.min(100, skill.score)}%` }} /></span><b>{scoreOrDash(skill.score)}</b></li>)}</ul></div>}
    </>}
  </Card>;
}

function FitCard({ fit, navigate }: { fit: FitSummary; navigate: (path: string) => void }) {
  const parts = fitParts(fit.levels);
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const careers = [...fit.careers].sort((a, b) => b.students - a.students).slice(0, 3);
  return <Card id="rp-fit" title="Độ phù hợp với vị trí nghề nghiệp" actions={<PageLink to={REPORT_PATHS.careers} navigate={navigate} label="Xem tất cả vị trí nghề nghiệp mục tiêu">Xem tất cả</PageLink>}>
    {total === 0 ? <p className="rp-empty">{EMPTY_ASSESSED}</p> : <>
      <div className="rp-donut-side"><div className="rp-donut-center"><Donut parts={parts} center={scoreOrDash(fit.average)} sub="điểm TB" label="Mức phù hợp với vị trí nghề nghiệp mục tiêu" size={130} /></div>
        <PartList parts={parts} total={total} /></div>
      {careers.length > 0 && <div className="rp-divided"><h3 className="rp-sub-title">Vị trí được chọn nhiều nhất</h3>
        <ul className="rp-mini-list rp-mini-list-count">{careers.map((career) => <li key={career.name} data-tip={`${career.name}: ${countText(career.students)} sinh viên, điểm phù hợp trung bình ${scoreOrDash(career.average)}`} tabIndex={0}>
          <span>{career.name}</span><small>{countText(career.students)} SV</small><b>{scoreOrDash(career.average)}</b></li>)}</ul></div>}
    </>}
  </Card>;
}

function sortAverages(rows: readonly AverageRow[], sort: TableSort) {
  const rules: Record<string, SortRule<AverageRow>> = {
    label: { value: (row) => row.label }, students: { value: (row) => row.students, by: "number" }, withTranscript: { value: (row) => row.withTranscript, by: "number" },
    gpa: { value: (row) => row.gpa, by: "number" }, competency: { value: (row) => row.competency, by: "number" }, fit: { value: (row) => row.fit, by: "number" },
    late: { value: (row) => row.late, by: "number" }, flagged: { value: (row) => row.risk + row.warn, by: "number" },
  };
  return sortRows(rows, rules, sort).map((item) => item.row);
}

/**
 * Bảng thống kê: one row per cohort, major or specialty and the whole scope as the last row. The counts add up to that
 * row; each average says its base in its tooltip (GPA over the transcripts with data, competency and fit over the
 * students who were assessed).
 */
export function AveragesTable({ table }: { table: AverageTable }) {
  const { sort, sortHeader } = useTableSort();
  const head = table.by === "cohort" ? "Khóa" : table.by === "major" ? "Ngành" : "Chuyên ngành";
  const row = (item: AverageRow, footer = false) => <tr key={footer ? "all" : item.key}>
    <th scope="row">{footer ? (table.by === "cohort" ? "Toàn khóa" : "Tất cả") : item.label}</th>
    <td className="rp-num">{countText(item.students)}</td>
    <td className="rp-num">{countText(item.withTranscript)} <small>({percent(item.withTranscript, item.students)}%)</small></td>
    <td><span className="rp-cell-bar" data-tip={`GPA tích lũy trung bình của ${countText(item.withData)}/${countText(item.withTranscript)} bảng điểm có dữ liệu`}><span className="rp-meter"><i style={{ width: `${((item.gpa ?? 0) / 4) * 100}%` }} /></span>{gpaText(item.gpa)}</span></td>
    <td><span className="rp-cell-word" data-tip={`${countText(item.assessed)} sinh viên đã đánh giá năng lực`}>{scoreOrDash(item.competency)} <Word word={item.competencyLevel} /></span></td>
    <td><span className="rp-cell-word" data-tip={`${countText(item.assessed)} sinh viên đã đánh giá năng lực`}>{scoreOrDash(item.fit)} <Word word={item.fitLabel} /></span></td>
    <td className="rp-num">{countText(item.late)}</td>
    <td className="rp-num" data-tip={`Nguy cơ: ${countText(item.risk)}\nCần chú ý: ${countText(item.warn)}`}>{countText(item.risk + item.warn)}</td>
  </tr>;
  return <div className="rp-table-wrap" tabIndex={0} role="region" aria-label={`Bảng thống kê theo ${head.toLowerCase()}`}><table className="rp-table">
    <thead><tr>{sortHeader(head, "label")}{sortHeader("Sinh viên", "students", "rp-num")}{sortHeader("Đã tải bảng điểm", "withTranscript", "rp-num")}{sortHeader("GPA TB", "gpa")}
      {sortHeader("Năng lực TB", "competency")}{sortHeader("Phù hợp TB", "fit")}{sortHeader("Trễ kế hoạch", "late", "rp-num")}{sortHeader("Có cảnh báo", "flagged", "rp-num")}</tr></thead>
    <tbody>{table.rows.length ? sortAverages(table.rows, sort).map((item) => row(item)) : <tr><td colSpan={8} className="rp-empty">Chưa có sinh viên trong phạm vi lọc.</td></tr>}</tbody>
    {table.rows.length > 0 && <tfoot>{row(table.all, true)}</tfoot>}
  </table></div>;
}

function AveragesCard({ tables }: { tables: AverageTable[] }) {
  const [by, setBy] = useState<AverageTable["by"]>("cohort");
  const table = tables.find((item) => item.by === by) ?? tables[0];
  return <Card id="rp-averages" className="rp-wide" title="Bảng thống kê"
    actions={<Segmented label="Nhóm theo" value={by} onChange={setBy} options={[{ value: "cohort", label: "Theo khóa" }, { value: "major", label: "Theo ngành" }, { value: "specialty", label: "Theo chuyên ngành" }]} />}>
    {table ? <AveragesTable key={table.by} table={table} /> : <p className="rp-empty">Chưa có sinh viên trong phạm vi lọc.</p>}
  </Card>;
}

/** How many entries "Hoạt động gần đây" shows. */
const RECENT_LOG = 5;
/**
 * Hoạt động gần đây: the newest log entries with who and when. The summary stays on Nhật ký: it can name a student, and
 * this page is the first one every admin opens.
 */
function RecentCard({ recent, navigate }: { recent: ReportState<AuditPage> | null; navigate: (path: string) => void }) {
  const items = recent?.data?.items.slice(0, RECENT_LOG) ?? [];
  return <Card id="rp-recent" className="rp-narrow" title="Hoạt động gần đây" actions={<PageLink to={REPORT_PATHS.audit} navigate={navigate}>Mở Nhật ký</PageLink>}>
    {items.length ? <ul className="rp-recent">{items.map((entry) => <li key={entry.id}><span><b>{entry.action}</b><KindChip kind={entry.kind} /></span><small>{entry.actorName} · {updatedText(entry.at)}</small></li>)}</ul>
      : recent?.error ? <p className="admin-error" role="alert">{recent.error}</p>
        : <p className="rp-empty" role={recent?.data ? undefined : "status"}>{recent?.data ? "Chưa có thao tác nào được ghi." : "Đang tải…"}</p>}
  </Card>;
}

export function DashboardView({ data, navigate, recent, cohort = "" }: { data: DashboardReport; navigate: (path: string) => void; recent: ReportState<AuditPage> | null; cohort?: string }) {
  const points = data.gpaByTerm.all.points;
  const sparkline = points.map((point) => point.cumulativeGpa).filter((value): value is number => value !== null).slice(-9);
  return <>
    <KpiCards kpis={data.kpis.all} sparkline={sparkline} navigate={navigate} />
    <div className="rp-row"><GpaCard points={points} /><BandCard bands={data.gpaBands.all} /></div>
    <div className="rp-cols-3">
      <CohortProgressCard split={data.progress} cohort={cohort} navigate={navigate} />
      <CompetencyCard groups={data.competencyGroups.all} />
      <FitCard fit={data.fit.all} navigate={navigate} />
    </div>
    <div className="rp-row"><AveragesCard tables={data.averages} /><RecentCard recent={recent} navigate={navigate} /></div>
  </>;
}

export function DashboardPage({ shell }: { shell: Shell }) {
  const state = useReport<DashboardReport>(reportUrl("/dashboard", scopeFilters(shell.filters)));
  const recent = useReport<AuditPage>(`${AUDIT_API}?page=1&pageSize=${RECENT_LOG}`);
  return <>{headOf(shell, "dashboard", state.data)}
    <Loading state={state}>{(data) => <DashboardView data={data} navigate={shell.navigate} recent={recent} cohort={shell.filters.cohort} />}</Loading></>;
}

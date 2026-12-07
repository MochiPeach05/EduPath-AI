// The Nguy cơ page: the students with warnings, the reasons, the cohorts and the list to follow with its Excel export.

import { useState } from "react";
import { Icon } from "../common/admin-account-shared";
import { filtersToSearch, reportUrl, useReport } from "./admin-report-api";
import { Card, Legend, STATUS_COLORS, Segmented, StackBar, countText, gpaText, percent } from "./admin-report-charts";
import type { RiskKind, RiskReport, RiskStudent } from "./admin-report-types";
import { LEVEL_TEXT, RISK_ORDER, RISK_TEXT, isWarnKind, vars } from "./admin-report-text";
import { Avatar, Badge, ExportButton, Loading, Pager, ProfileLink, SearchBox, headOf, studentLine, usePageFor, type Shell } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-04/05 Nguy cơ */

type RiskLevel = "all" | "risk" | "warn";
const RISK_TINT = { risk: ["#fdecea", "#b42318"], warn: ["#fff3d9", "#8f5a00"] } as const;

export function RiskView({ data, level, setLevel, kind, setKind, q, setQ, page, setPage, pageSize, exportUrl, navigate, cohort = "" }: {
  data: RiskReport; level: RiskLevel; setLevel: (level: RiskLevel) => void; kind: RiskKind | null; setKind: (kind: RiskKind | null) => void; q: string; setQ: (q: string) => void;
  page: number; setPage: (page: number) => void; pageSize: number; exportUrl: string; navigate: (path: string) => void; cohort?: string;
}) {
  const counts = data.counts.all;
  const reasons = RISK_ORDER.map((key) => data.reasons.all.items.find((item) => item.kind === key) ?? { kind: key, label: RISK_TEXT[key], students: 0 });
  const reasonMax = Math.max(1, ...reasons.map((item) => item.students));
  const cohortMax = Math.max(1, ...data.counts.byCohort.map((item) => item.total));
  return <div className="rp-row rp-row-top">
    <div className="rp-side rp-narrow">
      <section className="rp-card" aria-labelledby="rp-risk-count">
        <div className="rp-flag-head"><div><h2 id="rp-risk-count">Sinh viên có cảnh báo</h2><b>{countText(counts.total)}</b></div>
          <p>{percent(counts.total, data.scope.withTranscript)}% trong {countText(data.scope.withTranscript)} sinh viên<br />có bảng điểm</p></div>
        <button type="button" className="rp-tile rp-tile-risk" aria-pressed={level === "risk"} onClick={() => setLevel(level === "risk" ? "all" : "risk")}>
          <b>{countText(counts.risk)}</b><span><b>Nguy cơ</b><span>môn bắt buộc chưa đạt, không kịp tín chỉ, GPA dưới ngưỡng</span></span></button>
        <button type="button" className="rp-tile rp-tile-warn" aria-pressed={level === "warn"} onClick={() => setLevel(level === "warn" ? "all" : "warn")}>
          <b>{countText(counts.warn)}</b><span><b>Cần chú ý</b><span>trễ môn so với kế hoạch đào tạo, thiếu tín chỉ tự chọn</span></span></button>
      </section>
      <section className="rp-card" aria-labelledby="rp-risk-reasons">
        <h2 id="rp-risk-reasons">Lý do</h2>
        <div className="rp-facets">{reasons.map((item) => <button key={item.kind} type="button" className="rp-facet" aria-pressed={kind === item.kind} style={vars({ "--tone": isWarnKind(item.kind) ? STATUS_COLORS.warn : STATUS_COLORS.bad })}
          onClick={() => setKind(kind === item.kind ? null : item.kind)}>
          <i className="rp-dot" aria-hidden="true" /><span>{item.label || RISK_TEXT[item.kind]}</span><span className="rp-facet-bar" aria-hidden="true"><i style={{ width: `${(item.students / reasonMax) * 100}%` }} /></span><b>{countText(item.students)}</b>
        </button>)}</div>
      </section>
      <Card id="rp-risk-cohorts" title="Theo khóa" actions={<Legend items={[["Nguy cơ", STATUS_COLORS.bad], ["Cần chú ý", STATUS_COLORS.warn]]} label="Mức" />}>
        {data.counts.byCohort.length ? <ul className="rp-cohort-bars">{data.counts.byCohort.map((item) => <li key={item.cohort}><b className={item.cohort === cohort ? "rp-picked-text" : undefined}>{item.cohort}</b>
          <StackBar label={`${item.cohort}: sinh viên có cảnh báo`} rest={cohortMax - item.total} tip={`${item.cohort}: ${countText(item.total)} sinh viên có cảnh báo\nNguy cơ: ${countText(item.risk)}\nCần chú ý: ${countText(item.warn)}`}
            parts={[{ label: "Nguy cơ", value: item.risk, color: STATUS_COLORS.bad }, { label: "Cần chú ý", value: item.warn, color: STATUS_COLORS.warn }]} /><b>{countText(item.total)}</b></li>)}</ul>
          : <p className="rp-empty">Chưa có sinh viên trong phạm vi lọc.</p>}
      </Card>
    </div>
    <section className="rp-card rp-wider" aria-labelledby="rp-risk-list">
      <div className="rp-card-head rp-card-tools"><h2 id="rp-risk-list">Sinh viên cần theo dõi <span className="rp-count">{countText(data.page.total)}</span></h2>
        <div className="rp-card-actions"><SearchBox id="rp-q" value={q} onChange={setQ} /><ExportButton url={exportUrl} fallbackName="sinh-vien-co-nguy-co.xlsx" /></div></div>
      <div className="rp-toolbar">
        <Segmented label="Mức" value={level} onChange={setLevel} options={[{ value: "all", label: "Tất cả", count: counts.total }, { value: "risk", label: "Nguy cơ", count: counts.risk }, { value: "warn", label: "Cần chú ý", count: counts.warn }]} />
        {kind && <button type="button" className="rp-pill" onClick={() => setKind(null)}><span>Lý do: {RISK_TEXT[kind]}</span><Icon name="close" /><span className="rp-sr">Bỏ lọc lý do</span></button>}
      </div>
      {data.page.items.length ? <div className="rp-alerts">{data.page.items.map((student: RiskStudent) => <article key={student.userId} className="rp-alert">
        <div className="rp-alert-head"><Avatar name={student.name} tint={RISK_TINT[student.level]} size="lg" />
          <span><b>{student.name}</b><small>{studentLine(student.studentCode ?? "Chưa có MSSV", student.cohort, student.specialtyName)}</small></span>
          <Badge tone={LEVEL_TEXT[student.level].tone}>{LEVEL_TEXT[student.level].label}</Badge></div>
        <ul className="rp-reasons">{student.reasons.map((reason, index) => <li key={index}><i className="rp-dot rp-dot-small" aria-hidden="true" style={vars({ "--tone": LEVEL_TEXT[reason.level].color })} /><span>{reason.text}</span></li>)}</ul>
        <div className="rp-alert-foot"><span>GPA tích lũy <b>{gpaText(student.gpa)}</b></span><ProfileLink userId={student.userId} name={student.name} navigate={navigate} /></div>
      </article>)}</div> : <p className="rp-empty">Không có sinh viên nào có cảnh báo trong phạm vi lọc.</p>}
      <Pager total={data.page.total} page={page} pageSize={pageSize} setPage={setPage} unit="sinh viên" />
    </section>
  </div>;
}

const RISK_PAGE = 8;
export function RiskPage({ shell }: { shell: Shell }) {
  const { filters } = shell;
  const [level, setLevel] = useState<RiskLevel>("all");
  const [kind, setKind] = useState<RiskKind | null>(null);
  const [page, setPage] = usePageFor(`${filtersToSearch(filters)}|${level}|${kind ?? ""}`);
  const query = { level: level === "all" ? null : level, kind };
  const state = useReport<RiskReport>(reportUrl("/risk", filters, { ...query, page, pageSize: RISK_PAGE }));
  return <>{headOf(shell, "risk", state.data)}
    <Loading state={state}>{(data) => <RiskView data={data} level={level} setLevel={setLevel} kind={kind} setKind={setKind} q={filters.q} setQ={(q) => shell.setFilters({ ...filters, q })} page={page} setPage={setPage} pageSize={RISK_PAGE}
      exportUrl={reportUrl("/risk.xlsx", filters, query)} navigate={shell.navigate} cohort={filters.cohort} />}</Loading></>;
}

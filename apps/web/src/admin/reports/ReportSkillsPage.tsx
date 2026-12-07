// The Kỹ năng thiếu page: the radar and ranking of missing skills, the cohorts and the students behind one skill.

import { useEffect, useState } from "react";
import { filtersToSearch, reportUrl, useReport, type ReportState } from "./admin-report-api";
import { Card, Legend, Radar, StackBar, countText, heatColor, percent, type BarPart } from "./admin-report-charts";
import type { SkillGapRow, SkillGapStatus, SkillStudents, SkillsReport } from "./admin-report-types";
import { EMPTY_ASSESSED, GAP_ORDER, GAP_TEXT, cohortsOf } from "./admin-report-text";
import { Badge, ExportButton, Loading, People, PickPanel, Rank, headOf, scopeFilters, studentLine, type Shell } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-06/07 Kỹ năng thiếu */

const gapParts = (row: SkillGapRow): BarPart[] => [
  { label: GAP_TEXT.below.label, value: row.below, color: GAP_TEXT.below.color },
  { label: GAP_TEXT.not_studied.label, value: row.notStudied, color: GAP_TEXT.not_studied.color },
  { label: GAP_TEXT.self_study.label, value: row.selfStudy, color: GAP_TEXT.self_study.color },
  { label: GAP_TEXT.no_data.label, value: row.noData, color: GAP_TEXT.no_data.color },
];
const gapCount = (row: SkillGapRow, status: SkillGapStatus) => (status === "below" ? row.below : status === "not_studied" ? row.notStudied : status === "self_study" ? row.selfStudy : row.noData);
const RADAR_AXES = 8;

export function SkillsView({ data, career, setCareer, selected, setSelected, students, exportUrl, navigate }: {
  data: SkillsReport; career: string; setCareer: (career: string) => void; selected: string | null; setSelected: (skill: string) => void;
  students: ReportState<SkillStudents> | null; exportUrl: string; navigate: (path: string) => void;
}) {
  const items = data.skills.all.items;
  const assessed = data.scope.assessed;
  const cohorts = cohortsOf(data.skills);
  const max = Math.max(1, ...items.map((item) => item.total));
  const cellMax = Math.max(1, ...data.skills.byCohort.flatMap((cohort) => cohort.items.map((item) => item.total)));
  const pickedIndex = Math.max(0, items.findIndex((item) => item.name === selected));
  const picked = items[pickedIndex];
  // Every share is of the students assessed in scope, with or without a career chosen, like the "· 45%" of the ranking.
  const radar = items.slice(0, RADAR_AXES).map((item) => ({ key: item.name, name: item.name, share: assessed ? (item.total / assessed) * 100 : 0 }));
  return <>
    <div className="rp-row">
      <Card id="rp-skill-radar" className="rp-narrow" title="Hồ sơ kỹ năng thiếu" sub={`Tỉ lệ sinh viên đã đánh giá còn thiếu, ${countText(radar.length)} kỹ năng đứng đầu`}>
        {radar.length >= 3 ? <><Radar axes={radar} selected={picked?.name} onSelect={setSelected} label="Biểu đồ mạng nhện: tỉ lệ sinh viên còn thiếu các kỹ năng đứng đầu" what="sinh viên đã đánh giá còn thiếu" />
          <p className="rp-note" style={{ textAlign: "center" }}>Số ở mỗi đỉnh là thứ hạng trong bảng xếp hạng bên cạnh. Càng xa tâm, càng nhiều sinh viên còn thiếu.</p></>
          : <p className="rp-empty">Cần ít nhất 3 kỹ năng còn thiếu để vẽ biểu đồ.</p>}
      </Card>
      <section className="rp-card rp-wide" aria-labelledby="rp-skills-title">
        <div className="rp-card-head rp-card-tools"><div><h2 id="rp-skills-title">Xếp hạng kỹ năng còn thiếu</h2><p>{countText(assessed)} sinh viên đã đánh giá năng lực · bấm một kỹ năng để xem sinh viên</p></div>
          <div className="rp-card-actions"><label className="rp-field">Vị trí nghề nghiệp mục tiêu<select id="rp-career" value={career} onChange={(event) => setCareer(event.target.value)}><option value="">Mọi vị trí nghề nghiệp</option>{data.careers.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
            <ExportButton url={exportUrl} fallbackName="ky-nang-con-thieu.xlsx" /></div></div>
        {items.length ? <>
          <Legend items={GAP_ORDER.map((status) => [GAP_TEXT[status].label, GAP_TEXT[status].color] as const)} label="Tình trạng kỹ năng" />
          <div className="rp-rankrows">{items.map((item, index) => <button key={item.name} type="button" className="rp-rankrow" aria-pressed={picked?.name === item.name} onClick={() => setSelected(item.name)}>
            <Rank index={index} /><span>{item.name}</span><StackBar label={item.name} parts={gapParts(item)} rest={max - item.total} />
            <span><b>{countText(item.total)}</b><small> · {percent(item.total, assessed)}%</small></span>
          </button>)}</div>
        </> : <p className="rp-empty">{assessed ? "Không có kỹ năng nào còn thiếu trong phạm vi lọc." : EMPTY_ASSESSED}</p>}
      </section>
    </div>
    {picked && <div className="rp-row rp-row-top">
      <Card id="rp-skill-heat" className="rp-half-wide" title="Kỹ năng theo khóa" actions={<span className="rp-scale">Ít<span aria-hidden="true">{[0.14, 0.3, 0.46, 0.62].map((alpha) => <i key={alpha} style={{ background: `rgba(58, 106, 212, ${alpha})` }} />)}</span>Nhiều</span>}>
        <div className="rp-heat-wrap" tabIndex={0} role="region" aria-label="Số sinh viên còn thiếu mỗi kỹ năng theo từng khóa"><table className="rp-heat">
          <thead><tr><th scope="col">Kỹ năng</th>{cohorts.map((cohort) => <th key={cohort} scope="col">{cohort}</th>)}<th scope="col">Tổng</th></tr></thead>
          <tbody>{items.map((item) => <tr key={item.name} className={picked.name === item.name ? "rp-picked" : undefined}><th scope="row">{item.name}</th>
            {data.skills.byCohort.map((cohort) => { const value = cohort.items.find((other) => other.name === item.name)?.total ?? 0; return <td key={cohort.cohort} data-tip={`${item.name} · ${cohort.cohort}: ${countText(value)} sinh viên còn thiếu`}><span style={heatColor(value, cellMax)}>{countText(value)}</span></td>; })}
            <td className="rp-heat-total">{countText(item.total)}</td></tr>)}</tbody>
        </table></div>
      </Card>
      <PickPanel id="rp-skill-picked" eyebrow={`Kỹ năng đang chọn · hạng ${pickedIndex + 1}`} title={picked.name} tiles={GAP_ORDER.map((status) => ({ label: GAP_TEXT[status].short, value: gapCount(picked, status), tone: GAP_TEXT[status].tone }))}>
        <People state={students} navigate={navigate} empty="Không có sinh viên nào còn thiếu kỹ năng này trong phạm vi lọc." title={(count) => `${countText(count)} sinh viên còn thiếu`}
          row={(item: SkillStudents["items"][number]) => ({ sub: studentLine(item.studentCode ?? "Chưa có MSSV", item.cohort, item.careerName), badge: <Badge tone={GAP_TEXT[item.status].tone}>{GAP_TEXT[item.status].short}</Badge> })} />
      </PickPanel>
    </div>}
  </>;
}

export function SkillsPage({ shell }: { shell: Shell }) {
  const filters = scopeFilters(shell.filters);
  const [career, setCareer] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const key = `${filtersToSearch(filters)}|${career}`;
  useEffect(() => setChosen(null), [key]);
  const state = useReport<SkillsReport>(reportUrl("/skills", filters, { career: career || null }));
  // The first skill of the ranking is picked until the person picks another one.
  const items = state.data?.skills.all.items ?? [];
  const selected = items.some((item) => item.name === chosen) ? chosen : items[0]?.name ?? null;
  const students = useReport<SkillStudents>(selected ? reportUrl("/skills/students", filters, { skill: selected, career: career || null }) : null);
  return <>{headOf(shell, "skills", state.data)}
    <Loading state={state}>{(data) => <SkillsView data={data} career={career} setCareer={setCareer} selected={selected} setSelected={setChosen} students={selected ? students : null}
      exportUrl={reportUrl("/skills.xlsx", filters, { career: career || null })} navigate={shell.navigate} />}</Loading></>;
}

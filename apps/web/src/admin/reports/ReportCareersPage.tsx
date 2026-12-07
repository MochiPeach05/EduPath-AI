// The Vị trí mục tiêu page: the chosen target careers, their mean fit and the skills most often missing.

import { Icon } from "../common/admin-account-shared";
import { reportUrl, useReport } from "./admin-report-api";
import { CATEGORY_COLORS, Card, Donut, FIT_COLORS, Gauge, StackBar, countText, percent, scoreOrDash, type BarPart } from "./admin-report-charts";
import type { CareerRow, CareersReport } from "./admin-report-types";
import { EMPTY_ASSESSED, FIT_FLOORS, FIT_ORDER, fitParts, fitWord } from "./admin-report-text";
import { Loading, PartList, Rank, Word, headOf, scopeFilters, type Shell } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-08 Vị trí mục tiêu */

const DONUT_PARTS = 5;
/** The donut of careers: the five most chosen ones, every other one together as "Vị trí khác". */
export function careerShares(items: readonly CareerRow[]): BarPart[] {
  const parts: BarPart[] = items.slice(0, DONUT_PARTS).map((row, index) => ({ label: row.name, value: row.students, color: CATEGORY_COLORS[index]! }));
  const other = items.slice(DONUT_PARTS).reduce((sum, row) => sum + row.students, 0);
  return other > 0 ? [...parts, { label: "Vị trí khác", value: other, color: CATEGORY_COLORS[DONUT_PARTS]! }] : parts;
}
/** The mean fit score of every student with a target career: the careers' means weighted by their students. */
export function meanFit(items: readonly CareerRow[]): number | null {
  const scored = items.filter((row) => row.average !== null && row.students > 0);
  const students = scored.reduce((sum, row) => sum + row.students, 0);
  return students ? scored.reduce((sum, row) => sum + row.average! * row.students, 0) / students : null;
}

export function CareersView({ data }: { data: CareersReport }) {
  const items = data.careers.all.items;
  const chosen = items.reduce((sum, row) => sum + row.students, 0);
  const average = meanFit(items);
  const shares = careerShares(items);
  return <>
    <section className="rp-strip" aria-label="Số liệu chính">
      <div><div><span className="rp-strip-label">Đã chọn vị trí mục tiêu</span><b className="rp-strip-value">{countText(chosen)}</b><span className="rp-strip-note">trong {countText(data.scope.withTranscript)} sinh viên có bảng điểm</span></div><span className="rp-strip-icon rp-blue" aria-hidden="true"><Icon name="target" /></span></div>
      <div><div><span className="rp-strip-label">Vị trí được chọn</span><b className="rp-strip-value">{countText(items.length)}</b><span className="rp-strip-note">{items[0] ? `nhiều nhất: ${items[0].name}` : "chưa có vị trí nào"}</span></div><span className="rp-strip-icon rp-teal" aria-hidden="true"><Icon name="briefcase" /></span></div>
      <div><div><span className="rp-strip-label">Điểm phù hợp trung bình</span><b className="rp-strip-value">{scoreOrDash(average)}<small>/ 100</small></b><Word word={average === null ? null : fitWord(average)} /></div><span className="rp-strip-icon rp-amber" aria-hidden="true"><Icon name="spark" /></span></div>
      <div><div><span className="rp-strip-label">Chưa chọn vị trí</span><b className="rp-strip-value">{countText(data.withoutCareer)}</b><span className="rp-strip-note">đã tải bảng điểm, chưa có vị trí mục tiêu</span></div><span className="rp-strip-icon rp-violet" aria-hidden="true"><Icon name="users" /></span></div>
    </section>
    {items.length ? <div className="rp-row rp-row-top">
      <Card id="rp-career-shares" className="rp-narrow" title="Cơ cấu vị trí mục tiêu">
        <div className="rp-donut-center"><Donut parts={shares} center={countText(chosen)} sub="sinh viên" label="Tỉ lệ sinh viên theo vị trí nghề nghiệp mục tiêu" size={190} /></div>
        <PartList parts={shares} total={chosen} />
        <div className="rp-divided"><h3 className="rp-sub-title">Mức phù hợp trên các thẻ</h3>
          <ul className="rp-legend rp-legend-bars" aria-label="Mức phù hợp">{FIT_ORDER.map((label, index) => <li key={label}><i style={{ background: FIT_COLORS[index] }} aria-hidden="true" />{label} · {FIT_FLOORS[index]}</li>)}</ul></div>
      </Card>
      <div className="rp-careers rp-wider">{items.map((row, index) => {
        const parts = fitParts(row.levels);
        const word = row.average === null ? null : fitWord(row.average);
        const good = (parts[0]?.value ?? 0) + (parts[1]?.value ?? 0);
        return <article key={row.name} className="rp-career">
          <div className="rp-career-head"><Rank index={index} square /><h3>{row.name}</h3><i aria-hidden="true" style={{ background: CATEGORY_COLORS[Math.min(index, DONUT_PARTS)] }} /></div>
          <div className="rp-career-main"><Gauge value={row.average} ticks="marks" color={word ? FIT_COLORS[FIT_ORDER.indexOf(word)] : undefined} label={`Điểm phù hợp trung bình với ${row.name}`} />
            <div><span><b>{countText(row.students)}</b> <small>sinh viên · {percent(row.students, chosen)}%</small></span><Word word={word} /></div></div>
          <div className="rp-career-dist"><span><span>Phân bố mức phù hợp</span><span>Phù hợp trở lên: {countText(good)}/{countText(row.students)}</span></span>
            <StackBar label={`Mức phù hợp của sinh viên chọn ${row.name}`} parts={parts} tip={parts.map((part) => `${part.label}: ${countText(part.value)}`).join("\n")} /></div>
          <div className="rp-divided"><span className="rp-gap-title">Kỹ năng thiếu nhiều nhất</span>
            {row.topGaps.length ? <span className="rp-gaps">{row.topGaps.map((gap) => <span key={gap.name}>{gap.name} <b>{countText(gap.students)}</b></span>)}</span> : <span className="rp-note">Không có kỹ năng nào còn thiếu.</span>}</div>
        </article>;
      })}</div>
    </div> : <p className="rp-card rp-empty">{EMPTY_ASSESSED}</p>}
  </>;
}

export function CareersPage({ shell }: { shell: Shell }) {
  const state = useReport<CareersReport>(reportUrl("/careers", scopeFilters(shell.filters)));
  return <>{headOf(shell, "careers", state.data)}<Loading state={state}>{(data) => <CareersView data={data} />}</Loading></>;
}

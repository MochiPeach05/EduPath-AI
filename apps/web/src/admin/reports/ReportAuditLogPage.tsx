// The Nhật ký page: the actions of the last 7 days, by kind and by person, and the timeline.

import { useState, type ReactNode } from "react";
import { Icon } from "../common/admin-account-shared";
import { AUDIT_API, useReport } from "./admin-report-api";
import { ColumnChart, SERIES_COLORS, countText, type Column } from "./admin-report-charts";
import type { AuditKind, AuditPage } from "./admin-report-types";
import { AUDIT_KINDS, AUDIT_ORDER, SHORT_WEEKDAYS, auditDays, dayLabel, fullDate, shortDate, updatedText, vars, vietnamDay } from "./admin-report-text";
import { Avatar, KindChip, Loading, PageHead, Pager, SearchBox, usePageFor } from "./ReportParts";

/* ------------------------------------------------------------------ AD-REPORT-12 Nhật ký */

const ROLE_TINTS: Record<string, readonly [string, string]> = { "Cố vấn học tập": ["#e9effc", "#2456a6"] };
const actorTint = (role: string | null) => ROLE_TINTS[role ?? ""] ?? (["#fbeef1", "#921631"] as const);

export function AuditView({ data, kind, setKind, actor, setActor, q, setQ, page, setPage, today }: {
  data: AuditPage; kind: "" | AuditKind; setKind: (kind: "" | AuditKind) => void; actor: string; setActor: (actor: string) => void; q: string; setQ: (q: string) => void;
  page: number; setPage: (page: number) => void; today: string;
}) {
  const weekTotal = data.days.reduce((sum, day) => sum + day.count, 0);
  const kindCount = (key: AuditKind) => data.kinds.find((item) => item.kind === key)?.count ?? 0;
  const kinds = AUDIT_ORDER.filter((key) => key !== "other" || kindCount(key) > 0 || kind === key);
  const kindMax = Math.max(1, ...data.kinds.map((item) => item.count));
  const actorTotal = Math.max(1, data.actorCounts.reduce((sum, item) => sum + item.count, 0));
  const dayCounts = new Map(data.days.map((day) => [day.date, day.count]));
  const filtered = [kind ? AUDIT_KINDS[kind].label : "", actor].filter(Boolean);
  const range = data.days.length ? `${shortDate(data.days[0]!.date)} đến ${fullDate(data.days.at(-1)!.date)}` : "";
  return <>
    <div className="rp-row">
      <section className="rp-statcard rp-wide" aria-labelledby="rp-audit-week">
        <div className="rp-stathead"><div><h2 id="rp-audit-week">Thao tác 7 ngày qua</h2>{range && <p>{range}</p>}</div>
          <div className="rp-statcells">
            <div className="rp-statcell"><span>Tổng thao tác</span><b>{countText(weekTotal)}</b></div>
            <div className="rp-statcell"><span>Xem dữ liệu sinh viên</span><b style={{ color: AUDIT_KINDS.access.ink }}>{countText(data.days.reduce((sum, day) => sum + day.access, 0))}</b></div>
            <div className="rp-statcell"><span>Xuất báo cáo</span><b style={{ color: AUDIT_KINDS.report.ink }}>{countText(data.days.reduce((sum, day) => sum + day.report, 0))}</b></div>
          </div></div>
        <div className="rp-statbody">{data.days.length ? <ColumnChart height={240} unit="thao tác" label="Số thao tác mỗi ngày trong 7 ngày qua"
          columns={data.days.map((day): Column => ({
            key: day.date, label: SHORT_WEEKDAYS[new Date(`${day.date}T00:00:00Z`).getUTCDay()]!, sub: shortDate(day.date), name: dayLabel(day.date, today), strong: day.date === today,
            parts: [{ label: "Thao tác", value: day.count, color: day.date === today ? SERIES_COLORS.brand : SERIES_COLORS.blue }],
          }))} /> : <p className="rp-empty">Chưa có số liệu theo ngày.</p>}</div>
      </section>
      <section className="rp-card rp-narrow" aria-labelledby="rp-audit-kinds">
        <h2 id="rp-audit-kinds">Theo loại thao tác</h2>
        <div className="rp-facets">{kinds.map((key) => { const text = AUDIT_KINDS[key], count = kindCount(key); return <button key={key} type="button" className="rp-facet rp-facet-icon" aria-pressed={kind === key} style={vars({ "--tone": text.color, "--soft": text.soft })} onClick={() => setKind(kind === key ? "" : key)}>
          <span className="rp-facet-tile" aria-hidden="true"><Icon name={text.icon} /></span><span>{text.label}</span><span className="rp-facet-bar" aria-hidden="true"><i style={{ width: `${(count / kindMax) * 100}%` }} /></span><b>{countText(count)}</b>
        </button>; })}</div>
      </section>
    </div>
    <div className="rp-row rp-row-top">
      <section className="rp-card rp-wider" aria-labelledby="rp-audit-title">
        <div className="rp-card-head rp-card-tools"><h2 id="rp-audit-title">Dòng thời gian <span className="rp-count">{countText(data.total)}</span></h2>
          <div className="rp-card-actions"><SearchBox id="rp-audit-q" value={q} onChange={setQ} label="Tìm trong nhật ký" placeholder="Người thực hiện, thao tác, nội dung" wide />
            {(q || kind || actor) && <button type="button" className="rp-reset" onClick={() => { setQ(""); setKind(""); setActor(""); }}>Xóa bộ lọc</button>}</div></div>
        {filtered.length > 0 && <p className="rp-head-meta">Đang lọc: <b style={{ color: "var(--rp-ink)" }}>{filtered.join(" · ")}</b></p>}
        {data.items.length ? auditDays(data.items).map((group) => <div key={group.day} className="rp-timeline-day">
          <h3><span>{dayLabel(group.day, today)}</span>{dayCounts.has(group.day) && <span>{countText(dayCounts.get(group.day)!)} thao tác</span>}</h3>
          <ul className="rp-timeline">{group.items.map((entry) => { const text = AUDIT_KINDS[entry.kind] ?? AUDIT_KINDS.other; return <li key={entry.id}>
            <time dateTime={entry.at}>{updatedText(entry.at).slice(0, 5)}</time>
            <div className="rp-timeline-entry" style={vars({ "--tone": text.color })}><i aria-hidden="true" />
              <span><b>{entry.action}</b><KindChip kind={entry.kind} /></span>
              <span className="rp-timeline-summary">{entry.summary}</span>
              <span className="rp-timeline-actor"><Avatar name={entry.actorName} tint={actorTint(entry.actorRole)} size="sm" />{entry.actorName}{entry.actorRole ? ` · ${entry.actorRole}` : ""}</span></div>
          </li>; })}</ul>
        </div>) : <p className="rp-empty">Không có thao tác phù hợp.</p>}
        <Pager total={data.total} page={page} pageSize={data.pageSize} setPage={setPage} unit="thao tác" byTime />
      </section>
      <div className="rp-side rp-narrow">
        <section className="rp-card" aria-labelledby="rp-audit-actors">
          <h2 id="rp-audit-actors">Người thực hiện</h2>
          {data.actorCounts.length ? <div className="rp-actors">{data.actorCounts.map((item) => { const tint = actorTint(item.role); return <button key={item.name} type="button" className="rp-actor" aria-pressed={actor === item.name} style={vars({ "--tone": tint[1], "--soft": tint[0] })} onClick={() => setActor(actor === item.name ? "" : item.name)}>
            <Avatar name={item.name} tint={tint} size="lg" /><span><span><b>{item.name}</b>{item.role && <small>{item.role}</small>}</span><span className="rp-facet-bar" aria-hidden="true"><i style={{ width: `${(item.count / actorTotal) * 100}%` }} /></span></span><b>{countText(item.count)}</b>
          </button>; })}</div> : <p className="rp-empty">Chưa có thao tác nào được ghi.</p>}
        </section>
        <section className="rp-info" aria-label="Nhật ký ghi những gì"><span aria-hidden="true"><Icon name="shield" /></span>
          <div><b>Nhật ký ghi những gì</b><span>Thay đổi dữ liệu và cấu hình, gửi thông báo, xem bảng điểm và xuất báo cáo có tên sinh viên.</span><span>Lưu 1 năm; không lưu nội dung dữ liệu của sinh viên. Lịch sử đăng nhập xem ở Tài khoản.</span></div></section>
      </div>
    </div>
  </>;
}

const AUDIT_PAGE = 10;
/**
 * scoped: a cố vấn học tập, whose log holds their own actions and those about the students of their classes (the API
 * scopes it, user 2026-11-07: "Của mình + lớp mình").
 */
export function AuditLogPage({ heading, scoped }: { heading?: ReactNode; scoped: boolean }) {
  const [q, setQ] = useState("");
  const [actor, setActor] = useState("");
  const [kind, setKind] = useState<"" | AuditKind>("");
  const [page, setPage] = usePageFor(`${q}|${actor}|${kind}`);
  const params = new URLSearchParams({ page: String(page), pageSize: String(AUDIT_PAGE) });
  if (q) params.set("q", q);
  if (actor) params.set("actor", actor);
  if (kind) params.set("kind", kind);
  const state = useReport<AuditPage>(`${AUDIT_API}?${params}`);
  return <>
    <PageHead heading={heading} meta={scoped ? "Ai đã làm gì, lúc nào: thao tác của bạn và các thao tác liên quan đến sinh viên các lớp bạn phụ trách." : "Ai đã làm gì, lúc nào."} />
    <Loading state={state}>{(data) => <AuditView data={data} kind={kind} setKind={setKind} actor={actor} setActor={setActor} q={q} setQ={setQ} page={page} setPage={setPage} today={vietnamDay(new Date().toISOString())} />}</Loading>
  </>;
}

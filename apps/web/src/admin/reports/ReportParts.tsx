// Pieces the report pages share: chips, avatars and links, the page head with its filters, search, export, pager and the pick panel.

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Icon } from "../common/admin-account-shared";
import { studentProfileLink } from "../admin-navigation";
import { meaningClass, meaningOf } from "../../shared/display-format";
import { nameInitials } from "../../shared/person-name";
import type { TableSort } from "../common/table-sort";
import { downloadExcel, useDebounced, type ReportFilterState, type ReportState } from "./admin-report-api";
import { countText, percent, type BarPart } from "./admin-report-charts";
import type { AuditKind, ReportHead, ReportOptions, ReportTerm } from "./admin-report-types";
import { AUDIT_KINDS, advisorScopeText, helpLines, termLabel, updatedText, vars, type HelpView, type Tone } from "./admin-report-text";

/* ------------------------------------------------------------------ shared pieces */

/** A level, fit or result word as a chip in its meaning's colour (one colour per word, display-format.ts). */
export function Word({ word }: { word: string | null | undefined }) {
  return word ? <span className={`rp-chip ${meaningClass(meaningOf(word))}`}>{word}</span> : null;
}
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`rp-badge rp-badge-${tone}`}>{children}</span>;

const TINTS = [["#e9effc", "#2456a6"], ["#e3f4f3", "#0f6b68"], ["#f6e9f6", "#7d2b7b"], ["#fff3d9", "#8f5a00"], ["#fbeef1", "#921631"]] as const;
/** The colours of a person's avatar: always the same for the same person. */
function tintOf(seed: string): readonly [string, string] {
  let hash = 0;
  for (const letter of seed) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
  return TINTS[hash % TINTS.length]!;
}
/** The initials of a person in a round mark (decorative: the name stands beside it). */
export function Avatar({ name, seed, tint, size }: { name: string; seed?: string; tint?: readonly [string, string]; size?: "sm" | "lg" }) {
  const [background, color] = tint ?? tintOf(seed ?? name);
  return <span className={`rp-avatar${size ? ` rp-avatar-${size}` : ""}`} aria-hidden="true" style={{ background, color }}>{nameInitials(name) || "?"}</span>;
}
export const Rank = ({ index, square = false }: { index: number; square?: boolean }) =>
  <span className={`rp-rank${index < 3 ? " rp-rank-top" : ""}${square ? " rp-rank-square" : ""}`} aria-hidden="true">{index + 1}</span>;

const plainClick = (event: MouseEvent) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
/** A link to another page of the portal through the workspace navigation; a middle click or Ctrl+click still opens a new tab. */
export function PageLink({ to, navigate, children, label }: { to: string; navigate: (path: string) => void; children: ReactNode; label?: string }) {
  return <a className="rp-link" href={to} aria-label={label} onClick={(event) => { if (plainClick(event)) { event.preventDefault(); navigate(to); } }}>{children}</a>;
}
/** "Xem hồ sơ" (user, 2026-10-31): the student's details on the Sinh viên page. */
export const ProfileLink = ({ userId, name, navigate }: { userId: string; name: string; navigate: (path: string) => void }) =>
  <PageLink to={studentProfileLink(userId)} navigate={navigate} label={`Xem hồ sơ của ${name}`}>Xem hồ sơ</PageLink>;

/** Khóa, Ngành, Chuyên ngành in the head of every report (AD-REPORT-11 Lọc dữ liệu); "Xóa bộ lọc" while one is set. */
export function HeadFilters({ filters, setFilters, options }: { filters: ReportFilterState; setFilters: (next: ReportFilterState) => void; options: ReportOptions | null }) {
  const specialties = (options?.specialties ?? []).filter((item) => !filters.major || !item.majorCode || item.majorCode === filters.major);
  const any = Boolean(filters.cohort || filters.major || filters.specialty);
  return <>
    <label className="rp-field">Khóa<select id="rp-cohort" value={filters.cohort} onChange={(event) => setFilters({ ...filters, cohort: event.target.value })}><option value="">Tất cả</option>{(options?.cohorts ?? []).map((cohort) => <option key={cohort} value={cohort}>{cohort}</option>)}</select></label>
    <label className="rp-field">Ngành<select id="rp-major" value={filters.major} onChange={(event) => {
      const major = event.target.value;
      const keep = (options?.specialties ?? []).some((item) => item.code === filters.specialty && (!major || !item.majorCode || item.majorCode === major));
      setFilters({ ...filters, major, specialty: keep ? filters.specialty : "" });
    }}><option value="">Tất cả</option>{(options?.majors ?? []).map((major) => <option key={major.code} value={major.code}>{major.name}</option>)}</select></label>
    <label className="rp-field">Chuyên ngành<select id="rp-specialty" value={filters.specialty} onChange={(event) => setFilters({ ...filters, specialty: event.target.value })}><option value="">Tất cả</option>{specialties.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
    {any && <button type="button" className="rp-reset" onClick={() => setFilters({ ...filters, cohort: "", major: "", specialty: "" })}>Xóa bộ lọc</button>}
  </>;
}

/**
 * The head of a report page: the portal's eyebrow and title (given by the workspace, which focuses the title on every
 * page change), one muted line under it, and on the right the filters and "Cách tính", whose panel opens under the head.
 */
export function PageHead({ heading, meta, filters, help, scope }: { heading?: ReactNode; meta: ReactNode; filters?: ReactNode; help?: readonly string[]; scope?: { classes: string[] } | null }) {
  const [open, setOpen] = useState(false);
  return <>
    <div className="am-page-heading rp-heading">
      <div className="rp-heading-text">{heading}<p className="rp-head-meta">{meta}</p></div>
      {(filters || help) && <div className="rp-head-actions" role="search" aria-label="Lọc dữ liệu thống kê">{filters}
        {help && <button type="button" className="rp-btn" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="info" />Cách tính</button>}</div>}
    </div>
    {scope && <p className="rp-scope">{advisorScopeText(scope.classes)}</p>}
    {open && help && <div className="rp-help"><b>Cách tính</b><ul>{help.map((line) => <li key={line}>{line}</li>)}</ul></div>}
  </>;
}

/** "Học kỳ đang học: HK1 2026–2027 · Cập nhật 09:15 21/11/2026"; the update time once the report is loaded. */
export const metaText = (head: ReportHead | null, studyTerm: ReportTerm | null) =>
  `Học kỳ đang học: ${termLabel(head?.studyTerm ?? studyTerm)}${head ? ` · Cập nhật ${updatedText(head.generatedAt)}` : ""}`;

export function Loading<T>({ state, children }: { state: ReportState<T>; children: (data: T) => ReactNode }) {
  if (state.data) return <div className={`rp-stack${state.loading ? " rp-refreshing" : ""}`} aria-busy={state.loading}>{children(state.data)}</div>;
  if (state.error) return <div className="rp-card rp-state"><p className="admin-error" role="alert">{state.error}</p><button type="button" className="rp-btn" onClick={state.retry}><Icon name="refresh" />Thử lại</button></div>;
  return <div className="rp-card rp-state" role="status">Đang tải thống kê…</div>;
}

/** "Tìm sinh viên" of a student list (AD-REPORT-10): applied when the person stops typing, or at once on Enter. */
export function SearchBox({ id, value, onChange, label = "Tìm sinh viên", placeholder = "MSSV hoặc họ tên", wide = false }: { id: string; value: string; onChange: (value: string) => void; label?: string; placeholder?: string; wide?: boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const settled = useDebounced(draft);
  useEffect(() => { if (settled.trim() !== value) onChange(settled.trim()); }, [settled]); // eslint-disable-line react-hooks/exhaustive-deps
  return <form role="search" aria-label={label} onSubmit={(event) => { event.preventDefault(); if (draft.trim() !== value) onChange(draft.trim()); }}>
    <label className="rp-field rp-field-search">{label}<span className={wide ? "rp-search rp-search-wide" : "rp-search"}><Icon name="search" /><input id={id} type="search" value={draft} maxLength={120} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)} /></span></label>
  </form>;
}

/** Downloads an Excel export (AD-REPORT-03/05/07) and says what happened, in Vietnamese. */
export function ExportButton({ url, fallbackName }: { url: string; fallbackName: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true); setMessage(null);
    try { const name = await downloadExcel(url, fallbackName); setMessage({ ok: true, text: `Đã tải ${name}.` }); }
    catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Không xuất được file. Vui lòng thử lại." }); }
    finally { setBusy(false); }
  };
  return <div className="rp-export">
    <button type="button" className="rp-btn rp-btn-primary" disabled={busy} onClick={() => void run()}><Icon name="download" />{busy ? "Đang xuất…" : "Xuất Excel"}</button>
    {message && <span className={message.ok ? "rp-export-ok" : "rp-export-error"} role={message.ok ? "status" : "alert"}>{message.text}</span>}
  </div>;
}

/** "Hiển thị 1–8 trong 84 sinh viên" and the two page buttons of a list. */
export function Pager({ total, page, pageSize, setPage, unit, byTime = false }: { total: number; page: number; pageSize: number; setPage: (page: number) => void; unit: string; byTime?: boolean }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = (page - 1) * pageSize + 1, to = Math.min(total, page * pageSize);
  return <div className="rp-pager">
    <span role="status">{total ? `Hiển thị ${countText(from)}–${countText(to)} trong ${countText(total)} ${unit}` : `Không có ${unit} nào`}</span>
    <div><button type="button" className="rp-btn rp-btn-small" disabled={page <= 1} onClick={() => setPage(page - 1)}>{byTime ? "Mới hơn" : "Trước"}</button>
      <span>Trang {countText(page)}/{countText(pages)}</span>
      <button type="button" className="rp-btn rp-btn-small" disabled={page >= pages} onClick={() => setPage(page + 1)}>{byTime ? "Cũ hơn" : "Sau"}</button></div>
  </div>;
}

/** A student as every list shows one: the initials, the name and a line under it. */
export const Who = ({ name, sub, seed, tint, mono = false }: { name: string; sub: string; seed: string; tint?: readonly [string, string]; mono?: boolean }) =>
  <span className="rp-who"><Avatar name={name} seed={seed} tint={tint} /><span><b>{name}</b><small className={mono ? "rp-code" : undefined}>{sub}</small></span></span>;
/** "9900000001 · K29 · Công nghệ phần mềm": what is known of a student, in one line. */
export const studentLine = (...parts: (string | null | undefined)[]) => parts.filter((part): part is string => Boolean(part)).join(" · ");

/** The page of a list that goes back to 1 whenever its filters change. */
export function usePageFor(key: string): [number, (page: number) => void] {
  const [state, setState] = useState({ key, page: 1 });
  return [state.key === key ? state.page : 1, (page: number) => setState({ key, page })];
}
export const sortQuery = (sort: TableSort) => (sort ? { sort: sort.key, dir: sort.direction } : {});

/** A donut's legend: one row per part with its count and share. */
export function PartList({ parts, total, ranges }: { parts: readonly (BarPart & { range?: string })[]; total: number; ranges?: boolean }) {
  return <ul className="rp-donut-legend">{parts.map((part) => <li key={part.label}><i style={{ background: part.color }} aria-hidden="true" />
    <span>{part.label}{ranges && part.range && <> <small>{part.range}</small></>}</span><b>{countText(part.value)}</b><small>{percent(part.value, total)}%</small></li>)}</ul>;
}

export const KindChip = ({ kind }: { kind: AuditKind }) => {
  const text = AUDIT_KINDS[kind] ?? AUDIT_KINDS.other;
  return <span className="rp-timeline-kind" style={vars({ "--soft": text.soft, "--ink": text.ink })}>{text.label}</span>;
};

/** The picked item of a ranking, with what is known of it and the students behind it. */
export function PickPanel({ id, eyebrow, title, code, tiles, children }: { id: string; eyebrow: string; title: string; code?: string; tiles: { label: string; value: number; tone: Tone }[]; children: ReactNode }) {
  return <section className="rp-card rp-half" aria-labelledby={id}>
    <div><p className="rp-pick-eyebrow">{eyebrow}</p><h2 id={id} className="rp-pick-title">{title}</h2>{code && <p className="rp-code">{code}</p>}</div>
    <div className="rp-pick-tiles">{tiles.map((tile) => <div key={tile.label} className={`rp-pick-tile rp-tone-${tile.tone}`}><b>{countText(tile.value)}</b><span>{tile.label}</span></div>)}</div>
    {children}
  </section>;
}

/** The students behind a picked skill or course: who, one line about them, a status and the way to their details. */
export function People<T extends { userId: string; name: string }>({ state, empty, title, navigate, row }: {
  state: ReportState<{ items: T[] }> | null; empty: string; title: (count: number) => string; navigate: (path: string) => void; row: (item: T) => { sub: string; badge: ReactNode };
}) {
  if (!state) return null;
  if (!state.data) return state.error ? <div className="rp-state"><p className="admin-error" role="alert">{state.error}</p><button type="button" className="rp-btn" onClick={state.retry}><Icon name="refresh" />Thử lại</button></div> : <p className="rp-empty" role="status">Đang tải danh sách sinh viên…</p>;
  const items = state.data.items;
  return <div className={state.loading ? "rp-stack rp-refreshing" : "rp-stack"} aria-busy={state.loading}>
    <h3 className="rp-sub-title">{title(items.length)}</h3>
    {items.length ? <ul className="rp-people" tabIndex={0} aria-label={title(items.length)}>{items.map((item, index) => { const cell = row(item); return <li key={`${item.userId}-${index}`}>
      <Avatar name={item.name} seed={item.userId} /><span><b>{item.name}</b><small>{cell.sub}</small></span>
      <span className="rp-people-end">{cell.badge}<ProfileLink userId={item.userId} name={item.name} navigate={navigate} /></span></li>; })}</ul> : <p className="rp-empty">{empty}</p>}
  </div>;
}

export type Shell = { heading?: ReactNode; filters: ReportFilterState; setFilters: (next: ReportFilterState) => void; options: ReportOptions | null; navigate: (path: string) => void };
/** The filters a page without a search box sends: the search of the student lists never narrows the aggregate pages. */
export const scopeFilters = (filters: ReportFilterState): ReportFilterState => ({ ...filters, q: "" });
export const headOf = (shell: Shell, view: HelpView, head: ReportHead | null) =>
  <PageHead heading={shell.heading} meta={metaText(head, shell.options?.studyTerm ?? null)} scope={shell.options?.scope}
    filters={<HeadFilters filters={shell.filters} setFilters={shell.setFilters} options={shell.options} />} help={helpLines(view, head)} />;

// The search that picks single students as the recipients of an announcement.

import { useEffect, useRef, useState } from "react";
import { Icon } from "../common/admin-account-shared";
import { ANNOUNCEMENT_STUDENTS_MAX, type RecipientStudent } from "../../shared/notification-types";
import { nameInitials } from "../../shared/person-name";
import { announcementRequest } from "./announcement-api";
import { STUDENT_RESULTS, number, searchStatus, studentLine } from "./announcement-text";

/**
 * "Chọn từng sinh viên": a search over the students an announcement can reach (GET /students: name, MSSV or class, tones
 * ignored), a list to tick, and the picked students kept whole (the results change with every search), at most 200.
 */
export function StudentPicker({ picked, onChange, disabled }: { picked: RecipientStudent[]; onChange: (next: RecipientStudent[]) => void; disabled: boolean }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RecipientStudent[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The list is asked again a moment after typing stops; the last answer stays on screen meanwhile.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setFailed(false);
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ limit: String(STUDENT_RESULTS) });
      const words = query.trim().slice(0, 80);
      if (words) params.set("q", words);
      announcementRequest<{ items?: RecipientStudent[] }>(`/students?${params}`, { signal: controller.signal })
        .then((data) => {
          if (controller.signal.aborted) return;
          setResults(Array.isArray(data.items) ? data.items : []); setLoading(false);
        }, () => { if (!controller.signal.aborted) { setResults(null); setFailed(true); setLoading(false); } });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, attempt]);
  const ids = new Set(picked.map((student) => student.id));
  const full = picked.length >= ANNOUNCEMENT_STUDENTS_MAX;
  const toggle = (student: RecipientStudent) => onChange(ids.has(student.id)
    ? picked.filter((item) => item.id !== student.id)
    : full ? picked : [...picked, student]);
  const search = useRef<HTMLInputElement>(null);
  const pickedList = useRef<HTMLUListElement>(null);
  // Keyboard focus after the next render: the button that was pressed is gone by then.
  const focusNext = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useEffect(() => { const target = focusNext.current; focusNext.current = null; target?.()?.focus(); });
  const unpick = (student: RecipientStudent, index: number) => {
    // The next student's ×, else the previous one, else the search box once nobody is left.
    focusNext.current = () => pickedList.current?.querySelectorAll<HTMLElement>(".an-chip-x")[Math.min(index, picked.length - 2)] ?? search.current;
    toggle(student);
  };
  const status = loading ? "Đang tìm sinh viên…" : searchStatus(query, results?.length ?? null, failed);
  // Enter in the search box or on a result's checkbox never sends the announcement (browsers submit the form on Enter in a
  // checkbox; Space ticks it). Buttons keep their Enter.
  return <div className="an-picker" onKeyDown={(event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
    <div className="an-picker-find">
      <label className="an-search-label" htmlFor="an-student-search">Tìm sinh viên</label>
      <div className="an-search-box">
        <Icon name="search" />
        <input id="an-student-search" ref={search} type="search" maxLength={80} autoComplete="off" placeholder="Họ tên, MSSV hoặc lớp…" value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="an-find-status">
        <p className="an-hint" role="status" aria-live="polite">{status}</p>
        {failed && <button type="button" className="am-outline an-small-btn" onClick={() => { setAttempt((n) => n + 1); search.current?.focus(); }}><Icon name="refresh" /> Thử lại</button>}
      </div>
      {results && results.length > 0 && <ul className={`an-results${loading ? " an-results-stale" : ""}`} aria-label="Kết quả tìm sinh viên">
        {results.map((student) => {
          const on = ids.has(student.id);
          return <li key={student.id}>
            <label className={`an-pick-row${on ? " an-pick-on" : ""}`}>
              <input type="checkbox" checked={on} disabled={disabled || (!on && full)} onChange={() => toggle(student)} />
              <span className="an-avatar" aria-hidden="true">{nameInitials(student.name) || "SV"}</span>
              <span className="an-pick-text"><strong>{student.name}</strong><small>{studentLine(student)}</small></span>
              {!student.hasEmail && <span className="an-nomail">Chưa có email</span>}
            </label>
          </li>;
        })}
      </ul>}
    </div>
    <div className="an-picked-box">
      <div className="an-picked-head">
        <strong>Đã chọn {number(picked.length)} sinh viên</strong>
        {picked.length > 0 && <button type="button" className="am-outline an-small-btn" disabled={disabled}
          onClick={() => { focusNext.current = () => search.current; onChange([]); }}>Bỏ chọn tất cả</button>}
      </div>
      {picked.length
        ? <ul className="an-picked" ref={pickedList} aria-label="Sinh viên đã chọn">{picked.map((student, index) => <li key={student.id}>
          <span className="an-avatar an-avatar-sm" aria-hidden="true">{nameInitials(student.name) || "SV"}</span>
          <span className="an-pick-text"><strong>{student.name}</strong><small>{studentLine(student)}{student.hasEmail ? "" : " · chưa có email"}</small></span>
          <button type="button" className="an-chip-x" aria-label={`Bỏ chọn ${student.name}`} title="Bỏ chọn" disabled={disabled} onClick={() => unpick(student, index)}><Icon name="close" /></button>
        </li>)}</ul>
        : <p className="an-picked-empty">Chưa chọn sinh viên nào. Đánh dấu sinh viên trong danh sách kết quả để thêm vào đây.</p>}
      {full && <p className="an-hint an-hint-warn">Đã đủ {number(ANNOUNCEMENT_STUDENTS_MAX)} sinh viên, mức tối đa cho một thông báo.</p>}
    </div>
  </div>;
}

// The conversations of Trợ lý AI: the list (wide), the selector (narrow), the delete question and Tìm cuộc trò chuyện.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AssistantSearchResult, AssistantThread } from "./assistant-types";
import { Icon } from "../common/student-icons";
import { isAdvisorView } from "../common/advisor-view";
import { MAX_SEARCH_CHARS, matchRanges, searchWords, titleHas } from "./assistant-search";
import { assistantApi } from "./assistant-api";

/**
 * Who started a conversation the student did not (byAdvisor): "Cố vấn học tập tạo" when the API names the role advisor,
 * "Cán bộ Khoa tạo" otherwise (a Khoa admin may ask in a student's page too, 2026-11-03).
 */
export const threadAuthorTag = (thread: Pick<AssistantThread, "createdByRole">) =>
  (thread.createdByRole === "advisor" ? "Cố vấn học tập tạo" : "Cán bộ Khoa tạo");

const ZONE = "Asia/Ho_Chi_Minh";
const dayOf = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: ZONE });
/** When a conversation was last used: "14:05" today, "Hôm qua", "27/10" this year, "27/10/2025" before (Vietnam time). */
export function threadTimeLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = dayOf(date), today = dayOf(now);
  if (day === today) return date.toLocaleTimeString("vi-VN", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" });
  if (day === dayOf(new Date(now.getTime() - 86_400_000))) return "Hôm qua";
  const [year, month, dayOfMonth] = day.split("-");
  return year === today.slice(0, 4) ? `${dayOfMonth}/${month}` : `${dayOfMonth}/${month}/${year}`;
}

/** "Xóa cuộc trò chuyện này? [Xóa] [Hủy]" under the conversation; Esc cancels. */
export function DeleteConfirm({ onConfirm, onCancel }: { onConfirm: () => Promise<string | null>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmButton = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  // The safe choice takes focus (the copy that is hidden at this width cannot take it).
  useEffect(() => { cancel.current?.focus(); }, []);
  // A failed delete gives Xóa back its focus (lost while it was disabled), to try again.
  useEffect(() => { if (error) confirmButton.current?.focus(); }, [error]);
  const confirm = async () => {
    setBusy(true); setError("");
    const problem = await onConfirm();
    // On success the conversation and this question are gone.
    if (problem) { setError(problem); setBusy(false); }
  };
  return <div className="as-confirm" role="group" aria-label="Xác nhận xóa cuộc trò chuyện"
    onKeyDown={(event) => { if (event.key === "Escape" && !busy) { event.stopPropagation(); onCancel(); } }}>
    <p>Xóa cuộc trò chuyện này?</p>
    <div className="as-confirm-actions">
      <button type="button" ref={confirmButton} className="sw-primary as-small" disabled={busy} onClick={() => void confirm()}>{busy ? "Đang xóa…" : "Xóa"}</button>
      <button type="button" ref={cancel} className="sw-outline as-small" disabled={busy} onClick={onCancel}>Hủy</button>
    </div>
    {error && <p className="as-confirm-error" role="alert">{error}</p>}
  </div>;
}

export type ListProps = {
  threads: AssistantThread[] | null;
  listError: string;
  onReloadList: () => void;
  selectedId: string | null;
  confirming: string | null;
  now: Date;
  onSelect: (id: string | null) => void;
  onNew: () => void;
  onAskDelete: (id: string, opener: HTMLElement) => void;
  onCancelDelete: () => void;
  onDelete: (id: string) => Promise<string | null>;
  /** Tìm cuộc trò chuyện; none in tests of other parts. */
  search?: ThreadSearch;
};

function ListState({ threads, listError, onReloadList }: Pick<ListProps, "threads" | "listError" | "onReloadList">) {
  if (threads) return threads.length ? null : <p className="as-list-note">{isAdvisorView()
    ? "Bạn chưa hỏi Trợ lý AI trong trang của sinh viên này. Ở đây bạn chỉ thấy các cuộc trò chuyện mình tạo."
    : "Chưa có cuộc trò chuyện nào. Câu hỏi đầu tiên của bạn sẽ mở một cuộc trò chuyện mới."}</p>;
  return listError
    ? <div className="as-list-note as-list-problem" role="alert"><p>Chưa tải được các cuộc trò chuyện. {listError}</p>
      <button type="button" className="sw-outline as-small" onClick={onReloadList}><Icon name="refresh" />Thử lại</button></div>
    : <p className="as-list-note" role="status">Đang tải các cuộc trò chuyện…</p>;
}

/** Wide screens: the conversations, newest first. */
export function ThreadList(props: ListProps) {
  const { threads, selectedId, confirming, now } = props;
  // A cố vấn học tập or a Khoa admin deletes nothing of the student's (policy 2026-11-03).
  const advisorView = isAdvisorView();
  return <section className="sw-panel as-threads" aria-labelledby="as-threads-title">
    <h2 id="as-threads-title">Cuộc trò chuyện</h2>
    <button type="button" className="sw-primary as-new" onClick={props.onNew}><Icon name="plus" />Cuộc trò chuyện mới</button>
    {props.search && threads && threads.length > 0 && <SearchBox search={props.search} id="as-search-wide" />}
    {props.search?.results ? <SearchResults search={props.search} selectedId={selectedId} now={now} onSelect={props.onSelect} /> : <ListState {...props} />}
    {!props.search?.results && threads && threads.length > 0 && <ul className="as-thread-list">
      {threads.map((thread) => {
        const current = thread.id === selectedId;
        // The question goes under the conversation it deletes, which stays in view; Hủy gives focus back to its button.
        return <li key={thread.id} className={`as-thread${current ? " is-current" : ""}`}>
          <div className="as-thread-row">
            <button type="button" className="as-thread-open" aria-current={current ? "true" : undefined} onClick={() => props.onSelect(thread.id)}>
              <span className="as-thread-title">{thread.title}</span>
              {thread.byAdvisor && !advisorView && <span className="as-thread-tag">{threadAuthorTag(thread)}</span>}
              <time className="as-thread-time" dateTime={thread.updatedAt}>{threadTimeLabel(thread.updatedAt, now)}</time>
            </button>
            {!advisorView && <button type="button" className="as-thread-delete" aria-label={`Xóa cuộc trò chuyện: ${thread.title}`} title="Xóa cuộc trò chuyện"
              aria-expanded={confirming === thread.id} onClick={(event) => props.onAskDelete(thread.id, event.currentTarget)}><Icon name="trash" /></button>}
          </div>
          {confirming === thread.id && <DeleteConfirm onConfirm={() => props.onDelete(thread.id)} onCancel={props.onCancelDelete} />}
        </li>;
      })}
    </ul>}
  </section>;
}

/** Below 900px: the conversations as a selector above the chat. */
export function ThreadPicker(props: ListProps) {
  const { threads, selectedId, confirming, now } = props;
  const advisorView = isAdvisorView();
  const selected = threads?.find((thread) => thread.id === selectedId) ?? null;
  const [searching, setSearching] = useState(false);
  const search = props.search;
  const closeSearch = () => { setSearching(false); search?.onQuery(""); };
  return <div className="as-picker">
    <div className="as-picker-row">
      <label className="as-picker-select">
        <span className="sr-only">Chọn cuộc trò chuyện</span>
        <select value={selectedId ?? ""} onChange={(event) => props.onSelect(event.target.value || null)}>
          <option value="">Cuộc trò chuyện mới</option>
          {selectedId && !selected && <option value={selectedId}>Cuộc trò chuyện đang mở</option>}
          {threads?.map((thread) => <option key={thread.id} value={thread.id}>{thread.title} · {threadTimeLabel(thread.updatedAt, now)}{thread.byAdvisor && !advisorView ? ` · ${threadAuthorTag(thread)}` : ""}</option>)}
        </select>
      </label>
      {search && threads && threads.length > 0 && <button type="button" className="sw-outline as-picker-search" aria-label="Tìm cuộc trò chuyện"
        title="Tìm cuộc trò chuyện" aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))}><Icon name="search" /></button>}
      {selected && !advisorView && <button type="button" className="sw-outline as-picker-delete" aria-label={`Xóa cuộc trò chuyện: ${selected.title}`} title="Xóa cuộc trò chuyện"
        aria-expanded={confirming === selected.id} onClick={(event) => props.onAskDelete(selected.id, event.currentTarget)}><Icon name="trash" /></button>}
      <button type="button" className="sw-primary as-picker-new" onClick={props.onNew}><Icon name="plus" /><span>Cuộc trò chuyện mới</span></button>
    </div>
    {searching && search && <div className="as-picker-find">
      <SearchBox search={search} id="as-search-narrow" autoFocus onEscape={closeSearch} />
      {search.results && <SearchResults search={search} selectedId={selectedId} now={now} onSelect={(id) => { closeSearch(); props.onSelect(id); }} />}
    </div>}
    {selected && confirming === selected.id && <DeleteConfirm onConfirm={() => props.onDelete(selected.id)} onCancel={props.onCancelDelete} />}
    {!threads && <ListState {...props} />}
  </div>;
}

/* -------------------------------------------------------------------- search */

/** How long typing pauses before the server is asked; the titles are filtered at once. */
export const SEARCH_DELAY_MS = 300;

/** Tìm cuộc trò chuyện (2026-11-09), shared by the list (wide) and the selector (narrow). */
export type ThreadSearch = {
  query: string;
  onQuery: (query: string) => void;
  /** The folded words of the search (assistant-search.ts); [] while it is too short to look for. */
  words: string[];
  /** null without a search; else the matches, in the list's order. */
  results: AssistantSearchResult[] | null;
  /** "titles": the titles so far, the server is being asked; "all": titles and messages; "titles-only": the server did not answer. */
  scope: "titles" | "all" | "titles-only";
};

/**
 * The results of a search from the list and the server's answer (undefined: not answered yet; null: failed). The list's
 * own copies are shown, in its order, so a conversation deleted meanwhile is left out.
 */
export function searchResults(threads: readonly AssistantThread[] | null, words: readonly string[],
  server: readonly AssistantSearchResult[] | null | undefined): Pick<ThreadSearch, "results" | "scope"> {
  if (!words.length) return { results: null, scope: "titles" };
  const list = threads ?? [];
  if (server) {
    const pieces = new Map(server.map((result) => [result.thread.id, result.snippet]));
    return { results: list.filter((thread) => pieces.has(thread.id)).map((thread) => ({ thread, snippet: pieces.get(thread.id) ?? null })), scope: "all" };
  }
  return { results: list.filter((thread) => titleHas(thread.title, words)).map((thread) => ({ thread, snippet: null })),
    scope: server === null ? "titles-only" : "titles" };
}

export function useThreadSearch(threads: AssistantThread[] | null): ThreadSearch {
  const [query, setQuery] = useState("");
  const words = searchWords(query);
  const key = words.join(" ");
  const [found, setFound] = useState<{ key: string; results: AssistantSearchResult[] | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      assistantApi.search(key, controller.signal).then(
        (data) => { if (!controller.signal.aborted) setFound({ key, results: data.results }); },
        () => { if (!controller.signal.aborted) setFound({ key, results: null }); });
    }, SEARCH_DELAY_MS);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key]);
  return { query, onQuery: setQuery, words, ...searchResults(threads, words, found?.key === key ? found.results : undefined) };
}

/** The text with the words of a search marked. */
export function Highlight({ text, words }: { text: string; words: readonly string[] }) {
  const ranges = matchRanges(text, words);
  if (!ranges.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([start, end], index) => {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<mark key={index} className="as-hit">{text.slice(start, end)}</mark>);
    at = end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

function SearchBox({ search, id, autoFocus = false, onEscape }: { search: ThreadSearch; id: string; autoFocus?: boolean; onEscape?: () => void }) {
  return <div className="as-search" role="search">
    <label htmlFor={id} className="sr-only">Tìm cuộc trò chuyện</label>
    <Icon name="search" />
    <input id={id} type="search" value={search.query} maxLength={MAX_SEARCH_CHARS} placeholder="Tìm cuộc trò chuyện…" autoComplete="off" spellCheck={false}
      autoFocus={autoFocus} onChange={(event) => search.onQuery(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        if (search.query) search.onQuery(""); else onEscape?.();
      }} />
    {search.query && <button type="button" className="as-search-clear" aria-label="Xóa nội dung tìm kiếm" title="Xóa nội dung tìm kiếm"
      onClick={() => { search.onQuery(""); document.getElementById(id)?.focus(); }}><Icon name="close" /></button>}
  </div>;
}

function SearchResults({ search, selectedId, now, onSelect }: { search: ThreadSearch; selectedId: string | null; now: Date; onSelect: (id: string) => void }) {
  const results = search.results ?? [];
  const asked = search.query.trim();
  const advisorView = isAdvisorView();
  return <div className="as-search-results">
    <p className="sr-only" role="status" aria-live="polite">{search.scope === "titles" ? ""
      : results.length ? `Tìm thấy ${results.length} cuộc trò chuyện.` : "Không tìm thấy cuộc trò chuyện nào."}</p>
    {results.length > 0 && <ul className="as-thread-list" aria-label={`Kết quả tìm “${asked}”`}>
      {results.map(({ thread, snippet }) => {
        const current = thread.id === selectedId;
        return <li key={thread.id} className={`as-thread${current ? " is-current" : ""}`}>
          <button type="button" className="as-thread-open" aria-current={current ? "true" : undefined} onClick={() => onSelect(thread.id)}>
            <span className="as-thread-title"><Highlight text={thread.title} words={search.words} /></span>
            {snippet && <span className="as-thread-snippet"><Highlight text={snippet} words={search.words} /></span>}
            {thread.byAdvisor && !advisorView && <span className="as-thread-tag">{threadAuthorTag(thread)}</span>}
            <time className="as-thread-time" dateTime={thread.updatedAt}>{threadTimeLabel(thread.updatedAt, now)}</time>
          </button>
        </li>;
      })}
    </ul>}
    {!results.length && <p className="as-list-note">{search.scope === "titles" ? "Đang tìm trong các cuộc trò chuyện…"
      : `Không có cuộc trò chuyện nào chứa “${asked}”.`}</p>}
    {search.scope === "titles-only" && <p className="as-list-note">Chưa tìm được trong nội dung các cuộc trò chuyện; kết quả chỉ theo tên.</p>}
  </div>;
}

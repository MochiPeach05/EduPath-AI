import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { takeQueuedQuestion } from "./assistant-handoff";
import { ASSISTANT_MAX_QUESTION, type AssistantMessage, type AssistantMessageStatus, type AssistantThread, type AssistantThreadsResponse } from "./assistant-types";
import { Icon } from "../common/student-icons";
import "./student-assistant.css";
import { assistantErrorMessage, errorText, codeOf, json, assistantApi, isAnswerPending, watchAnswer } from "./assistant-api";
import { STARTER_QUESTIONS, readSuggestions, offeredQuestions, lastQuestion } from "./assistant-questions";
import { type ThreadSearch, useThreadSearch, type ListProps, ThreadList, ThreadPicker } from "./AssistantThreadList";
import { AnswerItem } from "./AssistantAnswerItem";
import { Composer } from "./AssistantComposer";

// "Trợ lý AI" (STU-CHAT-01..05, 2026-10-28): a chat with EduPath AI about the student's skill gaps, roadmap, recommended
// courses, careers and self-study resources. The conversations are listed on the left (a selector above the chat below
// 900px). A question is queued for the local Gemma worker; while its answer waits or is written the page reads it about
// once a second and shows the text as it grows. A finished answer cites its sources ([n]) and can be rated. Above the
// question box the server's suggested next questions (2026-10-29) send in one click.

/** How often an answer that waits or is being written is read again. */
export const ANSWER_POLL_MS = 1000;
/** While the AI is offline a queued answer cannot start, so it is read less often. */
export const ANSWER_IDLE_POLL_MS = 10_000;
/** The list (and whether the AI is online) is read again this often while the page is visible. */
const LIST_REFRESH_MS = 30_000;
/** The open conversation, kept for this tab: a source link leaves the page, and coming back opens it again. */
const OPEN_THREAD_KEY = "edupath.assistant.thread";

export const OFFLINE_NOTICE = "Trợ lý AI đang tạm ngưng. Câu hỏi vẫn được lưu và sẽ được trả lời khi hệ thống AI hoạt động trở lại.";

/* ------------------------------------------------------------------- helpers */

const time = (iso: string) => {
  const value = Date.parse(iso);
  return Number.isNaN(value) ? 0 : value;
};
/** Newest conversation first. */
export const newestFirst = (threads: readonly AssistantThread[]) => [...threads].sort((a, b) => time(b.updatedAt) - time(a.updatedAt));
const withThread = (threads: readonly AssistantThread[], thread: AssistantThread) => newestFirst([thread, ...threads.filter((item) => item.id !== thread.id)]);

function storedThread(): string | null {
  try { return window.sessionStorage.getItem(OPEN_THREAD_KEY); } catch { return null; }
}
function storeThread(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(OPEN_THREAD_KEY, id);
    else window.sessionStorage.removeItem(OPEN_THREAD_KEY);
  } catch { /* only a convenience */ }
}

/* ---------------------------------------------------------------------- data */

/** GET /threads as the page keeps it: the suggestions read (readSuggestions), [] when the server sends none. */
type ThreadsState = Required<AssistantThreadsResponse>;
type Conversation = { threadId: string; messages: AssistantMessage[] };
type ActionError = { messageId: string; text: string };
export type Announcement = { text: string; n: number };

/** The conversations and the open one, shared by the page and the small chat of the corner robot (StudentAssistantMini.tsx). */
export function useAssistant() {
  // The list is read again every 30 s, when the student comes back to the tab and when an answer is finished, for
  // workerOnline, the suggested questions and other tabs' changes.
  const [list, setList] = useState<ThreadsState | null>(null);
  const [listError, setListError] = useState("");
  const [listRevision, setListRevision] = useState(0);
  // Local changes since a list request started: its answer would undo them, so it is read again instead.
  const changes = useRef(0);
  useEffect(() => {
    let controller: AbortController | undefined;
    let requestedAt = 0;
    const load = () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      const seen = changes.current;
      requestedAt = Date.now();
      assistantApi.threads(request.signal).then((data) => {
        if (request.signal.aborted) return;
        if (seen !== changes.current) { load(); return; }
        const next: ThreadsState = { threads: newestFirst(data.threads), workerOnline: data.workerOnline === true, suggestions: readSuggestions(data.suggestions) };
        setList((current) => (current && json(current) === json(next) ? current : next));
        setListError("");
      }, (error: unknown) => { if (!request.signal.aborted) setListError(errorText(error)); });
    };
    load();
    const refresh = () => {
      if (document.visibilityState === "visible" && Date.now() - requestedAt >= 5000) load();
    };
    const timer = window.setInterval(refresh, LIST_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [listRevision]);
  const workerOnline = list?.workerOnline ?? true;
  const online = useRef(workerOnline);
  useEffect(() => { online.current = workerOnline; }, [workerOnline]);

  const [selectedId, setSelectedId] = useState<string | null>(storedThread);
  const selected = useRef(selectedId);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const loaded = useRef(conversation);
  useEffect(() => { loaded.current = conversation; }, [conversation]);
  const [loadError, setLoadError] = useState("");
  const [loadRevision, setLoadRevision] = useState(0);
  const forceLoad = useRef(false);
  const [sending, setSending] = useState(false);
  const sendingNow = useRef(false);
  const [sendError, setSendError] = useState("");
  const [actionError, setActionError] = useState<ActionError | null>(null);

  const select = useCallback((id: string | null) => {
    selected.current = id;
    setSelectedId(id);
    storeThread(id);
    setLoadError(""); setSendError(""); setActionError(null);
  }, []);
  const reloadConversation = useCallback(() => { forceLoad.current = true; setLoadRevision((n) => n + 1); }, []);
  const dropThread = useCallback((id: string) => {
    changes.current += 1;
    setList((current) => current && { ...current, threads: current.threads.filter((thread) => thread.id !== id) });
    setConversation((current) => (current?.threadId === id ? null : current));
    if (selected.current === id) select(null);
  }, [select]);
  const replaceMessage = useCallback((message: AssistantMessage) => {
    setConversation((current) => {
      if (!current || current.threadId !== message.threadId) return current;
      const index = current.messages.findIndex((item) => item.id === message.id);
      if (index < 0 || json(current.messages[index]) === json(message)) return current;
      return { ...current, messages: current.messages.map((item, i) => (i === index ? message : item)) };
    });
  }, []);

  // The open conversation, read when it is opened (not again when it was just started here).
  useEffect(() => {
    if (!selectedId) return;
    if (loaded.current?.threadId === selectedId && !forceLoad.current) return;
    forceLoad.current = false;
    const controller = new AbortController();
    assistantApi.thread(selectedId, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setConversation({ threadId: selectedId, messages: data.messages });
      setList((current) => current && current.threads.some((thread) => thread.id === data.thread.id)
        ? { ...current, threads: withThread(current.threads, data.thread) } : current);
    }, (error: unknown) => {
      if (controller.signal.aborted) return;
      // Deleted meanwhile (or a conversation remembered from earlier that is gone): back to a new conversation.
      if (codeOf(error) === "thread_not_found") dropThread(selectedId);
      else setLoadError(errorText(error));
    });
    return () => controller.abort();
  }, [selectedId, loadRevision, dropThread]);

  const shown = selectedId && conversation?.threadId === selectedId ? conversation : null;
  const pendingId = shown?.messages.find((message) => message.role === "assistant" && isAnswerPending(message.status))?.id ?? null;
  // Read the answer that waits or is being written until it is final; a new thread or leaving the page stops it.
  useEffect(() => {
    if (!pendingId) return;
    const controller = new AbortController();
    watchAnswer(pendingId, {
      signal: controller.signal, onUpdate: replaceMessage, onGone: reloadConversation,
      interval: (last) => (last?.status === "queued" && !online.current ? ANSWER_IDLE_POLL_MS : ANSWER_POLL_MS),
    });
    return () => controller.abort();
  }, [pendingId, replaceMessage, reloadConversation]);

  // Screen readers hear when an answer they waited for is finished, not every piece of it; the list (with the suggested
  // questions, which follow what the student has asked) is read again then.
  const [announcement, setAnnouncement] = useState<Announcement>({ text: "", n: 0 });
  const statuses = useRef<{ threadId: string | null; byId: Map<string, AssistantMessageStatus> }>({ threadId: null, byId: new Map() });
  useEffect(() => {
    const before = statuses.current;
    if (shown && before.threadId === shown.threadId) {
      let finished = false;
      for (const message of shown.messages) {
        const was = before.byId.get(message.id);
        if (message.role !== "assistant" || !was || !isAnswerPending(was) || isAnswerPending(message.status)) continue;
        const text = message.status === "completed" ? "Trợ lý đã trả lời xong câu hỏi của bạn."
          : message.status === "failed" ? "Chưa trả lời được câu hỏi này." : "Câu trả lời đã dừng.";
        setAnnouncement((current) => ({ text, n: current.n + 1 }));
        finished = true;
      }
      if (finished) setListRevision((n) => n + 1);
    }
    statuses.current = { threadId: shown?.threadId ?? null, byId: new Map(shown?.messages.map((message) => [message.id, message.status] as const)) };
  }, [shown]);

  const send = async (text: string): Promise<boolean> => {
    const content = text.trim();
    const problem = !content ? "empty_message" : content.length > ASSISTANT_MAX_QUESTION ? "message_too_long" : pendingId ? "answer_pending" : null;
    if (problem) { setSendError(assistantErrorMessage(problem)); return false; }
    if (sendingNow.current) return false;
    sendingNow.current = true;
    setSending(true); setSendError(""); setActionError(null);
    const threadId = selectedId;
    changes.current += 1;
    try {
      let messages: AssistantMessage[];
      if (!threadId) {
        const data = await assistantApi.start(content);
        messages = data.messages;
        setList((current) => current && { ...current, threads: withThread(current.threads, data.thread) });
        // The new conversation opens, unless the student has meanwhile opened another one.
        if (selected.current === null) {
          const opened = { threadId: data.thread.id, messages: data.messages };
          loaded.current = opened;
          setConversation(opened);
          select(data.thread.id);
        }
      } else {
        const data = await assistantApi.ask(threadId, content);
        messages = data.messages;
        setConversation((current) => (current?.threadId === threadId ? { ...current, messages: [...current.messages, ...data.messages] } : current));
        const at = data.messages[0]?.createdAt ?? new Date().toISOString();
        setList((current) => current && { ...current, threads: newestFirst(current.threads.map((thread) => (thread.id === threadId ? { ...thread, updatedAt: at } : thread))) });
      }
      // An answer the server gave at once (e.g. what to set up first) is finished already: the suggestions follow it.
      if (messages.some((message) => message.role === "assistant" && !isAnswerPending(message.status))) setListRevision((n) => n + 1);
      return true;
    } catch (error) {
      const code = codeOf(error);
      if (code === "thread_not_found" && threadId) dropThread(threadId);
      // Another tab asked meanwhile: show that answer and wait for it.
      if (code === "answer_pending") reloadConversation();
      setSendError(errorText(error));
      return false;
    } finally {
      sendingNow.current = false;
      setSending(false);
    }
  };

  const remove = async (id: string): Promise<string | null> => {
    changes.current += 1;
    try { await assistantApi.remove(id); } catch (error) { if (codeOf(error) !== "thread_not_found") return errorText(error); }
    dropThread(id);
    return null;
  };

  const [retrying, setRetrying] = useState<string | null>(null);
  const retry = async (id: string): Promise<boolean> => {
    if (retrying) return false;
    setRetrying(id); setActionError(null);
    try {
      replaceMessage((await assistantApi.retry(id)).message);
      return true;
    } catch (error) {
      if (codeOf(error) !== "not_failed") { setActionError({ messageId: id, text: errorText(error) }); return false; }
      // Already asked again (e.g. in another tab): show where that answer is.
      try { replaceMessage((await assistantApi.message(id)).message); } catch { reloadConversation(); }
      return true;
    } finally {
      setRetrying(null);
    }
  };

  const rating = useRef<string | null>(null);
  const rate = async (message: AssistantMessage, value: 1 | -1) => {
    if (rating.current) return;
    rating.current = message.id;
    const next = message.feedback === value ? null : value;
    setActionError(null);
    replaceMessage({ ...message, feedback: next });
    try { replaceMessage((await assistantApi.feedback(message.id, next)).message); }
    catch { replaceMessage(message); setActionError({ messageId: message.id, text: "Chưa lưu được đánh giá của bạn. Vui lòng thử lại." }); }
    finally { rating.current = null; }
  };

  return {
    threads: list?.threads ?? null, listError: list ? "" : listError, onReloadList: () => setListRevision((n) => n + 1), workerOnline,
    // A list that cannot be read offers the fallback questions; one still loading offers none yet.
    suggestions: list ? list.suggestions : listError ? [] : null,
    selectedId, messages: shown?.messages ?? null, loadError, onReloadConversation: reloadConversation, onSelect: select,
    onSend: send, sending, sendError, onDelete: remove, onRetry: retry, retrying, onRate: rate, actionError, announcement,
  };
}

/* ---------------------------------------------------------------------- view */

/**
 * How much of the welcome the chat holds without a scrollbar (user 2026-11-09: the AI icon had gone from a 1536×696 window
 * that had room for it): all of it, else without the AI icon, else without the lead sentence too. Measured on the chat
 * itself, so a short window and the notice that Trợ lý AI is paused both count, whatever the width makes the questions
 * wrap to. Sets data-fit on the welcome ("full", "no-icon", "bare"; student-assistant.css hides by it).
 */
export function fitWelcome(welcome: HTMLElement, scroll: HTMLElement): string {
  const overflows = () => scroll.scrollHeight > scroll.clientHeight + 1;
  for (const fit of ["full", "no-icon", "bare"]) {
    welcome.dataset.fit = fit;
    if (!overflows()) break;
  }
  return welcome.dataset.fit ?? "full";
}

function Welcome({ onAsk, busy }: { onAsk: (question: string) => void; busy: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const welcome = ref.current;
    const scroll = welcome?.closest<HTMLElement>(".as-scroll");
    if (!welcome || !scroll) return;
    const fit = () => { fitWelcome(welcome, scroll); };
    fit();
    // The chat's own size changes with the window and with the notice above it; the welcome's with the fonts.
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(fit);
      observer.observe(scroll);
    }
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; observer?.disconnect(); };
  }, []);
  return <div className="as-welcome" ref={ref}>
    <span className="as-welcome-icon" aria-hidden="true"><Icon name="spark" /></span>
    <h2>Chào bạn, hôm nay bạn muốn hỏi gì?</h2>
    <p>Trợ lý AI trả lời dựa trên hồ sơ, kết quả đánh giá năng lực và lộ trình học tập của bạn. Bạn có thể chọn một câu hỏi gợi ý hoặc tự nhập câu hỏi bên dưới.</p>
    <ul className="as-starters" aria-label="Câu hỏi gợi ý">
      {STARTER_QUESTIONS.map((starter) => <li key={starter.text}>
        <button type="button" className="as-starter" disabled={busy} onClick={() => onAsk(starter.text)}>
          <Icon name={starter.icon} /><span>{starter.text}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}

export type AssistantViewProps = {
  threads: AssistantThread[] | null;
  listError: string;
  onReloadList: () => void;
  workerOnline: boolean;
  /** The suggested next questions of GET /threads ([]: none sent, FALLBACK_SUGGESTIONS are offered); null while the list loads. */
  suggestions: readonly string[] | null;
  selectedId: string | null;
  /** The open conversation, oldest first; null while it loads. */
  messages: AssistantMessage[] | null;
  loadError: string;
  onReloadConversation: () => void;
  onSelect: (id: string | null) => void;
  onSend: (text: string) => Promise<boolean>;
  sending: boolean;
  sendError: string;
  onDelete: (id: string) => Promise<string | null>;
  onRetry: (messageId: string) => Promise<boolean>;
  retrying: string | null;
  onRate: (message: AssistantMessage, value: 1 | -1) => void;
  actionError: ActionError | null;
  announcement: Announcement;
  /** Tìm cuộc trò chuyện (useThreadSearch); absent: no search box. */
  search?: ThreadSearch;
  /** The clock of the dates in the list (tests). */
  now?: Date;
};

/** The page from its data: the list, the chat and the question box. */
export function AssistantView(props: AssistantViewProps) {
  const { threads, workerOnline, selectedId, messages, loadError, sending, actionError, announcement } = props;
  const now = props.now ?? new Date();
  const [confirming, setConfirming] = useState<string | null>(null);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const shownThread = useRef<string | null>(null);
  const shownCount = useRef(0);
  const pending = messages?.some((message) => message.role === "assistant" && isAnswerPending(message.status)) ?? false;

  // A conversation opens at its last question, and a new question scrolls to itself: an answer longer than the chat is
  // read from its start. While the student stays at the end, the answer being written keeps in view.
  const count = messages?.length ?? 0;
  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area) return;
    if (!messages) { area.scrollTop = 0; return; }
    const jump = shownThread.current !== selectedId || count > shownCount.current;
    shownThread.current = selectedId;
    shownCount.current = count;
    if (jump) {
      const questions = area.querySelectorAll<HTMLElement>(".as-question");
      const last = questions[questions.length - 1];
      // Past the end the browser stops at the end, so a short last answer simply shows the end.
      area.scrollTop = last ? last.offsetTop - 16 : area.scrollHeight;
      atEnd.current = area.scrollHeight - area.scrollTop - area.clientHeight < 48;
    } else if (atEnd.current) {
      area.scrollTop = area.scrollHeight;
    }
  }, [messages, count, selectedId]);

  const listProps: ListProps = {
    threads, listError: props.listError, onReloadList: props.onReloadList, selectedId, confirming, now, ...(props.search ? { search: props.search } : {}),
    onSelect: (id) => { setConfirming(null); props.onSelect(id); },
    onNew: () => { setConfirming(null); props.onSelect(null); input.current?.focus(); },
    onAskDelete: (id, opener) => { deleteOpener.current = opener; setConfirming(id); },
    onCancelDelete: () => { setConfirming(null); deleteOpener.current?.focus(); },
    onDelete: async (id) => {
      const problem = await props.onDelete(id);
      if (!problem) { setConfirming(null); input.current?.focus(); }
      return problem;
    },
  };
  const retry = (id: string) => { void props.onRetry(id).then((queued) => { if (queued) input.current?.focus(); }); };

  // The starters are disabled while a question is sent (the suggested questions step aside), which drops their focus: the
  // question box takes it.
  const ask = (question: string) => { void props.onSend(question).then(() => input.current?.focus()); };
  // Not the question just asked, nor on a new conversation the starter questions it already shows.
  const asked = messages ? lastQuestion(messages) : null;
  const suggestions = props.suggestions === null ? []
    : offeredQuestions(props.suggestions, selectedId === null ? STARTER_QUESTIONS.map((starter) => starter.text) : asked ? [asked] : []);

  let chat: ReactNode;
  if (selectedId === null) chat = <Welcome busy={sending} onAsk={ask} />;
  else if (messages) chat = <ol className="as-messages" aria-label="Nội dung cuộc trò chuyện">
    {messages.map((message) => message.role === "user"
      ? <li key={message.id} className="as-question"><span className="sr-only">Bạn hỏi: </span>{message.content}</li>
      : <AnswerItem key={message.id} message={message} workerOnline={workerOnline} retrying={props.retrying === message.id}
        error={actionError?.messageId === message.id ? actionError.text : null} onRetry={retry} onRate={props.onRate} />)}
  </ol>;
  else if (loadError) chat = <div className="as-state" role="alert">
    <strong>Chưa tải được cuộc trò chuyện</strong><p>{loadError}</p>
    <button type="button" className="sw-outline as-small" onClick={props.onReloadConversation}><Icon name="refresh" />Thử lại</button>
  </div>;
  else chat = <div className="as-state" role="status"><p>Đang tải cuộc trò chuyện…</p></div>;

  return <div className="as-page">
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement.text && <span key={announcement.n}>{announcement.text}</span>}</p>
    <ThreadList {...listProps} />
    <ThreadPicker {...listProps} />
    <section className="sw-panel as-chat" aria-label="Trò chuyện với Trợ lý AI">
      {!workerOnline && <div className="as-offline" role="status"><Icon name="info" /><p>{OFFLINE_NOTICE}</p></div>}
      <div ref={scroller} className="as-scroll" onScroll={(event) => {
        const area = event.currentTarget;
        atEnd.current = area.scrollHeight - area.scrollTop - area.clientHeight < 48;
      }}>{chat}</div>
      <Composer input={input} pending={pending} waiting={selectedId !== null && !messages} sending={sending} error={props.sendError} onSend={props.onSend}
        suggestions={suggestions} onAsk={ask} />
    </section>
  </div>;
}

/**
 * A question left by "Hỏi nhanh Trợ lý AI" on Tổng quan (assistant-handoff.ts): taken once on mount, then sent in a new
 * conversation as soon as the conversation list has answered (or failed), so the new thread joins the list.
 */
function useQueuedQuestion({ threads, listError, selectedId, onSelect, onSend }: ReturnType<typeof useAssistant>) {
  const queued = useRef<string | null>(null);
  useEffect(() => {
    const question = takeQueuedQuestion();
    if (!question) return;
    queued.current = question;
    onSelect(null);
  }, [onSelect]);
  useEffect(() => {
    const question = queued.current;
    if (!question || selectedId !== null || (threads === null && !listError)) return;
    queued.current = null;
    void onSend(question);
  }, [threads, listError, selectedId, onSend]);
}

export default function StudentAssistant() {
  const assistant = useAssistant();
  useQueuedQuestion(assistant);
  const search = useThreadSearch(assistant.threads);
  return <AssistantView {...assistant} search={search} />;
}

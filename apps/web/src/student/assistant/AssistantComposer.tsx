// The question box of Trợ lý AI with the suggested next questions above it.
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ASSISTANT_MAX_QUESTION } from "./assistant-types";
import { Icon } from "../common/student-icons";

/** The character counter shows from here on. */
const COUNTER_FROM = Math.floor(ASSISTANT_MAX_QUESTION * 0.8);

/**
 * The suggested next questions above the box; one click asks one. Wide screens keep them to one line (user 2026-12-01, so
 * the chat keeps its height; the server lists the most useful first, so the ones that do not fit are left out); below
 * 900px they scroll sideways in one line.
 */
function Suggestions({ questions, disabled, onAsk, idPrefix = "as" }: {
  questions: readonly string[]; disabled: boolean; onAsk: (question: string) => void; idPrefix?: string;
}) {
  const list = useRef<HTMLUListElement>(null);
  const key = questions.join("\n");
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const fit = () => {
      const items = [...element.children] as HTMLElement[];
      for (const item of items) item.hidden = false;
      // In one line every chip has the same top, and all of them stay.
      const lines = [...new Set(items.map((item) => item.offsetTop))].sort((a, b) => a - b);
      for (const item of items) item.hidden = lines.length > 1 && item.offsetTop > lines[0];
    };
    fit();
    // Hiding chips changes only the height, so only a new width (or the web font arriving) fits them again.
    let width = element.clientWidth;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      fit();
    }) : null;
    observer?.observe(element);
    let active = true;
    void document.fonts?.ready.then(() => { if (active) fit(); });
    return () => { active = false; observer?.disconnect(); };
  }, [key]);
  return <div className="as-suggestions" role="group" aria-labelledby={`${idPrefix}-suggestions-label`}>
    <span id={`${idPrefix}-suggestions-label`} className="as-suggestions-label">Gợi ý</span>
    <ul ref={list} className="as-suggestion-list">
      {questions.map((question) => <li key={question}>
        <button type="button" className="as-suggestion" disabled={disabled} onClick={() => onAsk(question)}>{question}</button>
      </li>)}
    </ul>
  </div>;
}

/**
 * waiting: the open conversation still loads, so whether it waits for an answer is not known yet. The suggested questions
 * step aside while a question is sent or answered, and wait (disabled) while the conversation loads. idPrefix keeps the ids
 * of the corner robot's chat apart. One note stays under the box (user 2026-12-01 removed "Câu hỏi và câu trả lời được lưu
 * trong tài khoản của bạn; …").
 */
export function Composer({ input, pending, waiting, sending, error, onSend, suggestions, onAsk, idPrefix = "as" }: {
  input: RefObject<HTMLTextAreaElement | null>; pending: boolean; waiting: boolean; sending: boolean; error: string; onSend: (text: string) => Promise<boolean>;
  suggestions: readonly string[]; onAsk: (question: string) => void; idPrefix?: string;
}) {
  const [draft, setDraft] = useState("");
  // The box grows with the question (up to its max-height, then it scrolls).
  useLayoutEffect(() => {
    const area = input.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
  }, [draft, input]);
  const blocked = pending || waiting || sending;
  const submit = async () => {
    if (blocked || !draft.trim()) return;
    const text = draft;
    if (await onSend(text)) setDraft((current) => (current === text ? "" : current));
    // The button was disabled while sending, which drops its focus: the box takes it, for the next question or a fix.
    input.current?.focus();
  };
  const length = draft.length;
  const hint = pending ? "Bạn có thể gửi câu hỏi tiếp theo khi trợ lý trả lời xong." : "";
  return <form className="as-composer" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div className="as-composer-inner">
      {suggestions.length > 0 && !pending && !sending && <Suggestions questions={suggestions} disabled={waiting} onAsk={onAsk} idPrefix={idPrefix} />}
      {error && <p className="as-send-error" role="alert">{error}</p>}
      <div className="as-input">
        <label htmlFor={`${idPrefix}-question`} className="sr-only">Câu hỏi của bạn</label>
        {/* Clicking the pen puts the caret in the box. */}
        <label htmlFor={`${idPrefix}-question`} className="as-input-icon" aria-hidden="true"><Icon name="edit" /></label>
        <textarea id={`${idPrefix}-question`} ref={input} rows={1} value={draft} maxLength={ASSISTANT_MAX_QUESTION} placeholder="Nhập câu hỏi của bạn tại đây…"
          aria-describedby={hint ? `${idPrefix}-composer-hint ${idPrefix}-composer-notes` : `${idPrefix}-composer-notes`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends, Shift+Enter starts a new line; an input method still composing a word keeps its Enter.
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void submit();
          }} />
        <button type="submit" className="sw-primary as-send" disabled={blocked || !draft.trim()}>
          <Icon name="arrowUp" /><span className="as-send-label">{sending ? "Đang gửi…" : "Gửi câu hỏi"}</span>
        </button>
      </div>
      {(hint || length >= COUNTER_FROM) && <div className="as-composer-meta">
        {hint && <p id={`${idPrefix}-composer-hint`}>{hint}</p>}
        {length >= COUNTER_FROM && <p className={`as-counter${length >= ASSISTANT_MAX_QUESTION ? " is-full" : ""}`}>
          {length.toLocaleString("vi-VN")}/{ASSISTANT_MAX_QUESTION.toLocaleString("vi-VN")} ký tự</p>}
      </div>}
      <div id={`${idPrefix}-composer-notes`} className="as-notes">
        <p>Trợ lý AI có thể nhầm. Hãy kiểm tra lại với cố vấn học tập trước khi đăng ký học phần.</p>
      </div>
    </div>
  </form>;
}

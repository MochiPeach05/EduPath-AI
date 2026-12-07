// One answer of Trợ lý AI in the chat: its text as it is written, its sources and the feedback buttons.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { formatAnswer, safeHttpsUrl } from "./assistant-format";
import type { AssistantMessage, AssistantSource } from "./assistant-types";
import { Icon } from "../common/student-icons";
import { portalLink } from "../common/portal-link";
import { isAnswerPending } from "./assistant-api";

/** The thumbs of the feedback buttons, in the line style of ui-icon.tsx; down is up turned over. */
function Thumb({ down = false }: { down?: boolean }) {
  return <svg className="ep-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path transform={down ? "rotate(180 12 12)" : undefined} d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
  </svg>;
}

function Dots() {
  return <span className="as-dots" aria-hidden="true"><i /><i /><i /></span>;
}

function Sources({ sources, highlighted, chips }: { sources: readonly AssistantSource[]; highlighted: number | null; chips: RefObject<Map<number, HTMLElement>> }) {
  return <div className="as-sources">
    <span className="as-sources-label">Nguồn</span>
    <ul className="as-source-list">
      {sources.map((source) => {
        const keep = (element: HTMLElement | null) => {
          if (element) chips.current.set(source.n, element);
          else chips.current.delete(source.n);
        };
        const className = `as-source${highlighted === source.n ? " is-highlighted" : ""}`;
        const label = <><span className="as-source-n">{source.n}</span><span className="as-source-title">{source.title}</span></>;
        const page = portalLink(source.link);
        const address = page ? null : source.link && safeHttpsUrl(source.link);
        return <li key={source.n}>
          {page ? <a ref={keep} className={className} href={page}>{label}</a>
            : address ? <a ref={keep} className={className} href={address} target="_blank" rel="noopener noreferrer">{label}<Icon name="arrowUpRight" /><span className="sr-only"> (mở trong tab mới)</span></a>
              : <span ref={keep} className={className} tabIndex={-1}>{label}</span>}
        </li>;
      })}
    </ul>
  </div>;
}

type AnswerProps = {
  message: AssistantMessage;
  workerOnline: boolean;
  retrying: boolean;
  error: string | null;
  onRetry: (id: string) => void;
  onRate: (message: AssistantMessage, value: 1 | -1) => void;
};

/** An answer of the assistant, as it waits, is written, is finished or failed. */
export function AnswerItem({ message, workerOnline, retrying, error, onRetry, onRate }: AnswerProps) {
  // [n] in the text points at source chip n: it lights up for a moment and takes focus.
  const [highlight, setHighlight] = useState<{ n: number; at: number } | null>(null);
  const chips = useRef(new Map<number, HTMLElement>());
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), 2400);
    return () => clearTimeout(timer);
  }, [highlight]);
  const cite = (n: number) => {
    setHighlight({ n, at: Date.now() });
    const chip = chips.current.get(n);
    chip?.scrollIntoView({ block: "nearest" });
    chip?.focus({ preventScroll: true });
  };
  const { status, content } = message;
  const pending = isAnswerPending(status);
  let body: ReactNode;
  if (status === "completed") {
    body = <div className="as-answer-text">{formatAnswer(content, { sources: message.sources, onCite: cite })}</div>;
  } else if (pending && content.trim()) {
    body = <div className="as-answer-text">{formatAnswer(content)}<Dots /></div>;
  } else if (pending) {
    body = status === "queued" && !workerOnline
      ? <p className="as-waiting"><Icon name="clock" />Câu hỏi đã được lưu và đang chờ trả lời.</p>
      : <p className="as-typing"><Dots />Trợ lý đang soạn câu trả lời…</p>;
  } else if (status === "failed") {
    body = <div className="as-failed">
      <p>Chưa trả lời được câu hỏi này.</p>
      <button type="button" className="sw-outline as-small" disabled={retrying} onClick={() => onRetry(message.id)}><Icon name="refresh" />{retrying ? "Đang gửi lại…" : "Thử lại"}</button>
    </div>;
  } else {
    body = <p className="as-stopped">Câu trả lời này đã dừng trước khi hoàn tất.</p>;
  }
  return <li className={`as-answer as-answer-${status}`} aria-busy={pending || undefined}>
    <span className="as-avatar" aria-hidden="true"><Icon name="spark" /></span>
    <div className="as-answer-body">
      <span className="sr-only">Trợ lý trả lời: </span>
      {body}
      {status === "completed" && message.sources.length > 0 && <Sources sources={message.sources} highlighted={highlight?.n ?? null} chips={chips} />}
      {status === "completed" && <div className="as-feedback" role="group" aria-label="Đánh giá câu trả lời">
        <button type="button" className="as-rate as-rate-up" aria-pressed={message.feedback === 1} aria-label="Câu trả lời hữu ích" title="Câu trả lời hữu ích"
          onClick={() => onRate(message, 1)}><Thumb /></button>
        <button type="button" className="as-rate as-rate-down" aria-pressed={message.feedback === -1} aria-label="Câu trả lời chưa hữu ích" title="Câu trả lời chưa hữu ích"
          onClick={() => onRate(message, -1)}><Thumb down /></button>
      </div>}
      {error && <p className="as-action-error" role="alert">{error}</p>}
    </div>
  </li>;
}

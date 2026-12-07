// The small chat of the corner robot (AssistantRobot.tsx; 2026-11-30, user: "khi người dùng ấn vào thì một cửa sổ nhỏ hiện
// ra nó giống với trợ lý AI á"): the same Trợ lý AI as its page (useAssistant of StudentAssistant.tsx: the same
// conversations, the open one shared with the page), drawn narrow: the open conversation, the starter questions on a new
// one, the suggested questions and the question box. "Mở trang Trợ lý AI" opens the page at the same conversation.
import { useEffect, useLayoutEffect, useRef } from "react";
import { OFFLINE_NOTICE, useAssistant } from "./StudentAssistant";
import { AnswerItem } from "./AssistantAnswerItem";
import { Composer } from "./AssistantComposer";
import { STARTER_QUESTIONS, lastQuestion, offeredQuestions } from "./assistant-questions";
import { isAnswerPending } from "./assistant-api";
import { Icon } from "../common/student-icons";

/** What the robot learns from the chat: whether an answer is being written, and when one has just been finished. */
export type MiniChatEvents = { onPendingChange: (pending: boolean) => void; onAnswered: () => void };

export default function StudentAssistantMini({ onClose, onOpenPage, onPendingChange, onAnswered }: MiniChatEvents & {
  onClose: () => void; onOpenPage: () => void;
}) {
  const assistant = useAssistant();
  const { selectedId, messages, workerOnline, sending, actionError, announcement } = assistant;
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const shownThread = useRef<string | null>(null);
  const shownCount = useRef(0);
  const pending = messages?.some((message) => message.role === "assistant" && isAnswerPending(message.status)) ?? false;

  useEffect(() => { onPendingChange(pending); }, [pending, onPendingChange]);
  useEffect(() => () => onPendingChange(false), [onPendingChange]);
  // useAssistant tells screen readers when an answer is finished (announcement.n grows): the robot cheers then.
  const heard = useRef(announcement.n);
  useEffect(() => {
    if (announcement.n === heard.current) return;
    heard.current = announcement.n;
    if (announcement.text.startsWith("Trợ lý đã trả lời")) onAnswered();
  }, [announcement, onAnswered]);
  useEffect(() => { input.current?.focus(); }, []);

  // As on the page: a conversation opens at its last question, and the answer being written stays in view at the end.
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
      area.scrollTop = last ? last.offsetTop - 12 : area.scrollHeight;
      atEnd.current = area.scrollHeight - area.scrollTop - area.clientHeight < 48;
    } else if (atEnd.current) {
      area.scrollTop = area.scrollHeight;
    }
  }, [messages, count, selectedId]);

  const ask = (question: string) => { void assistant.onSend(question).then(() => input.current?.focus()); };
  const asked = messages ? lastQuestion(messages) : null;
  const suggestions = assistant.suggestions === null ? []
    : offeredQuestions(assistant.suggestions, selectedId === null ? STARTER_QUESTIONS.map((starter) => starter.text) : asked ? [asked] : []);
  const retry = (id: string) => { void assistant.onRetry(id).then((queued) => { if (queued) input.current?.focus(); }); };

  let chat;
  if (selectedId === null) {
    chat = <div className="ar-welcome">
      <p className="ar-welcome-lead"><strong>Chào bạn!</strong> Mình là Trợ lý AI của EduPath AI, trả lời dựa trên hồ sơ, kết quả đánh giá năng lực và lộ trình học tập của bạn.</p>
      <ul className="ar-starters" aria-label="Câu hỏi gợi ý">
        {STARTER_QUESTIONS.slice(0, 4).map((starter) => <li key={starter.text}>
          <button type="button" className="ar-starter" disabled={sending} onClick={() => ask(starter.text)}>
            <Icon name={starter.icon} /><span>{starter.text}</span>
          </button>
        </li>)}
      </ul>
    </div>;
  } else if (messages) {
    chat = <ol className="as-messages" aria-label="Nội dung cuộc trò chuyện">
      {messages.map((message) => message.role === "user"
        ? <li key={message.id} className="as-question"><span className="sr-only">Bạn hỏi: </span>{message.content}</li>
        : <AnswerItem key={message.id} message={message} workerOnline={workerOnline} retrying={assistant.retrying === message.id}
          error={actionError?.messageId === message.id ? actionError.text : null} onRetry={retry} onRate={assistant.onRate} />)}
    </ol>;
  } else if (assistant.loadError) {
    chat = <div className="as-state" role="alert">
      <strong>Chưa tải được cuộc trò chuyện</strong><p>{assistant.loadError}</p>
      <button type="button" className="sw-outline ar-small" onClick={assistant.onReloadConversation}><Icon name="refresh" />Thử lại</button>
    </div>;
  } else {
    chat = <div className="as-state" role="status"><p>Đang tải cuộc trò chuyện…</p></div>;
  }

  return <>
    <header className="ar-head">
      <span className="ar-head-icon" aria-hidden="true"><Icon name="spark" /></span>
      <div className="ar-head-text">
        <h2 id="ar-title">Trợ lý AI</h2>
        <p>{workerOnline ? "Hỏi về kỹ năng, lộ trình và nghề nghiệp" : "Đang tạm ngưng trả lời"}</p>
      </div>
      <button type="button" className="ar-icon" aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới" disabled={selectedId === null}
        onClick={() => { assistant.onSelect(null); input.current?.focus(); }}><Icon name="plus" /></button>
      <button type="button" className="ar-icon" aria-label="Mở trang Trợ lý AI" title="Mở trang Trợ lý AI" onClick={onOpenPage}><Icon name="arrowUpRight" /></button>
      <button type="button" className="ar-icon" aria-label="Đóng Trợ lý AI" title="Đóng" onClick={onClose}><Icon name="close" /></button>
    </header>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement.text && <span key={announcement.n}>{announcement.text}</span>}</p>
    {!workerOnline && <div className="as-offline" role="status"><Icon name="info" /><p>{OFFLINE_NOTICE}</p></div>}
    <div ref={scroller} className="as-scroll ar-scroll" onScroll={(event) => {
      const area = event.currentTarget;
      atEnd.current = area.scrollHeight - area.scrollTop - area.clientHeight < 48;
    }}>{chat}</div>
    <Composer input={input} pending={pending} waiting={selectedId !== null && !messages} sending={sending} error={assistant.sendError}
      onSend={assistant.onSend} suggestions={suggestions} onAsk={ask} idPrefix="ar" />
  </>;
}

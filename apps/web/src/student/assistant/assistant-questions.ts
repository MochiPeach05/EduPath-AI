// The questions Trợ lý AI offers: the starters, the server's suggested next questions and the fallback ones.
import { ASSISTANT_MAX_QUESTION, type AssistantMessage } from "./assistant-types";

/** One starter question per function of the assistant, STU-CHAT-01..05 in order. */
export const STARTER_QUESTIONS = [
  { icon: "target", text: "Mình còn thiếu những kỹ năng nào cho vị trí nghề nghiệp mục tiêu?" },
  { icon: "route", text: "Học kỳ tới mình nên học những môn nào?" },
  { icon: "shield", text: "Điều kiện xét tốt nghiệp của khóa mình là gì?" },
  { icon: "help", text: "Vì sao lộ trình đề xuất các môn này cho mình?" },
  { icon: "book", text: "Mình nên tự học kỹ năng còn thiếu ở đâu?" },
] as const;

/**
 * The next questions offered above the question box when the server sends none (an older server): getting started first,
 * then the student's own results (2026-10-29, user: "ở trên khung đoạn nhập đoạn chat nên có các câu hỏi đề xuất").
 */
export const FALLBACK_SUGGESTIONS = [
  "Làm sao để import bảng điểm PDF?",
  "Làm sao để chạy Đánh giá năng lực?",
  "Điểm trung bình tích lũy của mình là bao nhiêu?",
  "Điều kiện xét tốt nghiệp của khóa mình là gì?",
] as const;
/** The most suggestions the server sends (assistant-types.ts). */
const MAX_SUGGESTIONS = 6;

/** Two questions are the same whatever their spacing, case or Unicode form (Vietnamese keyboards type either form). */
const questionKey = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("vi");

/** The server's suggestions as the page offers them: text only, each once, short enough to send, at most six. */
export function readSuggestions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const questions: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const text = item.replace(/\s+/g, " ").trim();
    const key = questionKey(text);
    if (!text || text.length > ASSISTANT_MAX_QUESTION || seen.has(key)) continue;
    seen.add(key);
    questions.push(text);
    if (questions.length === MAX_SUGGESTIONS) break;
  }
  return questions;
}

/**
 * The questions offered above the box: the server's suggestions (FALLBACK_SUGGESTIONS when it sends none) without those
 * in `skip`, the last question of the open conversation or the starter questions a new conversation already shows.
 */
export function offeredQuestions(suggestions: readonly string[], skip: readonly string[]): string[] {
  const skipped = new Set(skip.map(questionKey));
  return (suggestions.length ? suggestions : FALLBACK_SUGGESTIONS).filter((text) => !skipped.has(questionKey(text)));
}

/** The student's last question in a conversation (oldest first), or null. */
export function lastQuestion(messages: readonly AssistantMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i].role === "user") return messages[i].content;
  return null;
}

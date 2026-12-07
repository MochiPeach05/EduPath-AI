// Terms of Tổng quan: a term code with the label every student page writes, and the next term of the calendar.
import { nextCalendarTerm, vietnamToday } from "../roadmap/window.js";
import { termName } from "../term-name.js";
import type { OverviewResponse, OverviewTerm } from "./types.js";

const DAY = 24 * 3600 * 1000;

/* ------------------------------------------------------------------------ */
/* Terms */

/** "HK261" with its label "HK1 2026–2027", written the one way of every student page (user 2026-10-30: "Học kỳ đang được gọi theo 4 kiểu"). */
export const termRef = (code: string): OverviewTerm => ({ code, label: termName(code) });

/** The next term of the calendar (roadmap/window.ts) and how many days until it starts, in Vietnam time. */
export function nextTermOverview(now: Date): OverviewResponse["terms"]["next"] {
  const today = vietnamToday(now);
  const next = nextCalendarTerm(today);
  if (!next.term) return null;
  const daysUntil = Math.round((Date.parse(`${next.start}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
  return { ...termRef(next.term), start: next.start, end: next.end, daysUntil };
}

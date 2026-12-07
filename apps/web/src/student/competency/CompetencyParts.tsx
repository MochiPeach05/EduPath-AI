// Small parts shared by the sections of Đánh giá năng lực and Khoảng trống kỹ năng: badges, score bar, section frame.
import type { ReactNode } from "react";
import type { LevelCode } from "../../shared/competency-assessment-types";
import { LEVEL_THRESHOLDS, levelStep, levelText, type DisplayLevel } from "./competency-levels";
import { FIT_LABELS, fitStep, type FitLevel, type StatusTone, fitMeaning, levelMeaning } from "./competency-career";
import { meaningClass } from "../../shared/display-format";

export type CompetencyView = "competency" | "gap";

/** The term being studied and the one after it (studyTermOf, nextTermOf): "Sắp học" and overdue courses count from them. */
export type Terms = { study: string | null; next: string | null };

/* ------------------------------------------------------------ small parts */

/** Gridlines at the bounds of Trung bình, Khá, Giỏi and Xuất sắc. */
export const LEVEL_TICKS = [LEVEL_THRESHOLDS.basic, LEVEL_THRESHOLDS.good, LEVEL_THRESHOLDS.proficient, LEVEL_THRESHOLDS.excellent];
/** Gridlines and axis labels of the 0–100 bars: the ends and those bounds. */
export const SKILL_TICKS = [0, ...LEVEL_TICKS, 100];

/** Badges wear the colour of their word (levelMeaning, fitMeaning); a badge without a score keeps the dashed outline. */
export function LevelBadge({ level, label }: { level: LevelCode | DisplayLevel | null; label: string | null }) {
  const step = levelStep(level);
  const none = level === "no_evidence" || level === "upcoming" || level === "not_studied" || level === "no_score" || level === null;
  const meaning = levelMeaning(level);
  return <span className={`scomp-level scomp-level-${step}${none ? " scomp-level-none" : ""}${meaning !== "none" ? ` ${meaningClass(meaning)}` : ""}`}>
    <span className="scomp-pips" aria-hidden="true">{[1, 2, 3, 4, 5].map((pip) => <i key={pip} className={pip <= step ? "is-on" : undefined} />)}</span>
    {levelText(level, label)}
  </span>;
}
/** The fit level as a badge with the pips of LevelBadge (2026-10-22: "tương tự của phần đánh giá năng lực"). */
export function FitBadge({ level }: { level: FitLevel }) {
  const step = fitStep(level);
  const meaning = fitMeaning(level);
  return <span className={`scomp-level scomp-level-${step}${step === 0 ? " scomp-level-none" : ""}${meaning !== "none" ? ` ${meaningClass(meaning)}` : ""}`}>
    <span className="scomp-pips" aria-hidden="true">{[1, 2, 3, 4, 5].map((pip) => <i key={pip} className={pip <= step ? "is-on" : undefined} />)}</span>
    {FIT_LABELS[level]}
  </span>;
}
/** Score bar on the shared 0–100 scale; decorative, the number is printed beside it. */
export function ScoreBar({ score, level, ticks = [], threshold }: { score: number | null; level: LevelCode | null; ticks?: number[]; threshold?: number }) {
  const width = score === null ? 0 : Math.max(0, Math.min(100, score));
  return <span className={`scomp-bar${score === null ? " scomp-bar-empty" : ""}`} aria-hidden="true">
    {ticks.map((tick) => <i key={tick} className="scomp-bar-tick" style={{ left: `${tick}%` }} />)}
    {score !== null && <span className={`scomp-bar-fill scomp-fill-${levelStep(level)}`} style={{ width: `${width}%` }} />}
    {threshold !== undefined && <i className="scomp-bar-threshold" style={{ left: `${threshold}%` }} />}
  </span>;
}
export function StatusText({ tone, glyph, text }: { tone: StatusTone; glyph: string; text: string }) {
  return <span className={`scomp-status ${tone === "neutral" ? "scomp-status-neutral" : `sg-status-${tone}`}`}><span aria-hidden="true">{glyph}</span> {text}</span>;
}
export function Section({ id, title, children, className = "", description, aside }: { id: string; title: string; children: ReactNode; className?: string; description?: ReactNode; aside?: ReactNode }) {
  return <section id={id} tabIndex={-1} className={`sw-panel scomp-section ${className}`} aria-labelledby={`${id}-title`}>
    <div className="scomp-section-heading"><div><h2 id={`${id}-title`}>{title}</h2>{description && <p className="scomp-lead">{description}</p>}</div>{aside}</div>
    {children}
  </section>;
}

// The chunks of the knowledge index: their shape, the helpers that read catalog values, and how a text is packed into parts.
import { formatNumber } from "./guides.js";

/** Source kinds of the index, in the order the chunks are built. */
export const KNOWLEDGE_SOURCE_KINDS = ["guide", "career", "field", "skill", "course", "curriculum", "plan", "graduation", "resource"] as const;
export type KnowledgeSourceKind = (typeof KNOWLEDGE_SOURCE_KINDS)[number];
/** One chunk as the builder makes it; `link` is a page of the student portal ("#curriculum") or null. */
export type KnowledgeChunkInput = { sourceKind: KnowledgeSourceKind; sourceKey: string; title: string; content: string; link: string | null };

/** Longest content of a chunk (characters); longer texts are split at line boundaries. */
export const MAX_CHUNK_CHARS = 1500;

const TITLE_MAX = 260;

/* ------------------------------------------------------------------------ */
/* Text helpers */

/** One line of catalog text: control characters and runs of whitespace become one space; cut at `max` characters. */
export function clean(value: unknown, max = 600): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value).replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
export const toNumber = (value: unknown): number | null => {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return Number.isFinite(number) ? number : null;
};
export const toInteger = (value: unknown): number | null => {
  const number = toNumber(value);
  return number !== null && Number.isInteger(number) ? number : null;
};
export const arrayOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export const recordOf = (value: unknown): Record<string, unknown> =>
  (value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
/** A course code as the competency module compares them (course-state.ts courseKey, SQL upper(btrim(code))). */
export const codeKey = (value: unknown) => (typeof value === "string" ? value.trim().toUpperCase() : "");

export const percent = (weight: number) => `${formatNumber(Math.round(weight * 1000) / 10)}%`;

/* ------------------------------------------------------------------------ */
/* Chunks and parts */

/** Lines of a chunk under an optional heading; the heading is repeated ("… (tiếp theo):") when its lines go on in the next part. */
export type Block = { heading?: string; lines: string[] };

/** A line longer than `max` cut at spaces. */
function wrap(line: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = line;
  while (rest.length > max) {
    const space = rest.lastIndexOf(" ", max);
    const at = space > max / 2 ? space : max;
    pieces.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** The text of a chunk in parts of at most `max` characters, cut between lines; a heading stays with its first line. */
export function packParts(blocks: readonly Block[], max: number = MAX_CHUNK_CHARS): string[] {
  const parts: string[] = [];
  let lines: string[] = [];
  let size = 0;
  const flush = () => {
    if (lines.length) parts.push(lines.join("\n"));
    lines = [];
    size = 0;
  };
  const fits = (length: number) => size + (lines.length ? 1 : 0) + length <= max;
  const push = (line: string) => {
    size += (lines.length ? 1 : 0) + line.length;
    lines.push(line);
  };
  for (const block of blocks) {
    const heading = block.heading ? `${clean(block.heading, 300)}:` : null;
    const again = block.heading ? `${clean(block.heading, 300)} (tiếp theo):` : null;
    const body = block.lines.filter(Boolean).flatMap((line) => wrap(line, max - (again ? again.length + 1 : 0)));
    if (!body.length) continue;
    if (heading) {
      if (!fits(heading.length + 1 + body[0]!.length)) flush();
      push(heading);
    }
    for (const line of body) {
      if (!fits(line.length)) {
        flush();
        if (again) push(again);
      }
      push(line);
    }
  }
  flush();
  return parts;
}

/** The chunks of one item: one, or numbered parts "key", "key#2", … titled "… (phần 2/3)". */
export function chunksOf(sourceKind: KnowledgeSourceKind, sourceKey: string, title: string, link: string | null, blocks: readonly Block[]): KnowledgeChunkInput[] {
  const parts = packParts(blocks);
  const base = clean(title, TITLE_MAX) || sourceKey;
  return parts.map((content, index) => ({
    sourceKind,
    sourceKey: index === 0 ? sourceKey : `${sourceKey}#${index + 1}`,
    title: parts.length > 1 ? `${base} (phần ${index + 1}/${parts.length})` : base,
    content,
    link,
  }));
}

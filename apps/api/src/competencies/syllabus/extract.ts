// Đề cương chi tiết (AD-SYL-01…03, 2026-12-03): reads an uploaded Word (.docx) or PDF syllabus into plain text, finds the
// course code it is written for ("Mã học phần", else the file name, AD-SYL-03) and cuts the part the AI reads (AD-SYL-06):
// mô tả, mục tiêu and chuẩn đầu ra, then the start of the content outline, which names the tools and languages taught.
// Read from the 41 syllabi the user downloaded on 2026-12-02: the VLU template since HK2 2023–2024 puts "Mục tiêu và chuẩn
// đầu ra của học phần" (CLO table: Kiến thức / Kỹ năng / Mức độ tự chủ và trách nhiệm) before "Mô tả vắn tắt nội dung học
// phần"; some PDFs split each Vietnamese letter into its own text item, joined here by position; a few are scans (no text)
// or OCR text without accents, and one is a PDF pdf.js cannot open. Nothing but the text of the file is read.
import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";

const require = createRequire(import.meta.url);

export const SYLLABUS_CONTENT_TYPES = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
} as const;
export type SyllabusKind = keyof typeof SYLLABUS_CONTENT_TYPES;
/** A syllabus file at most this large (the biggest of the 41 downloaded ones, a scan, is 5.6 MB). */
export const SYLLABUS_MAX_BYTES = 10 * 1024 * 1024;
/** Pages read from a PDF: the English syllabi run to 63 pages; their outcomes come first. */
const MAX_PDF_PAGES = 120;
/** Characters of the part sent to the AI. */
export const EXCERPT_MAX = 12000;
/** Less meaningful text than this and the file counts as unreadable (a scan). */
const MIN_TEXT = 200;

export type SyllabusReading = {
  kind: SyllabusKind | null;
  /** ok: text read; unreadable: no text (a scan) or a file that cannot be opened; unsupported: not .docx/.pdf; too_large. */
  status: "ok" | "unreadable" | "unsupported" | "too_large";
  /** The file opened but its text could not be read at all (a damaged PDF). */
  broken: boolean;
  code: string | null;
  codeSource: "content" | "file_name" | null;
  name: string | null;
  excerpt: string;
};

/** "Đ" → "d", "ọ" → "o", one character for one: positions in the folded text are positions in the text (NFC). */
export function foldSameLength(text: string): string {
  let out = "";
  for (const char of text) {
    if (char === "đ" || char === "Đ") { out += "d"; continue; }
    const base = char.normalize("NFD")[0] ?? char;
    out += base.length === char.length ? base.toLowerCase() : char.toLowerCase();
  }
  return out.length === text.length ? out : text.toLowerCase();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodeXml = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
  if (entity[0] === "#") {
    const code = entity[1] === "x" || entity[1] === "X" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  }
  return ENTITIES[entity.toLowerCase()] ?? whole;
});

/**
 * The text of word/document.xml: the runs' text, a tab, a line break, a paragraph per line, table cells split by " | ".
 * The fallback copy of a text box (mc:Fallback) is left out, or its text would come twice.
 */
export function docxText(xml: string): string {
  const body = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "");
  let out = "";
  for (const match of body.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<\/w:p>|<\/w:tc>|<\/w:tr>/g)) {
    const tag = match[0];
    if (match[1] !== undefined) out += decodeXml(match[1]);
    else if (tag.startsWith("<w:tab")) out += "\t";
    else if (tag === "</w:tc>") out += " | ";
    else out += "\n";
  }
  return out;
}

export type PdfItem = { s: string; x: number; y: number; w: number; h: number };

/**
 * One PDF page as lines: items of about the same height on the page form a line, left to right, and a space goes between
 * two items only where the page leaves a gap (some PDFs give every Vietnamese letter its own item: "TR ƯỜ NG").
 */
export function pdfPageText(items: readonly PdfItem[]): string {
  const sorted = [...items].filter((item) => item.s).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfItem[][] = [];
  for (const item of sorted) {
    const line = lines.at(-1);
    const size = Math.max(4, item.h || 10);
    if (line && Math.abs(line[0]!.y - item.y) <= Math.max(2, size * 0.4)) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    let text = "";
    let end = -Infinity;
    for (const item of line) {
      const gap = item.x - end;
      if (text && gap > Math.max(0.8, (item.h || 10) * 0.12) && !/\s$/.test(text) && !/^\s/.test(item.s)) text += " ";
      text += item.s;
      end = Math.max(end, item.x + (item.w || 0));
    }
    return text;
  }).join("\n");
}

// pdf.js runs in a worker thread, one file at a time, and is stopped after 30 seconds.
const PDF_WORKER = `
const {parentPort,workerData}=require('node:worker_threads');
process.on('unhandledRejection',()=>{});
(async()=>{
  const {getDocument}=await import(workerData.module);
  const task=getDocument({data:new Uint8Array(workerData.pdf),isEvalSupported:false,disableFontFace:true,verbosity:0,stopAtErrors:false});
  try {
    const doc=await task.promise;
    const pages=[];
    const count=Math.min(doc.numPages,workerData.maxPages);
    for(let n=1;n<=count;n++){
      try {
        const page=await doc.getPage(n), content=await page.getTextContent();
        const items=[];
        for(const i of content.items){
          if(!('str' in i)||!i.str) continue;
          items.push({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width||0,h:Math.abs(i.transform[3])||Math.abs(i.transform[0])||10});
          if(items.length>30000) break;
        }
        pages.push(items);
        page.cleanup();
      } catch { pages.push([]); }
    }
    parentPort.postMessage({pages});
  } finally { await task.destroy(); }
})().catch(()=>parentPort.postMessage({error:'broken'}));`;

let pdfQueue: Promise<unknown> = Promise.resolve();

async function pdfPages(pdf: Buffer): Promise<PdfItem[][] | null> {
  const run = () => new Promise<PdfItem[][] | null>((resolve) => {
    const worker = new Worker(PDF_WORKER, { eval: true, execArgv: [],
      workerData: { pdf, maxPages: MAX_PDF_PAGES, module: require.resolve("pdfjs-dist/legacy/build/pdf.mjs").replace(/\\/g, "/").replace(/^([A-Za-z]):/, "file:///$1:") },
      resourceLimits: { maxOldGenerationSizeMb: 256 } });
    let settled = false;
    const done = (value: PdfItem[][] | null) => { if (settled) return; settled = true; clearTimeout(timer); void worker.terminate(); resolve(value); };
    const timer = setTimeout(() => done(null), 30_000);
    worker.once("message", (message: { pages?: PdfItem[][] }) => done(message.pages ?? null));
    worker.once("error", () => done(null));
    worker.once("exit", () => done(null));
  });
  const next = pdfQueue.then(run, run);
  pdfQueue = next.catch(() => undefined);
  return next;
}

async function docxBody(file: Buffer): Promise<string | null> {
  try {
    const JSZip = require("jszip") as typeof import("jszip");
    const zip = await JSZip.loadAsync(file);
    const entry = zip.file("word/document.xml");
    // A document.xml that unpacks to more than 40 MB is not a syllabus.
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } } | null)?._data?.uncompressedSize ?? 0;
    if (!entry || size > 40_000_000) return null;
    return docxText(await entry.async("string"));
  } catch {
    return null;
  }
}

/** NFC, one space between words, cells and lines kept, empty lines dropped. */
export function cleanText(text: string): string {
  return text.normalize("NFC").replace(/[   ]/g, " ").replace(/[​-‍﻿]/g, "")
    .split("\n").map((line) => line.replace(/[ \t]+/g, " ").replace(/(\s*\|\s*)+/g, " | ").replace(/^\s*\|\s*|\s*\|\s*$/g, "").trim())
    .filter(Boolean).join("\n");
}

const CODE_PATTERN = "(\\d{2}[a-z]{2,10}\\d{5,8}|[a-z]{3}\\d{4})";

/**
 * The course code of the syllabus: the one after "Mã học phần" (or "Mã HP", "Mã môn học", "Course code") in its text,
 * else one in its file name (71POLH10042_Tu tuong HCM.pdf), else none. Never the first code of the text: that is often a
 * prerequisite.
 */
export function detectCode(text: string, filename: string): { code: string | null; source: "content" | "file_name" | null } {
  const flat = foldSameLength(text).replace(/\s+/g, "");
  const labelled = new RegExp(`(?:mahocphan|mahp|mamonhoc|coursecode)[^0-9a-z]{0,6}${CODE_PATTERN}`).exec(flat);
  if (labelled) return { code: labelled[1]!.toUpperCase(), source: "content" };
  const fromName = /(\d{2}[A-Z]{2,10}\d{5,8})/i.exec(filename.normalize("NFC"));
  if (fromName) return { code: fromName[1]!.toUpperCase(), source: "file_name" };
  return { code: null, source: null };
}

/** The course name written after "Tên học phần (tiếng Việt):", for the preview; null when the text has none. */
export function detectName(text: string): string | null {
  const folded = foldSameLength(text);
  const at = folded.search(/ten\s*hoc\s*phan/);
  if (at < 0) return null;
  const rest = text.slice(at);
  const colon = rest.search(/[:：]/);
  if (colon < 0 || colon > 60) return null;
  const line = rest.slice(colon + 1).split(/\n|\|/)[0]!.replace(/\s+/g, " ").trim();
  return line.length >= 2 ? line.slice(0, 160) : null;
}

const STARTS = ["muc tieu", "chuan dau ra", "mo ta"];
const STOPS = ["phuong phap giang day", "phuong phap day hoc", "phuong phap danh gia", "ke hoach va phuong phap danh gia", "danh gia hoc phan",
  "noi dung chi tiet", "ke hoach giang day", "tai lieu hoc tap", "tai lieu tham khao", "lich trinh giang day", "giang vien phu trach"];
const OUTLINE = ["noi dung chi tiet", "ke hoach giang day", "lich trinh giang day", "noi dung hoc phan"];
/** The first index of any phrase at or after `from` (folded text), or -1. */
const firstOf = (folded: string, phrases: readonly string[], from = 0) => phrases.reduce((best, phrase) => {
  const at = folded.indexOf(phrase, from);
  return at >= 0 && (best < 0 || at < best) ? at : best;
}, -1);
/** Addresses, telephone numbers and links are no part of what the AI reads. */
const scrub = (text: string) => text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "").replace(/https?:\/\/\S+/g, "").replace(/(?:\+84|0)(?:[\s.-]?\d){8,10}/g, "");

/**
 * The part of the syllabus the AI reads (AD-SYL-06): from the first "Mục tiêu", "Chuẩn đầu ra" or "Mô tả" to the teaching
 * methods, assessment or content plan that follow them (the outcomes always included), then the start of the content
 * outline ("Nội dung (trích)"), at most EXCERPT_MAX characters. A syllabus without any of these headings gives its start.
 */
export function syllabusExcerpt(text: string): string {
  const folded = foldSameLength(text);
  const start = Math.max(0, firstOf(folded, STARTS));
  const outcomes = folded.indexOf("chuan dau ra", start);
  const minimumEnd = Math.max(start + 1500, outcomes >= 0 ? outcomes + 800 : 0);
  const stop = firstOf(folded, STOPS, minimumEnd);
  const head = scrub(text.slice(start, stop > 0 ? Math.min(stop, start + 9000) : start + 9000)).trim();
  const outlineAt = firstOf(folded, OUTLINE, stop > 0 ? stop : start + head.length);
  const room = EXCERPT_MAX - head.length - 30;
  const outline = outlineAt >= 0 && room > 400 ? scrub(text.slice(outlineAt, outlineAt + Math.min(2500, room))).trim() : "";
  return (outline ? `${head}\n\nNội dung (trích):\n${outline}` : head).slice(0, EXCERPT_MAX);
}

/** What a file is, by its first bytes and name: a PDF starts with %PDF, a .docx is a zip (PK). */
export function syllabusKind(file: Buffer, filename: string): SyllabusKind | null {
  if (file.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (file[0] === 0x50 && file[1] === 0x4b && /\.docx$/i.test(filename.trim())) return "docx";
  return null;
}

/** Reads one uploaded syllabus (AD-SYL-01…03). */
export async function readSyllabus(file: Buffer, filename: string): Promise<SyllabusReading> {
  const empty = { broken: false, code: null, codeSource: null, name: null, excerpt: "" } as const;
  if (file.length > SYLLABUS_MAX_BYTES) return { kind: null, status: "too_large", ...empty };
  const kind = syllabusKind(file, filename);
  if (!kind) return { kind: null, status: "unsupported", ...empty };
  let text: string | null;
  if (kind === "docx") text = await docxBody(file);
  else {
    const pages = await pdfPages(file);
    text = pages ? pages.map(pdfPageText).join("\n") : null;
  }
  const clean = text === null ? "" : cleanText(text);
  const meaningful = clean.replace(/[^\p{L}\p{N}]/gu, "").length;
  const detected = detectCode(clean, filename);
  if (meaningful < MIN_TEXT) return { kind, status: "unreadable", broken: text === null, code: detected.code, codeSource: detected.source, name: null, excerpt: "" };
  return { kind, status: "ok", broken: false, code: detected.code, codeSource: detected.source, name: detectName(clean), excerpt: syllabusExcerpt(clean) };
}

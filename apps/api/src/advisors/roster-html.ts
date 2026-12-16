// The class lists the school's system gives as "Excel" (.xls) are web pages (user 2026-12-12, three sample lists: STT | Mã
// sinh viên | Họ lót | Tên | Ngày sinh | Lớp học phần): an HTML table saved under an .xls name, which Excel opens as a
// workbook. This reads such a tệp into the cell texts of its tables, one grid per table, without a library: the tags are
// scanned once from left to right (no regular expression runs over the whole tệp), a cell merged with colspan/rowspan lands
// in the column Excel shows it in, and a hidden row (display:none) is named. Two web pages hold no table to read and are
// told apart, for the import to say how to get a readable tệp: the main tệp of an Excel "Web Page" saved in several files
// (Lưu thành → Web Page, or Lưu of a list opened from the school's .xls: a frameset whose sheets are the sheet001.htm…
// of the folder beside it; the lists the Khoa keeps are so, user 2026-12-13: "đây là định dạng chuẩn"), named with the
// paths of its sheets for the import to say which tệp to choose instead, and a single-file web page (MHTML).

/** One table: its cell texts (grid[0] is its first row) and its hidden rows (numbered from 1). */
export type WebPageTable = { grid: string[][]; hiddenRows: number[] };
export type WebPage =
  | { kind: "tables"; tables: WebPageTable[] }
  /** sheets: where the frameset says its sheets are ("ds_files/sheet001.htm"), in its order; empty when it names none. */
  | { kind: "frameset"; sheets: string[] }
  | { kind: "mhtml" };

const MAX_COLUMNS = 40;
const MAX_SPAN = 5000;

/** The text of the tệp, by its byte order mark, else by the charset its head names, else UTF-8. */
function decode(buffer: Buffer): string {
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) return buffer.subarray(3).toString("utf8");
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer.subarray(2));
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder("utf-16be").decode(buffer.subarray(2));
  const head = buffer.subarray(0, 4096).toString("latin1");
  const charset = /<meta[^>]{0,400}?charset\s*=\s*["']?\s*([\w.:-]{1,40})/i.exec(head)?.[1];
  if (charset && !/^utf-?8$/i.test(charset)) {
    try { return new TextDecoder(charset).decode(buffer); } catch { /* a charset this runtime does not know: UTF-8 */ }
  }
  return buffer.toString("utf8");
}

/** The tệp is a web page: its first characters (after a byte order mark and blanks) open an HTML document or table. */
function looksLikeWebPage(buffer: Buffer): "html" | "mhtml" | null {
  let start = buffer.subarray(0, 4096);
  if (start[0] === 0xff || start[0] === 0xfe) {
    start = Buffer.from(new TextDecoder(start[0] === 0xff ? "utf-16le" : "utf-16be").decode(start.subarray(2)), "utf8");
  }
  const text = start.toString("latin1").replace(/^ï»¿/, "").trimStart();
  if (/^MIME-Version\s*:/i.test(text) && /multipart\/related/i.test(text)) return "mhtml";
  if (!text.startsWith("<")) return null;
  // The Excel 2003 XML workbook (SpreadsheetML) has a <Table> too, but is no web page.
  if (/<\?mso-application[^>]*Excel\.Sheet/i.test(text) || /urn:schemas-microsoft-com:office:spreadsheet/i.test(text)) return null;
  return /<(?:!doctype\s+html|html|head|body|table|frameset|meta|style|tr)[\s>]/i.test(text) ? "html" : null;
}

// Latin-1 letters by name (the Vietnamese ones among them: à, â, ê, ô, õ…), from À (192) to ÿ (255), and Đ, đ.
const LATIN = ("Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve "
  + "Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil "
  + "egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml "
  + "yacute thorn yuml").split(" ");
const ENTITIES = new Map<string, string>([
  ["nbsp", " "], ["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", "\""], ["apos", "'"], ["Dstrok", "Đ"], ["dstrok", "đ"],
  ...LATIN.map((name, index): [string, string] => [name, String.fromCodePoint(192 + index)]),
]);

/** "Nguy&#7877;n V&agrave;n" → "Nguyễn Vàn": numeric and the usual named character references. */
export function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]{1,6}|#\d{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g, (whole, name: string) => {
    if (name.startsWith("#")) {
      const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES.get(name) ?? whole;
  });
}

/** The attributes of a tag ("td class=xl65 colspan=2 x:num=\"2374802010078\""), lower-case names. */
function attributes(tag: string): Map<string, string> {
  const found = new Map<string, string>();
  const pattern = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match: RegExpExecArray | null;
  pattern.lastIndex = /^\/?[A-Za-z][\w:-]*/.exec(tag)?.[0].length ?? 0;
  while ((match = pattern.exec(tag))) {
    const name = match[1]!.toLowerCase();
    if (!found.has(name)) found.set(name, match[2] ?? match[3] ?? match[4] ?? "");
  }
  return found;
}

/** Where a tag that starts at `from` (just after "<") ends: its ">" outside a quoted attribute value; -1 without one. */
function tagEnd(html: string, from: number): number {
  let quote = "";
  let afterEquals = false;
  for (let index = from; index < html.length; index++) {
    const char = html[index]!;
    if (quote) { if (char === quote) quote = ""; continue; }
    if (char === ">") return index;
    if ((char === "\"" || char === "'") && afterEquals) { quote = char; afterEquals = false; continue; }
    if (char === "=") afterEquals = true;
    else if (char !== " " && char !== "\t" && char !== "\n" && char !== "\r") afterEquals = false;
  }
  return -1;
}

/** A span attribute as a count of rows or columns: 1 when absent, not a number or 0. */
const span = (value: string | undefined, max: number) => {
  const number = Number.parseInt(value ?? "", 10);
  return Number.isFinite(number) && number > 1 ? Math.min(number, max) : 1;
};

/** A number Excel shows in scientific notation ("2.3748E+12", "2,37E+12"). */
export const SCIENTIFIC = /^\d+(?:[.,]\d+)?E\+?\d+$/i;

/**
 * A sheet of an Excel frameset as the page names it (<link id=shLink href>, <frame src>): its last folder and its name
 * ("ds_files/sheet001.htm", "%C4%90S_files/sheet001.htm" → "ĐS_files/sheet001.htm"); null for anything else (the tab strip).
 */
function sheetPath(value: string | undefined): string | null {
  if (!value || value.length > 1000) return null;
  let path = decodeEntities(value).trim();
  try { path = decodeURIComponent(path); } catch { /* left as written */ }
  const parts = path.replace(/[\x00-\x1f\x7f]/g, "").split(/[\\/]+/).filter(Boolean);
  const name = parts.at(-1) ?? "";
  if (!/^sheet\d{1,4}\.html?$/i.test(name)) return null;
  return [...parts.slice(-2, -1).map((folder) => folder.slice(0, 160)), name].join("/");
}

type Cell = { row: number; column: number; parts: string[]; number: string | undefined };
type Table = { grid: string[][]; hiddenRows: number[]; row: number; cursor: number; busyUntil: number[]; cell: Cell | null };

/**
 * The tables of a web page, or what it is instead (frameset, MHTML); null when the tệp is no web page (an .xlsx, an
 * Excel 97–2003 workbook, anything else).
 */
export function readWebPage(buffer: Buffer): WebPage | null {
  const kind = looksLikeWebPage(buffer);
  if (!kind) return null;
  if (kind === "mhtml") return { kind: "mhtml" };
  const html = decode(buffer);
  const tables: Table[] = [];
  const open: Table[] = [];
  let frameset = false;
  const sheets: string[] = [];
  const addSheet = (value: string | undefined) => {
    const path = sheetPath(value);
    if (path && !sheets.includes(path) && sheets.length < 20) sheets.push(path);
  };

  const closeCell = (table: Table) => {
    const cell = table.cell;
    if (!cell) return;
    table.cell = null;
    let text = decodeEntities(cell.parts.join("")).normalize("NFC").replace(/[ \t\r\f\v ]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
    // Excel's own web page keeps the value of a number it shows shortened (2.3748E+12) in x:num.
    if (cell.number && SCIENTIFIC.test(text)) {
      const value = Number(cell.number);
      if (Number.isSafeInteger(value) && value > 0) text = String(value);
    }
    if (cell.column < MAX_COLUMNS) (table.grid[cell.row] ??= [])[cell.column] = text;
  };
  const startRow = (table: Table, hidden: boolean) => {
    closeCell(table);
    table.row += 1;
    table.cursor = 0;
    table.grid[table.row] ??= [];
    if (hidden) table.hiddenRows.push(table.row + 1);
  };

  let index = 0;
  while (index < html.length) {
    const lt = html.indexOf("<", index);
    const text = lt === -1 ? html.slice(index) : html.slice(index, lt);
    const table = open.at(-1);
    if (text && table?.cell) table.cell.parts.push(text.replace(/[\r\n]+/g, " "));
    if (lt === -1) break;
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      if (end === -1) break;
      index = end + 3;
      continue;
    }
    const end = tagEnd(html, lt + 1);
    if (end === -1) break;
    index = end + 1;
    const tag = html.slice(lt + 1, end);
    const name = /^\/?([A-Za-z][\w:-]*)/.exec(tag)?.[1]?.toLowerCase();
    if (!name) continue;
    const closing = tag.startsWith("/");
    if (!closing && (name === "script" || name === "style" || name === "textarea" || name === "title")) {
      const close = new RegExp(`</${name}\\s*>`, "gi");
      close.lastIndex = index;
      const found = close.exec(html);
      if (!found) break;
      index = found.index + found[0].length;
      continue;
    }
    if (name === "frameset" || name === "frame") {
      frameset = true;
      if (name === "frame" && !closing) addSheet(attributes(tag).get("src"));
      continue;
    }
    // Excel's frameset lists its sheets in its head: <link id="shLink" href="ds_files/sheet001.htm">.
    if (name === "link") {
      const found = attributes(tag);
      if (!closing && found.get("id")?.toLowerCase() === "shlink") addSheet(found.get("href"));
      continue;
    }
    if (name === "table") {
      if (closing) {
        const done = open.pop();
        if (done) closeCell(done);
      } else {
        const fresh: Table = { grid: [], hiddenRows: [], row: -1, cursor: 0, busyUntil: [], cell: null };
        tables.push(fresh);
        open.push(fresh);
      }
      continue;
    }
    const current = open.at(-1);
    if (!current) continue;
    if (name === "tr") {
      if (closing) { closeCell(current); continue; }
      const style = attributes(tag).get("style") ?? "";
      startRow(current, /display\s*:\s*none/i.test(style));
      continue;
    }
    if (name === "td" || name === "th") {
      closeCell(current);
      if (closing) continue;
      if (current.row < 0) startRow(current, false);
      const found = attributes(tag);
      const columns = span(found.get("colspan"), MAX_COLUMNS);
      const rows = span(found.get("rowspan"), MAX_SPAN);
      let column = current.cursor;
      while (column < MAX_COLUMNS && (current.busyUntil[column] ?? -1) >= current.row) column++;
      for (let taken = column; taken < Math.min(column + columns, MAX_COLUMNS); taken++) current.busyUntil[taken] = current.row + rows - 1;
      current.cursor = column + columns;
      current.cell = { row: current.row, column, parts: [], number: found.get("x:num") || undefined };
      continue;
    }
    if (current.cell && (name === "br" || name === "p" || name === "div" || name === "li")) current.cell.parts.push("\n");
  }
  for (const table of open) closeCell(table);

  const read = tables
    .map((table) => ({ grid: Array.from(table.grid, (cells) => Array.from(cells ?? [], (cell) => cell ?? "")), hiddenRows: table.hiddenRows }))
    .filter((table) => table.grid.some((cells) => cells.some(Boolean)));
  if (!read.length && frameset) return { kind: "frameset", sheets };
  return { kind: "tables", tables: read };
}

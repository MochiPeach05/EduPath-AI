// A file the API sends as an attachment (the Excel exports of Thống kê, the stored workbooks of CTĐT, KHĐT and tiêu
// chuẩn xét tốt nghiệp): the name it is saved under, and saving it from the page.

/**
 * The file name a download is saved under: RFC 5987 filename* first (UTF-8, percent-encoded), then filename, then the
 * fallback. Path separators are dropped so the name cannot point anywhere else.
 */
export function fileNameFrom(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  let name: string | null = null;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(disposition);
  if (star) { try { name = decodeURIComponent(star[1]!.trim().replace(/^"|"$/g, "")); } catch { name = null; } }
  if (!name) { const plain = /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/i.exec(disposition); name = (plain?.[1] ?? plain?.[2] ?? "").trim() || null; }
  const safe = name?.replace(/[\\/]/g, "-").trim();
  return safe || fallback;
}

/** Saves a downloaded file under its name. */
export function saveFile(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href; link.download = name; link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

// Text helpers of both portals: matching Vietnamese names, labels and searches whatever the accents, and the small
// pieces of wording every data module used to write for itself (one copy since 2026-12-06).

/** Lower case without Vietnamese marks, đ read as d ("Đồ án Tốt nghiệp" → "do an tot nghiep"): for matching whatever the accents. */
export const foldText = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

/** What a search box holds, ready to be looked for in folded text: foldText without the spaces around it. */
export const searchTerm = (term: string) => foldText(term).trim();

/**
 * A name compared whatever its accents, capitals and spacing: the spaces around it dropped, runs of white space read as
 * one space. The same folding as the API (fold() in careers/shared.ts), so duplicate names are judged alike.
 */
export const foldName = (name: string) => foldText(name.trim()).replace(/\s+/g, " ");

/** A course code compared whatever its capitals and the spaces around it. */
export const codeKey = (code: string) => code.trim().toUpperCase();

/** A text to be found as it is by a regular expression. */
export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "A", "A và B", "A, B và C". */
export function joinVi(parts: readonly string[]): string {
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} và ${parts[parts.length - 1]}`;
}

/** The text with its first letter in capital ("khóa K29, …" → "Khóa K29, …"). */
export const upperFirst = (text: string) => text.charAt(0).toLocaleUpperCase("vi-VN") + text.slice(1);

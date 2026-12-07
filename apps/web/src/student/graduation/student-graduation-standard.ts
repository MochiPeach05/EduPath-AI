// The graduation standard on the #graduation page: readable group names, elective quotas, thresholds, the standard's name and what to say when none applies.
import { specialtyLabel } from "../../shared/competency-assessment-types";
import { codeKey } from "../../shared/text";
import { foldName, formatGpa, formatNumber } from "./student-graduation-format";
import type { StudentGraduationResponse, StudentGraduationStandard } from "./student-graduation-types";

/** "Nhóm tự chọn TC124 và nhóm tự chọn TC206": one group the source file names after two codes. */
const COMBINED_GROUP = /\b(TC\d{3})\s+và\s+(?:nhóm\s+)?(?:tự\s+chọn\s+)?(TC\d{3})\b/iu;

/**
 * A standard group name as a student reads it, the server's rule (readableGroupName in
 * apps/api/src/competency-assessment/graduation.ts): "(4TC)" goes, a "_" or "-" after the code becomes
 * " – ", and a group named after two codes reads "TC124 + TC206". Codes stay as written.
 */
export function readableGroupName(name: string): string {
  let text = name.normalize("NFC")
    .replace(/\s*\(\s*\d+(?:[.,]\d+)?\s*TC\s*\)/giu, " ")
    .replace(/\s*_+\s*/g, " – ")
    .replace(/\b(TC\d{3})\s*-\s*/giu, "$1 – ")
    .replace(/\s+[-–—]\s+/g, " – ");
  while (COMBINED_GROUP.test(text)) text = text.replace(COMBINED_GROUP, "$1 + $2");
  return text.replace(/\s+/g, " ").replace(/^[\s–-]+|[\s–-]+$/g, "");
}

/**
 * Display label per group of a standard without an evaluation: the server's rule (E1) — the readable
 * name; a repeated name adds its course count and first course code in standard order.
 */
export function standardGroupLabels(standard: Pick<StudentGraduationStandard, "groups" | "courses">): Map<string, string> {
  const readable = new Map(standard.groups.map((group) => [group.id, readableGroupName(group.name)]));
  const names = new Map<string, number>();
  for (const name of readable.values()) names.set(name, (names.get(name) ?? 0) + 1);
  return new Map(standard.groups.map((group) => {
    const name = readable.get(group.id)!;
    if ((names.get(name) ?? 0) < 2) return [group.id, name];
    const codes = standard.courses.filter((course) => course.groupId === group.id).map((course) => course.code.trim().toUpperCase());
    return [group.id, `${name} · ${codes.length} học phần${codes[0] ? `, trong đó có ${codes[0]}` : ""}`];
  }));
}

/** The group codes a standard group's name holds, as it reads them: "TC209", or "TC124 + TC206" for a combined group. */
const standardGroupCodes = (name: string): string | null => {
  const codes = [...new Set((readableGroupName(name).match(/\bTC\d{3}\b/gi) ?? []).map((code) => code.toUpperCase()))];
  return codes.length ? codes.join(" + ") : null;
};

/** Overlap of two code lists, the server's rule (matchStandardElectiveGroup): each side shares at least half of its codes. */
function codeOverlap(a: readonly string[], b: readonly string[]): { shared: number; difference: number } | null {
  const left = new Set(a.map(codeKey)), right = new Set(b.map(codeKey));
  const shared = [...left].filter((code) => right.has(code)).length;
  if (!shared || shared * 2 < left.size || shared * 2 < right.size) return null;
  return { shared, difference: left.size + right.size - 2 * shared };
}

export type StandardElectiveQuota = { credits: number; groupCode: string | null };

/**
 * The quota of each CTĐT elective group from the graduation standard (audit 2026-10-25: the curriculum page said "Xem quy
 * định tín chỉ…" while the standard knows K29 TC209 = 9 TC): the standard elective group with the same courses, matched
 * by codes like the server (TC309 ≡ TC209, TC406 ≡ TC306), with its minimum credits and its code(s). A CTĐT group without
 * a match or a standard group without a minimum is left out.
 */
export function standardElectiveQuotas(
  electives: readonly { code: string; courseCodes: readonly string[] }[],
  standard: Pick<StudentGraduationStandard, "groups" | "courses"> | null,
): Map<string, StandardElectiveQuota> {
  const quotas = new Map<string, StandardElectiveQuota>();
  for (const elective of electives) {
    let best: { group: StudentGraduationStandard["groups"][number]; shared: number; difference: number } | null = null;
    for (const group of standard?.groups ?? []) {
      if (group.kind !== "elective") continue;
      const match = codeOverlap(elective.courseCodes, standard!.courses.filter((course) => course.groupId === group.id).map((course) => course.code));
      if (match && (!best || match.shared > best.shared || (match.shared === best.shared && match.difference < best.difference))) best = { group, ...match };
    }
    if (best && best.group.minimumCredits !== null) quotas.set(elective.code, { credits: best.group.minimumCredits, groupCode: standardGroupCodes(best.group.name) });
  }
  return quotas;
}

/* ------------------------------------------------------- standard section */

type Threshold = { key: string; label: string; value: string; known: boolean };
/** The five thresholds of the standard, in the order of the official form. */
export function standardThresholds(standard: StudentGraduationStandard): Threshold[] {
  const credits = (key: "minimumCredits" | "mandatoryCredits" | "electiveCredits" | "freeElectiveCredits", label: string): Threshold => ({
    key, label, value: standard[key] === null ? "Chưa xác định" : formatNumber(standard[key]), known: standard[key] !== null,
  });
  return [
    credits("minimumCredits", "Tín chỉ tích lũy tối thiểu"),
    credits("mandatoryCredits", "Tín chỉ bắt buộc"),
    credits("electiveCredits", "Tín chỉ nhóm tự chọn"),
    credits("freeElectiveCredits", "Tín chỉ tự chọn tự do"),
    {
      key: "minimumGpa", label: "Điểm trung bình tích lũy tối thiểu", known: standard.minimumGpa !== null,
      value: standard.minimumGpa === null ? "Chưa xác định" : `${formatGpa(standard.minimumGpa)} / ${standard.gpaScale}`,
    },
  ];
}

/** "Khóa K29 · Chuyên ngành Công nghệ phần mềm". */
/** One tag under the standard's title: a muted label and the value in bold ("Khóa" + "K29"). */
export type MetaPart = { label: string | null; value: string };
const metaText = (parts: MetaPart[]) => parts.map((part) => (part.label ? `${part.label} ${part.value}` : part.value)).join(" · ");

/** Khóa K29 · Chuyên ngành Công nghệ phần mềm, as tags. The standard's version is not shown to students. */
export function standardMetaParts(data: Pick<StudentGraduationResponse, "profile" | "resolution" | "standard">): MetaPart[] {
  const standard = data.standard;
  if (!standard) return [];
  return [
    { label: "Khóa", value: data.profile.cohortCode ?? standard.cohortCode },
    data.profile.specialty === "KCN"
      ? { label: null, value: "Không theo chuyên ngành" }
      : data.resolution === "general" || !data.profile.specialty
      ? { label: null, value: "Tiêu chuẩn chung của khóa" }
      : { label: "Chuyên ngành", value: specialtyLabel(data.profile.specialty) },
  ];
}
export function standardMeta(data: Pick<StudentGraduationResponse, "profile" | "resolution" | "standard">): string {
  return metaText(standardMetaParts(data));
}

/**
 * The student's own identity used to pick the standard: "Khóa trong tài khoản: K29 · Chuyên ngành trong hồ sơ: Chưa có
 * chuyên ngành" (the words of the choice since 2026-11-14, SpecialtyChoice).
 */
export function profileLineParts(profile: StudentGraduationResponse["profile"]): MetaPart[] {
  return [
    { label: "Khóa trong tài khoản:", value: profile.cohortCode ?? "Chưa có" },
    { label: "Chuyên ngành trong hồ sơ:", value: profile.specialty ? specialtyLabel(profile.specialty) : "Chưa có chuyên ngành" },
  ];
}
export function profileLine(profile: StudentGraduationResponse["profile"]): string {
  return metaText(profileLineParts(profile));
}

type UnresolvedCopy = { title: string; text: string; suggestion: string | null; action: { label: string; href: string } | null };
/** What to say when no standard could be picked for the student (no other cohort is ever shown). */
export function unresolvedCopy(data: Pick<StudentGraduationResponse, "profile" | "resolution" | "specialtySuggestion">): UnresolvedCopy {
  const cohort = data.profile.cohortCode;
  const specialty = data.profile.specialty ? specialtyLabel(data.profile.specialty) : null;
  switch (data.resolution) {
    case "cohort_unknown":
      return {
        title: "Hồ sơ chưa có khóa học",
        text: "Tiêu chuẩn xét tốt nghiệp được chọn theo khóa trong tài khoản của bạn. Thông tin khóa được đồng bộ từ tài khoản trường; nếu mục Khóa học trong hồ sơ còn trống, hãy liên hệ Khoa để được cập nhật.",
        suggestion: null, action: { label: "Xem hồ sơ", href: "#profile" },
      };
    case "specialty_unset": {
      const hint = data.specialtySuggestion;
      return {
        title: "Hãy chọn chuyên ngành của bạn",
        text: `Khóa ${cohort ?? "của bạn"} có tiêu chuẩn xét tốt nghiệp riêng cho từng chuyên ngành. Hãy chọn chuyên ngành để xem đúng tiêu chuẩn của bạn.`,
        suggestion: hint ? `Gợi ý: ${hint.label} — bạn đã đạt ${formatNumber(hint.count)} học phần bắt buộc của chuyên ngành này.` : null,
        action: { label: "Cập nhật chuyên ngành", href: "#profile" },
      };
    }
    case "ambiguous":
      return {
        title: "Có nhiều tiêu chuẩn cùng phù hợp với bạn",
        text: `Khóa ${cohort ?? "của bạn"}${specialty ? `, chuyên ngành ${specialty},` : ""} đang có hơn một tiêu chuẩn xét tốt nghiệp phù hợp nên hệ thống chưa chọn được bản đúng. Khoa sẽ rà soát lại; bạn chưa cần làm gì thêm.`,
        suggestion: null, action: null,
      };
    default:
      // With a specialty the standard missing is the specialty's: the cohort may have standards of other specialties.
      return specialty
        ? {
          title: "Chưa có tiêu chuẩn xét tốt nghiệp cho chuyên ngành của bạn",
          text: `Khoa chưa công bố tiêu chuẩn xét tốt nghiệp cho chuyên ngành ${specialty} của khóa ${cohort ?? "bạn"}. Hãy quay lại sau, hoặc kiểm tra lại chuyên ngành trong hồ sơ nếu chưa đúng.`,
          suggestion: null, action: { label: "Kiểm tra chuyên ngành", href: "#profile" },
        }
        : {
          title: `Chưa có tiêu chuẩn xét tốt nghiệp cho khóa ${cohort ?? "của bạn"}`,
          text: `Khoa chưa công bố tiêu chuẩn xét tốt nghiệp đang áp dụng cho khóa ${cohort ?? "của bạn"}. Bạn có thể quay lại sau khi tiêu chuẩn được cập nhật.`,
          suggestion: null, action: null,
        };
  }
}

/**
 * A standard's name split into the file code of its source workbook and its title: "71K28CNTT_TiendohoctapQC1423 -
 * Công nghệ thông tin" is "<file code> - <title>" (one word with a "_" or a digit before " - "). Any other name is all title.
 */
export function standardNameParts(name: string): { title: string; fileCode: string | null } {
  const text = name.normalize("NFC").trim();
  const match = /^(\S+)\s+[-–]\s+(.+)$/.exec(text);
  return match && /[_\d]/.test(match[1]!) ? { title: match[2]!.trim(), fileCode: match[1]! } : { title: text, fileCode: null };
}

const STANDARD_PREFIX = /^tieu chuan xet tot nghiep\b/;

/**
 * The graduation standard written out in full, as the document the student is checked against (the page's title, audit
 * 2026-10-25): "Tiêu chuẩn xét tốt nghiệp <tên> — khóa K29, ngành Công nghệ thông tin, chuyên ngành …". The file code
 * (standardNameParts) is left out, so is a title that only repeats a class code ("K26T-CN") or the major and specialty
 * ("K28: … - Công nghệ thông tin"): then it reads "Tiêu chuẩn xét tốt nghiệp khóa K28, ngành Công nghệ thông tin". The
 * version is not shown to students.
 */
export function standardDocumentName(standard: Pick<StudentGraduationStandard, "name" | "cohortCode" | "major" | "specialty">): string {
  const facts = [
    `khóa ${standard.cohortCode}`,
    standard.major.trim() ? `ngành ${standard.major.trim()}` : null,
    standard.specialty.trim() ? `chuyên ngành ${standard.specialty.trim()}` : null,
  ].filter(Boolean).join(", ");
  const title = standardNameParts(standard.name).title.replace(/^K\d{2}[A-Z]*[-_]\s*(?=\S+\s)/, "");
  const words = (text: string) => foldName(text).split(/[^a-z0-9]+/).filter(Boolean);
  const known = new Set(words(`${standard.cohortCode} ${standard.major} ${standard.specialty}`));
  const own = words(foldName(title).replace(STANDARD_PREFIX, ""));
  const redundant = !/\s/.test(title) || own.every((word) => known.has(word));
  if (redundant) return `Tiêu chuẩn xét tốt nghiệp ${facts}`;
  return `${STANDARD_PREFIX.test(foldName(title)) ? title : `Tiêu chuẩn xét tốt nghiệp ${title}`} — ${facts}`;
}

/** The standard's notes without the "Ghi chú:" the source repeats under the page's own "Ghi chú" heading. */
export const standardNotesText = (notes: string): string => notes.normalize("NFC").trim().replace(/^ghi\s*chú\s*[:：.-]?\s*/iu, "");

// Knowledge chunks of the training documents: each CTĐT and its courses, each KHĐT and each graduation standard.
import { fold } from "../competency-assessment/specialty.js";
import { fullMajorName, majorKey, MAJORS } from "../curricula/majors.js";
import { realCodesInText } from "../curricula/real-codes.js";
import { termName } from "../term-name.js";
import { formatNumber } from "./guides.js";
import type { CourseSkillRow, CurriculumRow, PlanRow, StandardRow } from "./knowledge-catalog.js";
import { arrayOf, chunksOf, clean, codeKey, percent, recordOf, toInteger, toNumber, type Block, type KnowledgeChunkInput } from "./knowledge-chunks.js";

const credits = (value: number | null) => (value === null ? "chưa ghi số tín chỉ" : `${formatNumber(value)} tín chỉ`);

/** "K29" → 29; a code without a number sorts last. */
export const cohortNumber = (cohort: string) => Number(/(\d+)/.exec(cohort)?.[1] ?? Number.POSITIVE_INFINITY);
/** "[71ITBS10203]Cơ sở lập trình" → "71ITBS10203 Cơ sở lập trình": a bracketed code reads as a code. */
const bracketCodes = (raw: string) => raw.replace(/\[([^[\]]+)\]\s*/g, "$1 ").trim();
/** GDTC/GDQP: condition-only (*) courses (apps/web student-curriculum-types.ts CONDITION_ONLY_CODE). */
const CONDITION_ONLY_CODE = /^(?:71NAD|71PE|DQP|DGT)/i;
const isConditionOnly = (code: string, type: string) => CONDITION_ONLY_CODE.test(code) || type.trim().toUpperCase() === "BBKTL";
/** A CTĐT "Chuyên ngành" value naming a specialty, not "Tự chọn Chuyên ngành" or "Học phần thay thế…" (web isSpecialtyName). */
const isSpecialtyName = (value: string) => {
  const text = fold(value);
  return /[a-z]/.test(text) && !/^(tu chon|hoc phan thay the)\b/.test(text);
};
/** Elective group code of a type ("TC309 (9TC)" → "TC309"), or null. */
const electiveCode = (type: string) => /^TC\d+/i.exec(type.trim())?.[0]?.toUpperCase() ?? null;

type MajorInfo = { label: string; short: string; order: number };
const MAJOR_SHORT: Record<string, string> = { "7480201": "CNTT", "7480104": "HTTT", "7480102": "MMT&TTDL" };
/** The major of a CTĐT or KHĐT, by the Faculty's names (curricula/majors.ts), else as written. */
function majorInfo(raw: unknown): MajorInfo {
  const text = clean(raw, 200);
  const key = majorKey(fullMajorName(text));
  const index = MAJORS.findIndex((major) => majorKey(major.name) === key);
  const major = MAJORS[index];
  if (major) return { label: major.label, short: MAJOR_SHORT[major.code] ?? major.label, order: index };
  const lower = text.toLocaleLowerCase("vi");
  const label = lower ? lower.charAt(0).toLocaleUpperCase("vi") + lower.slice(1) : "Chưa ghi ngành";
  return { label, short: label, order: MAJORS.length };
}

/** "A (K29, K30); B (K31)", or just "A" when every program has the same value. */
function byPrograms(entries: readonly { label: string; value: string }[]): string {
  const values = new Map<string, string[]>();
  for (const { label, value } of entries) {
    const labels = values.get(value) ?? [];
    if (!labels.includes(label)) labels.push(label);
    values.set(value, labels);
  }
  if (values.size === 1) return [...values.keys()][0]!;
  return [...values].map(([value, labels]) => `${value} (${labels.join(", ")})`).join("; ");
}

/* ------------------------------------------------------------------------ */
/* Programs (CTĐT) */

type CourseData = {
  code: string; name: string; englishName: string; description: string; credits: number | null; type: string; block: string;
  specialty: string; semester: number | null; studyYear: number | null; groupId: string;
};
type RelationData = { courseCode: string; kind: "prerequisite" | "prior"; raw: string; targetCodes: string[]; reviewRequired: boolean };
type Program = {
  id: string; revisionId: string; cohort: string; major: MajorInfo; name: string; admissionYear: number | null; totalCredits: number | null;
  groups: { id: string; label: string; credits: number | null }[];
  electives: { code: string; requiredCredits: number | null; courseCodes: string[] }[];
  relations: RelationData[]; courses: CourseData[];
  /** Code → name of the first row with that code. */
  names: Map<string, string>;
  quotas: Map<string, number | null>;
};

/** A CTĐT as indexed; realCodes: its codes read under the graduation standard's real code (file code → real code). */
export function readProgram(row: CurriculumRow, realCodes: ReadonlyMap<string, string> = new Map()): Program {
  const data = recordOf(row.data);
  const real = (code: string) => realCodes.get(code) ?? code;
  const courses = arrayOf(data.courses).map((value): CourseData => {
    const item = recordOf(value);
    return {
      code: real(codeKey(item.code)), name: clean(item.name, 300), englishName: clean(item.englishName, 300), description: clean(item.description, 500),
      credits: toNumber(item.credits), type: clean(item.type, 60), block: clean(item.block, 300), specialty: clean(item.specialty, 200),
      semester: toInteger(item.semester), studyYear: toInteger(item.studyYear), groupId: clean(item.groupId, 100),
    };
  }).filter((course) => course.code && course.name);
  const names = new Map<string, string>();
  for (const course of courses) if (!names.has(course.code)) names.set(course.code, course.name);
  const electives = arrayOf(data.electives).map((value) => {
    const item = recordOf(value);
    return { code: codeKey(item.code), requiredCredits: toNumber(item.requiredCredits), courseCodes: arrayOf(item.courseCodes).map(codeKey).filter(Boolean).map(real) };
  }).filter((elective) => elective.code);
  return {
    id: row.id, revisionId: row.revisionId, cohort: clean(row.cohortCode, 20).toUpperCase(), major: majorInfo(data.major), name: clean(data.name, 300),
    admissionYear: toInteger(data.admissionYear), totalCredits: toNumber(data.totalCredits),
    groups: arrayOf(data.groups).map((value) => {
      const item = recordOf(value);
      return { id: clean(item.id, 100), label: clean(item.label, 300).replace(/^Khối kiến thức:\s*/i, ""), credits: toNumber(item.credits) };
    }).filter((group) => group.id && group.label),
    electives,
    relations: arrayOf(data.relations).map((value): RelationData => {
      const item = recordOf(value);
      return {
        courseCode: real(codeKey(item.courseCode)), kind: item.kind === "prerequisite" ? "prerequisite" : "prior",
        raw: realCodesInText(clean(item.raw, 300), realCodes),
        targetCodes: arrayOf(item.targetCodes).map(codeKey).filter(Boolean).map(real), reviewRequired: item.reviewRequired === true,
      };
    }).filter((relation) => relation.courseCode),
    courses, names,
    quotas: new Map(electives.map((elective) => [elective.code, elective.requiredCredits])),
  };
}

/** Programs by major (the Faculty's order), then cohort. */
export const programOrder = (a: Program, b: Program) =>
  a.major.order - b.major.order || a.major.label.localeCompare(b.major.label, "vi") || cohortNumber(a.cohort) - cohortNumber(b.cohort)
  || a.cohort.localeCompare(b.cohort) || a.id.localeCompare(b.id);
const programTitle = (program: Program) => `${program.major.label} ${program.cohort}`;

/** "bắt buộc", "tự chọn nhóm TC309 (chọn đủ 9 tín chỉ trong nhóm)", "môn điều kiện (*), …". */
function courseTypeText(course: Pick<CourseData, "code" | "type">, quotas: ReadonlyMap<string, number | null>): string {
  const group = electiveCode(course.type);
  const quota = group ? quotas.get(group) ?? null : null;
  const choice = group ? `tự chọn nhóm ${group}${quota !== null ? ` (chọn đủ ${formatNumber(quota)} tín chỉ trong nhóm)` : ""}`
    : /^TC/i.test(course.type) ? "tự chọn" : null;
  if (isConditionOnly(course.code, course.type)) return `môn điều kiện (*), ${choice ?? "bắt buộc"}, không tính vào tín chỉ tích lũy`;
  if (course.type.toUpperCase() === "BB") return "bắt buộc";
  return choice ?? (course.type || "chưa ghi loại học phần");
}
/** The short form of a list line: "bắt buộc", "tự chọn TC309", "môn điều kiện (*)". */
function shortTypeText(code: string, type: string): string {
  const group = electiveCode(type);
  if (isConditionOnly(code, type)) return group ? `môn điều kiện (*), tự chọn ${group}` : "môn điều kiện (*)";
  if (type.toUpperCase() === "BB") return "bắt buộc";
  if (group) return `tự chọn ${group}`;
  return /^TC/i.test(type) ? "tự chọn" : type || "chưa ghi loại";
}
const placementText = (course: Pick<CourseData, "studyYear" | "semester">) =>
  course.studyYear !== null && course.semester !== null ? `năm ${course.studyYear}, học kỳ ${course.semester}`
    : course.studyYear !== null ? `năm ${course.studyYear}` : course.semester !== null ? `học kỳ ${course.semester}` : "chưa xếp năm và học kỳ";
const specialtyText = (value: string) => (isSpecialtyName(value) ? value : value && value !== "0" ? value : "học phần chung");
/** A CTĐT group label without its numbering ("B1. Kiến thức cơ sở khối ngành" → "Kiến thức cơ sở khối ngành"). */
const plainLabel = (label: string) => label.replace(/^[A-Z]{1,4}[\d.-]*\.\s+/, "").trim();

/* ------------------------------------------------------------------------ */
/* Course chunks */

export type Occurrence = { program: Program; course: CourseData };

function relationText(relation: RelationData, program: Program): string {
  if (relation.targetCodes.length && !relation.reviewRequired) {
    return relation.targetCodes.map((code) => (program.names.has(code) ? `${code} ${program.names.get(code)}` : code)).join(", ");
  }
  return bracketCodes(relation.raw) || "theo quy định của Khoa";
}

export function courseChunks(code: string, occurrences: readonly Occurrence[], skillsOf: ReadonlyMap<string, CourseSkillRow>): KnowledgeChunkInput[] {
  const sorted = [...occurrences].sort((a, b) => programOrder(a.program, b.program));
  const newest = [...sorted].sort((a, b) => cohortNumber(b.program.cohort) - cohortNumber(a.program.cohort))[0]!;
  const programs = [...new Map(sorted.map(({ program }) => [program.id, program])).values()];
  const sameMajor = new Set(programs.map((program) => program.major.label)).size === 1;
  const label = (program: Program) => (sameMajor ? program.cohort : `${program.major.short} ${program.cohort}`);
  const each = (value: (occurrence: Occurrence) => string) => byPrograms(sorted.map((occurrence) => ({ label: label(occurrence.program), value: value(occurrence) })));

  const lines: string[] = [];
  const english = newest.course.englishName;
  lines.push(`Học phần ${code}: ${newest.course.name}${english ? ` (tên tiếng Anh: ${english})` : ""}.`);
  if (new Set(sorted.map(({ course }) => course.name)).size > 1) lines.push(`Tên học phần theo từng CTĐT: ${each(({ course }) => course.name)}.`);
  lines.push(`Số tín chỉ: ${each(({ course }) => (course.credits === null ? "chưa ghi" : formatNumber(course.credits)))}.`);
  const byMajor = new Map<string, string[]>();
  for (const program of programs) byMajor.set(program.major.label, [...(byMajor.get(program.major.label) ?? []), program.cohort]);
  lines.push(`Có trong chương trình đào tạo: ${[...byMajor].map(([major, cohorts]) => `${major} ${[...new Set(cohorts)].join(", ")}`).join("; ")}.`);
  lines.push(`Loại học phần: ${each(({ program, course }) => courseTypeText(course, program.quotas))}.`);
  const blockOf = ({ program, course }: Occurrence) => course.block || plainLabel(program.groups.find((group) => group.id === course.groupId)?.label ?? "");
  if (sorted.some((occurrence) => blockOf(occurrence))) lines.push(`Khối kiến thức: ${each((occurrence) => blockOf(occurrence) || "chưa ghi khối")}.`);
  if (sorted.some(({ course }) => specialtyText(course.specialty) !== "học phần chung")) {
    lines.push(`Chuyên ngành: ${each(({ course }) => specialtyText(course.specialty))}.`);
  }
  lines.push(`Vị trí trong CTĐT: ${each(({ course }) => placementText(course))}.`);
  const relationsOf = (program: Program, kind: RelationData["kind"]) => program.relations.filter((relation) => relation.courseCode === code && relation.kind === kind);
  let anyRelation = false;
  for (const [kind, name] of [["prerequisite", "Học phần tiên quyết"], ["prior", "Học phần học trước"]] as const) {
    if (!programs.some((program) => relationsOf(program, kind).length)) continue;
    anyRelation = true;
    lines.push(`${name}: ${byPrograms(programs.map((program) => ({
      label: label(program),
      value: [...new Set(relationsOf(program, kind).map((relation) => relationText(relation, program)))].join("; ") || "không có",
    })))}.`);
  }
  if (!anyRelation) lines.push("Không có học phần tiên quyết hay học trước.");

  // One line per applied configuration; codes of merged or same-key courses share one (migrations 038, 041).
  const configs = new Map<string, { labels: string[]; skills: CourseSkillRow["skills"] }>();
  for (const { program } of sorted) {
    const row = skillsOf.get(`${program.revisionId}|${code}`);
    if (!row?.skills.length) continue;
    const entry = configs.get(row.courseId) ?? { labels: [], skills: row.skills };
    if (!entry.labels.includes(label(program))) entry.labels.push(label(program));
    configs.set(row.courseId, entry);
  }
  const skillText = (skills: CourseSkillRow["skills"]) => skills.map((skill) => `${clean(skill.skillName, 100)} ${percent(Number(skill.weight))}`).join(", ");
  if (!configs.size) lines.push("Kỹ năng rèn luyện: Khoa chưa áp dụng cấu hình kỹ năng cho học phần này.");
  else if (configs.size === 1) lines.push(`Kỹ năng rèn luyện (trọng số do Khoa cấu hình): ${skillText([...configs.values()][0]!.skills)}.`);
  else for (const entry of configs.values()) lines.push(`Kỹ năng rèn luyện (${entry.labels.join(", ")}; trọng số do Khoa cấu hình): ${skillText(entry.skills)}.`);
  const description = [...sorted].sort((a, b) => cohortNumber(b.program.cohort) - cohortNumber(a.program.cohort))
    .map(({ course }) => course.description).find(Boolean);
  if (description) lines.push(`Mô tả: ${description}`);
  return chunksOf("course", code, `Học phần ${code} ${newest.course.name}`, "#curriculum", [{ lines }]);
}

/* ------------------------------------------------------------------------ */
/* CTĐT chunks */

export function curriculumChunks(program: Program): KnowledgeChunkInput[] {
  const unique = [...new Map(program.courses.map((course) => [course.code, course])).values()];
  const required = unique.filter((course) => /^(BB|BBKTL)$/i.test(course.type)).length;
  const elective = unique.filter((course) => /^TC/i.test(course.type)).length;
  const other = unique.length - required - elective;
  const intro = [
    `Chương trình đào tạo (CTĐT) ngành ${program.major.label}, khóa ${program.cohort}${program.name ? `: ${program.name}` : ""}.`,
    program.admissionYear !== null ? `Năm tuyển sinh: ${program.admissionYear}.` : "",
    `Tổng số tín chỉ của chương trình: ${program.totalCredits !== null ? formatNumber(program.totalCredits) : "CTĐT chưa ghi"}.`,
    `Số học phần trong khung: ${unique.length} (${[required ? `${required} bắt buộc` : "", elective ? `${elective} tự chọn` : "",
      other ? `${other} chưa ghi loại` : ""].filter(Boolean).join(", ")}).`,
  ];
  const specialties = [...new Set(unique.map((course) => course.specialty).filter(isSpecialtyName))];
  if (specialties.length) intro.push(`Chuyên ngành: ${specialties.join(", ")}.`);
  if (unique.some((course) => isConditionOnly(course.code, course.type))) {
    intro.push("Giáo dục thể chất và Giáo dục quốc phòng là môn điều kiện (*): phải đạt nhưng không tính vào tín chỉ tích lũy và điểm trung bình.");
  }

  // Knowledge blocks: the CTĐT's groups with their credits, or the courses' "Khối" column when the workbook has none (K30).
  // A code listed in two groups (K27 71ITDS40503) is listed in both, once each.
  const rowsOf = (match: (course: CourseData) => boolean) => [...new Map(program.courses.filter(match).map((course) => [course.code, course])).values()];
  const blockOf = (course: CourseData) => course.block || "Chưa ghi khối";
  const sections = program.groups.length
    ? program.groups.map((group) => ({ label: group.label, credits: group.credits, courses: rowsOf((course) => course.groupId === group.id), fromGroup: true }))
    : [...new Set(program.courses.map(blockOf))]
      .map((block) => ({ label: block, credits: null, courses: rowsOf((course) => blockOf(course) === block), fromGroup: false }));
  const blockLines = sections.map((section) => {
    const bb = section.courses.filter((course) => /^(BB|BBKTL)$/i.test(course.type));
    const tc = section.courses.length - bb.length;
    const bbCredits = bb.reduce((total, course) => total + (course.credits ?? 0), 0);
    const kinds = [bb.length ? `${bb.length} bắt buộc, ${formatNumber(bbCredits)} tín chỉ bắt buộc` : "", tc ? `${tc} tự chọn` : ""].filter(Boolean).join("; ");
    const count = section.courses.length ? `${section.courses.length} học phần (${kinds})` : "";
    return section.fromGroup
      ? `- ${section.label}: ${credits(section.credits)}${count ? `; ${count}` : ""}.`
      : `- ${section.label}: ${count}.`;
  });
  const electiveLines = program.electives.map((group) =>
    `- ${group.code}: ${group.requiredCredits !== null ? `chọn đủ ${formatNumber(group.requiredCredits)} tín chỉ` : "CTĐT chưa ghi số tín chỉ phải chọn"} trong ${group.courseCodes.length} học phần.`);
  const listBlocks: Block[] = sections.filter((section) => section.courses.length).map((section) => ({
    heading: `Học phần khối ${section.label}`,
    lines: section.courses.map((course) => `- ${course.code} ${course.name}: ${credits(course.credits)}, ${shortTypeText(course.code, course.type)}`
      + `${isSpecialtyName(course.specialty) ? `, chuyên ngành ${course.specialty}` : ""}`),
  }));
  return chunksOf("curriculum", program.id, `Chương trình đào tạo ${programTitle(program)}`, "#curriculum", [
    { lines: intro },
    { heading: program.groups.length ? "Khối kiến thức (tín chỉ yêu cầu theo CTĐT)" : "Khối kiến thức (theo cột Khối của CTĐT)", lines: blockLines },
    { heading: "Nhóm tự chọn", lines: electiveLines },
    ...listBlocks,
  ]);
}

/* ------------------------------------------------------------------------ */
/* KHĐT chunks */

/** A KHĐT's chunks; realCodes: those of its CTĐT (file code → real code). */
export function planChunks(row: PlanRow, realCodes: ReadonlyMap<string, string> = new Map()): KnowledgeChunkInput[] {
  const data = recordOf(row.data);
  const major = majorInfo(data.major);
  const cohort = clean(row.cohortCode, 20).toUpperCase();
  const name = clean(data.name, 300);
  const total = toNumber(data.totalCredits);
  const terms = arrayOf(data.terms).map((value) => {
    const item = recordOf(value);
    return { code: clean(item.code, 20).toUpperCase(), semester: toInteger(item.semester), studyYear: toInteger(item.studyYear), credits: toNumber(item.sourceCredits) };
  }).filter((term) => term.code);
  const sections = new Map(arrayOf(data.sections).map((value) => {
    const item = recordOf(value);
    return [clean(item.id, 100), clean(item.label, 200).replace(/^Chọn(\d)/, "Chọn $1")] as const;
  }));
  const items = arrayOf(data.items).map((value) => {
    const item = recordOf(value);
    const code = codeKey(item.code);
    return {
      code: realCodes.get(code) ?? code, name: clean(item.name, 300), credits: toNumber(item.credits), type: clean(item.type, 60),
      termCode: clean(item.termCode, 20).toUpperCase(), sectionId: clean(item.sectionId, 100),
    };
  }).filter((item) => item.name);
  const title = `Kế hoạch đào tạo ${major.label} ${cohort}`;
  // "HK1 2023–2024 (năm thứ 1, học kỳ 1)": the term as the pages write it (user review 2026-10-30), with the words a
  // question uses ("năm thứ 1", "học kỳ 1") for the search.
  const termTitle = (term: (typeof terms)[number]) => /^HK\d{2}[1-3]$/.test(term.code)
    ? `${termName(term.code)} (${term.studyYear !== null ? `năm thứ ${term.studyYear}, ` : ""}học kỳ ${term.code.slice(4)})`
    : `${term.code}${term.studyYear !== null ? ` (năm thứ ${term.studyYear})` : ""}`;
  const itemLine = (item: (typeof items)[number]) =>
    `- ${item.code ? `${item.code} ` : ""}${item.name}: ${credits(item.credits)}, ${shortTypeText(item.code, item.type)}`;

  const overview = chunksOf("plan", row.id, title, "#plans", [
    { lines: [
      `Kế hoạch đào tạo (KHĐT) ngành ${major.label}, khóa ${cohort}${name ? `: ${name}` : ""}.`,
      total !== null ? `Tổng số tín chỉ theo kế hoạch: ${formatNumber(total)}.` : "",
      "KHĐT là kế hoạch giảng dạy dự kiến của Khoa theo từng học kỳ, không phải đăng ký học phần của bạn.",
    ] },
    { heading: `Các học kỳ (${terms.length}) và số tín chỉ theo kế hoạch`, lines: terms.map((term) =>
      `- ${termTitle(term)}: ${credits(term.credits)}, ${items.filter((item) => item.termCode === term.code).length} học phần`) },
  ]);
  const perTerm = terms.flatMap((term) => {
    const planned = items.filter((item) => item.termCode === term.code);
    if (!planned.length) return [];
    const blocks: Block[] = [
      { lines: [
        `Kế hoạch đào tạo ngành ${major.label} khóa ${cohort}, ${termTitle(term)}.`,
        `Số tín chỉ theo kế hoạch: ${term.credits !== null ? formatNumber(term.credits) : "KHĐT chưa ghi"}.`,
      ] },
      { heading: "Học phần", lines: planned.filter((item) => !sections.has(item.sectionId)).map(itemLine) },
    ];
    for (const [id, label] of sections) {
      const lines = planned.filter((item) => item.sectionId === id).map(itemLine);
      if (lines.length) blocks.push({ heading: label || "Nhóm học phần", lines });
    }
    return chunksOf("plan", `${row.id}:${term.code}`, `${title} – ${term.code}`, "#plans", blocks);
  });
  return [...overview, ...perTerm];
}

/* ------------------------------------------------------------------------ */
/* Graduation chunks */

export function graduationChunks(row: StandardRow): KnowledgeChunkInput[] {
  const data = recordOf(row.data);
  const cohort = clean(row.cohortCode, 20).toUpperCase();
  const name = clean(data.name, 300);
  const specialty = clean(data.specialty, 200);
  const scale = toNumber(data.gpaScale) ?? 4;
  const value = (key: string) => toNumber(data[key]);
  const groups = arrayOf(data.groups).map((item) => {
    const group = recordOf(item);
    return { id: clean(group.id, 100), name: clean(group.name, 200), kind: group.kind === "mandatory" ? "mandatory" : "elective", minimumCredits: toNumber(group.minimumCredits) };
  }).filter((group) => group.id);
  const courses = arrayOf(data.courses).map((item) => {
    const course = recordOf(item);
    return {
      groupId: clean(course.groupId, 100), code: codeKey(course.code), name: clean(course.name, 300), credits: toNumber(course.credits),
      conditionOnly: course.conditionOnly === true, alternativeCodes: arrayOf(course.alternativeCodes).map(codeKey).filter(Boolean),
    };
  }).filter((course) => course.code);
  const sameName = (group: (typeof groups)[number]) => groups.filter((other) => other.name === group.name).length > 1;
  // Repeated group names ("Nhóm tự chọn TC102" twice) are told apart by their size and first code, as on the student page.
  const groupName = (group: (typeof groups)[number]) => {
    const own = courses.filter((course) => course.groupId === group.id);
    return sameName(group) && own[0] ? `${group.name} (${own.length} môn, từ ${own[0].code})` : group.name || "Nhóm môn";
  };
  const minimum = value("minimumCredits");
  const kinds = ([["mandatoryCredits", "bắt buộc"], ["electiveCredits", "tự chọn"], ["freeElectiveCredits", "tự chọn tự do"]] as const)
    .flatMap(([key, label]) => { const amount = value(key); return amount === null ? [] : [`${label} ${formatNumber(amount)}`]; }).join(", ");
  const gpa = value("minimumGpa");
  const thresholds = [
    minimum !== null ? `tích lũy tối thiểu ${formatNumber(minimum)} tín chỉ${kinds ? ` (${kinds})` : ""}` : "",
    gpa !== null ? `điểm trung bình tích lũy tối thiểu ${formatNumber(gpa)} (thang ${formatNumber(scale)})` : "",
  ].filter(Boolean);
  // A mandatory group needs every course, an elective group its credits (competency-assessment/graduation.ts).
  const groupLines = groups.map((group) => {
    const count = courses.filter((course) => course.groupId === group.id).length;
    const named = fold(group.name).includes(group.kind === "mandatory" ? "bat buoc" : "tu chon");
    const kind = named ? "" : group.kind === "mandatory" ? "nhóm bắt buộc, " : "nhóm tự chọn, ";
    const listed = count ? ` trong ${count} môn` : " (tiêu chuẩn chưa liệt kê môn của nhóm)";
    return group.kind === "mandatory"
      ? `- ${groupName(group)}: ${kind}${count ? `cần đạt tất cả ${count} môn` : "cần đạt các môn của nhóm (tiêu chuẩn chưa liệt kê môn)"}`
        + `${group.minimumCredits !== null ? ` (yêu cầu ${formatNumber(group.minimumCredits)} tín chỉ)` : ""}.`
      : `- ${groupName(group)}: ${kind}cần đủ ${group.minimumCredits !== null ? `${formatNumber(group.minimumCredits)} tín chỉ` : "số tín chỉ chưa ghi"}${listed}.`;
  });
  const courseBlocks: Block[] = groups.map((group) => ({
    heading: `Môn của ${groupName(group)}`,
    lines: courses.filter((course) => course.groupId === group.id).map((course) => `- ${course.code} ${course.name}`
      + `${course.credits !== null ? `: ${credits(course.credits)}` : ""}${course.conditionOnly && !course.name.includes("(*)") ? ", môn điều kiện (*)" : ""}`
      + `${course.alternativeCodes.length ? `, mã khác: ${course.alternativeCodes.join(", ")}` : ""}`),
  }));
  const title = `Tiêu chuẩn xét tốt nghiệp ${cohort}${specialty ? ` ${specialty}` : " (chung của khóa)"}`;
  return chunksOf("graduation", row.id, title, "#graduation", [
    { lines: [
      `Tiêu chuẩn xét tốt nghiệp ${name || cohort}.`,
      `Khóa ${cohort}; ngành ${clean(data.major, 200) || "chưa ghi"}; ${specialty ? `chuyên ngành ${specialty}` : "tiêu chuẩn chung của khóa (không theo chuyên ngành)"}`
        + `${clean(data.classBlock, 100) ? `; khối lớp ${clean(data.classBlock, 100)}` : ""}.`,
      thresholds.length ? `Ngưỡng xét tốt nghiệp: ${thresholds.join("; ")}.` : "",
      clean(data.notes, 500),
      "Tiêu chuẩn của mỗi sinh viên được chọn theo khóa trong tài khoản và chuyên ngành trong hồ sơ; kết quả xét tốt nghiệp chính thức do nhà trường công bố.",
    ] },
    { heading: "Các nhóm điều kiện", lines: groupLines },
    ...courseBlocks,
  ]);
}

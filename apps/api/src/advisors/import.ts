// Import danh sách cố vấn học tập (AD-ADV-01, 03; 2026-11-03). The Khoa's workbook is read here without the database.
// Its own file (CVHT _Phan cong 2026_2027, user 2026-11-03) has title rows above the header STT | MGV | CVHT | EMAIL |
// MÃ LỚP | …, two visible sheets with the same assignment (one row per advisor for Phòng Đào tạo, classes written
// "71K27CNTT01, 02, 03", and one row per class) and hidden sheets, one of them about students. So every visible sheet whose
// header names the advisor, the email and the classes is read (the older template's headers too), a hidden sheet never;
// class cells are split into classes, the rows of one email in every sheet are one advisor with all their classes, and a
// class under two advisors is an error on both. planImport then says, from what the database holds (looked up by
// repository.ts), what applying would change: a new advisor, an update, nothing, or why the advisor cannot be imported.
// The file is authoritative for the advisors it lists; the others are untouched. Classes are stored as canonical codes
// (class-code.ts, QA 2026-11-04): a class written short (CNTT08) takes the cohort of its row's KHÓA cell (71K29CNTT08);
// one with no cohort at all is refused, as it would match no student.
// A file is imported again as often as it changes (user 2026-11-14: "Phải cho phép import lại file Excel sau khi dữ liệu thay
// đổi … Dòng không thay đổi giữ nguyên, dòng có nội dung thay đổi phải được cập nhật tương ứng"): an advisor whose row says
// what the list holds is "unchanged" and never written, one whose row differs is updated with exactly those changes. A
// column the file does not have (the Khoa's own file has no Đơn vị) says nothing about that field: it keeps what is stored.
// Files that differ from the template (QA 2026-11-14, user: "Kiểm thử các trường hợp file Excel sai cấu trúc, thêm cột,
// thừa dữ liệu hoặc khác file mẫu. Cần có cách xử lý và thông báo phù hợp"): a file without the list is refused with a
// message that names the sheet, the header row and the missing or unrecognised columns (missing_columns), a student list
// (MSSV) is never read as advisors (student_list), an old .xls or a password-protected file (legacy_workbook), too many rows
// (too_many_rows) and a header without rows (empty_workbook) say so; harmless extras are read past with a note: columns
// not used, a column given twice, rows below the table without an email or a class (totals, signatures), a header
// repeated below the table, a group title merged across a row, rows hidden in Excel. The template's example row, a date
// or a formula without a value in a cell that is read, an email with accents or invisible characters, two spellings of
// one advisor's name and a class without letters are errors of their row. Name and family name in two columns (Họ đệm |
// Tên) and common English headers are read.
import { roleLabel } from "../admin/audit/routes.js";
import type { AdvisorImportItem, AdvisorImportPreview } from "./model.js";
import type { AdvisorSheet, ImportNote } from "./import-sheets.js";

/** What the database holds for the workbook's emails and classes (repository.ts reads it). */
export type ImportLookups = {
  /** Accounts by lower-case email or username; more than one is ambiguous. */
  accounts: ReadonlyMap<string, readonly { id: string; role: string; isActive: boolean }[]>;
  /** Current advisors by account id. */
  advisors: ReadonlyMap<string, { name: string; staffCode: string | null; unit: string | null; classes: readonly string[] }>;
  /** Who advises each class now. */
  classOwners: ReadonlyMap<string, { userId: string; name: string }>;
  /** Classes that have at least one student account. */
  classesWithStudents: ReadonlySet<string>;
  staffDomains: ReadonlySet<string>;
};
/** An item of the preview with what applying needs: the account (null: to create) and whether its role becomes advisor. */
export type PlannedAdvisor = AdvisorImportItem & { sheet?: string; userId: string | null; roleChange: boolean };
/** The preview with the sheets read and the notes about them (readAdvisorSheets); items may name their sheet. */
export type AdvisorPreview = AdvisorImportPreview & { items: (AdvisorImportItem & { sheet?: string })[]; sheets: string[]; notes: ImportNote[] };

const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();
/**
 * The school's student mailbox domain. An advisor may have such an email too (user 2026-11-07: "cho phép cả
 * @vanlanguni.vn"); with the advisor role the account uses the admin portal only, like every admin-portal role.
 * STAFF_EMAIL_DOMAINS stays the staff mailboxes alone: it also decides who never uses the student portal.
 */
export const STUDENT_EMAIL_DOMAIN = "vanlanguni.vn";
/** The domains an advisor's email may have: the staff mailboxes (STAFF_EMAIL_DOMAINS) and the student one. */
export const advisorEmailDomains = (staffDomains: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...[...staffDomains].map((domain) => domain.toLowerCase()), STUDENT_EMAIL_DOMAIN]);
/** The email has one of the advisor domains. */
export const isAdvisorEmail = (email: string, staffDomains: ReadonlySet<string>) => advisorEmailDomains(staffDomains).has(domainOf(email));
/** "@vlu.edu.vn hoặc @vanlanguni.vn" */
export const advisorDomainText = (staffDomains: ReadonlySet<string>) => {
  const domains = [...advisorEmailDomains(staffDomains)].map((domain) => `@${domain}`);
  return domains.length > 1 ? `${domains.slice(0, -1).join(", ")} hoặc ${domains.at(-1)}` : domains.join("");
};
const words = (list: readonly string[]) => list.join(", ");
/** One account, one role (portal rule): a student account advises only once Tài khoản gives it the advisor role. */
export const STUDENT_ACCOUNT_PROBLEM = "Email này đang là tài khoản sinh viên; đổi vai trò ở trang Tài khoản trước nếu muốn cho làm cố vấn học tập.";
// Roles an import leaves as they are: the advisor keeps the rights of the role and advises the classes too.
const KEPT_ROLES = new Set(["admin", "faculty_board", "department_head", "advisor"]);

/** The same text, whatever Unicode form its accents are written in; null is empty. */
const sameText = (a: string | null, b: string | null) => (a ?? "").normalize("NFC") === (b ?? "").normalize("NFC");

/**
 * The preview of a workbook against the database (AD-ADV-03), and the plan applying it follows. Imported again, a file
 * finds its advisors in the list: those whose rows say what is stored are "unchanged" (apply skips them), the others are
 * "update" with what differs. A field without a column in the file (unread) takes the stored value: it is no change.
 */
export function planImport(fileName: string, sheet: AdvisorSheet, lookups: ImportLookups): { preview: AdvisorPreview; plan: PlannedAdvisor[] } {
  const plan: PlannedAdvisor[] = sheet.items.map(({ unread = [], ...read }) => {
    const problems = [...read.problems];
    // A school account only (staff or student mailbox), as the form's own rule (repository.ts).
    if (read.email && !problems.some((problem) => problem.startsWith("Email")) && !isAdvisorEmail(read.email, lookups.staffDomains)) {
      problems.push(`Email không phải email của trường (${advisorDomainText(lookups.staffDomains)}).`);
    }
    const matches = read.email ? lookups.accounts.get(read.email) ?? [] : [];
    if (matches.length > 1) problems.push("Email này trùng với nhiều tài khoản trong EduPath AI.");
    const account = matches.length === 1 ? matches[0]! : null;
    if (account?.role === "student") problems.push(STUDENT_ACCOUNT_PROBLEM);
    if (account && !account.isActive) problems.push("Tài khoản của email này đang bị khóa; mở khóa ở trang Tài khoản trước.");
    const existing = account ? lookups.advisors.get(account.id) : undefined;
    const item = {
      ...read,
      staffCode: unread.includes("staffCode") ? existing?.staffCode ?? null : read.staffCode,
      unit: unread.includes("unit") ? existing?.unit ?? null : read.unit,
    };
    if (problems.length) {
      return { ...item, problems, status: "error", changes: [], emptyClasses: [], userId: account?.id ?? null, roleChange: false };
    }
    const roleChange = Boolean(account && !KEPT_ROLES.has(account.role));
    const moves = item.classes.flatMap((name) => {
      const owner = lookups.classOwners.get(name);
      return owner && owner.userId !== account?.id ? [`Lớp ${name} chuyển từ ${owner.name}`] : [];
    });
    // A class nobody studies in yet (a new cohort) is imported all the same, with a warning.
    const emptyClasses = item.classes.filter((name) => !lookups.classesWithStudents.has(name));
    const roleWords = !account ? ["Tạo tài khoản, chờ đăng nhập Microsoft lần đầu"]
      : roleChange ? [`Đổi vai trò ${roleLabel(account.role)} thành Cố vấn học tập`]
        : account.role !== "advisor" ? [`Giữ vai trò ${roleLabel(account.role)}`] : [];
    if (!existing) {
      return { ...item, problems, status: "add", emptyClasses, userId: account?.id ?? null, roleChange,
        changes: ["Thêm cố vấn học tập mới", ...roleWords, `Phụ trách ${item.classes.length} lớp: ${words(item.classes)}`, ...moves] };
    }
    const changes: string[] = [];
    if (!sameText(existing.name, item.name)) changes.push(`Đổi họ và tên: ${existing.name} → ${item.name}`);
    if (!sameText(existing.staffCode, item.staffCode)) changes.push(`Đổi mã giảng viên: ${existing.staffCode ?? "trống"} → ${item.staffCode ?? "trống"}`);
    if (!sameText(existing.unit, item.unit)) changes.push(`Đổi đơn vị: ${existing.unit ?? "trống"} → ${item.unit ?? "trống"}`);
    if (roleChange) changes.push(...roleWords);
    const added = item.classes.filter((name) => !existing.classes.includes(name));
    const removed = existing.classes.filter((name) => !item.classes.includes(name));
    if (added.length) changes.push(`Thêm lớp ${words(added)}`);
    if (removed.length) changes.push(`Bỏ lớp ${words(removed)}`);
    changes.push(...moves);
    return { ...item, problems, status: changes.length ? "update" : "unchanged", changes, emptyClasses, userId: account!.id, roleChange };
  });
  const valid = plan.filter((item) => item.status !== "error");
  const count = (status: PlannedAdvisor["status"]) => plan.filter((item) => item.status === status).length;
  const preview: AdvisorPreview = {
    fileName, rows: sheet.rows, fileProblems: sheet.fileProblems, sheets: sheet.sheets ?? [], notes: sheet.notes ?? [],
    items: plan.map(({ userId: _userId, roleChange: _roleChange, ...item }) => item),
    summary: {
      add: count("add"), update: count("update"), unchanged: count("unchanged"), error: count("error"),
      classes: new Set(valid.flatMap((item) => item.classes)).size,
      moved: valid.reduce((total, item) => total + item.changes.filter((change) => change.startsWith("Lớp ") && change.includes(" chuyển từ ")).length, 0),
    },
  };
  return { preview, plan };
}

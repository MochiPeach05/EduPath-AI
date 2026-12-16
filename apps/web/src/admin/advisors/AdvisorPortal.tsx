import { useRef, useState } from "react";
import { ActionMenu, Pagination, Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { CheckedForm } from "../common/CheckedForm";
import { useLiveFilters } from "../../shared/use-live-filters";
import { sortParams, sortRows, useTableSort, type SortRule, type TableSort } from "../common/table-sort";
import {
  ADVISOR_PORTAL_API, type AdvisedStudentRow, type AdvisorClass, type AdvisorMe,
} from "../../shared/advisor-types";
import { STUDENT_STATUS_TEXT, advisorRequest, isStudentStatus, openStudentPage } from "./advisor-admin";
import { rosterClassesOf, rosterRemovedText, rosterResultText } from "./advisor-roster-types";
import AdvisorRosterImport, { RosterRemoveDialog } from "./AdvisorRosterImport";
import "../curricula/curricula.css";
import "../careers/careers.css";
import "./advisors.css";

// Quản lý sinh viên (AD-AST-01…09; user 2026-11-03: "Cái mục quyền cố vấn sửa lại thành quản lý sinh viên … ấn xem chi tiết
// từng sinh viên … là quản trị viên có giao diện của sinh viên bên trang sinh viên luôn"). The admins and Ban chủ nhiệm khoa
// see every class and student (scope "all"), a cố vấn học tập the classes the Khoa assigned (scope "own"): the classes,
// then their students (search, class and status filters, sorted and paged on the server), each with "Xem chi tiết", which
// opens the student portal of that student in a tab of its own (advisor-view.ts), then what may be done there, as the API
// lists it (permissions.ts). The button "Import danh sách sinh viên" at the right of the classes' heading imports class lists
// (user 2026-12-16; danh sách lớp, AdvisorRosterImport.tsx), each student into the class of their row, and each class's ⋮
// menu the list of that class (reviewer note 2026-11-14): their students are listed before they sign in, as "Chưa đăng
// nhập". Contract: advisor-types.ts.

/** all: every student (admins, Ban chủ nhiệm khoa); own: the classes the signed-in account advises (GET /me). */
export type StudentScope = AdvisorMe["scope"];

/** What the page says it shows, for each scope. */
export const SCOPE_TEXT: Record<StudentScope, { lead: string; classes: string; students: string; noClass: string; noStudent: string }> = {
  all: {
    lead: "Bạn xem được mọi sinh viên của Khoa; cố vấn học tập chỉ xem sinh viên các lớp mình phụ trách.",
    classes: "Lớp", students: "Sinh viên",
    noClass: "Chưa có lớp nào có sinh viên trong EduPath AI. Bấm Import danh sách sinh viên để nhập danh sách lớp từ tệp Excel.",
    noStudent: "Chưa có sinh viên nào. Bấm Import danh sách sinh viên ở đầu bảng lớp để nhập trước danh sách lớp.",
  },
  own: {
    lead: "Bạn xem được sinh viên của các lớp Khoa phân công cho bạn.",
    classes: "Lớp phụ trách", students: "Sinh viên lớp phụ trách",
    noClass: "Bạn chưa được phân công lớp nào. Khoa thêm lớp phụ trách cho cố vấn ở trang Danh sách cố vấn học tập.",
    noStudent: "Chưa có sinh viên nào của lớp bạn phụ trách. Bấm Import danh sách sinh viên ở đầu bảng lớp để nhập trước danh sách lớp.",
  },
};

export default function AdvisorPortal({ scope }: { scope: StudentScope }) {
  const text = SCOPE_TEXT[scope];
  return <section className="cm-workspace career-workspace av-workspace">
    <p className="av-lead">{text.lead} Bấm Xem chi tiết để mở trang của một sinh viên ở thẻ mới, như chính sinh viên đó thấy.</p>
    <StudentManagement scope={scope} />
  </section>;
}

/** "38/45": the students of the class that did a step, out of its students. */
const share = (count: number, total: number) => `${count.toLocaleString("vi-VN")}/${total.toLocaleString("vi-VN")}`;

const classSort: Record<string, SortRule<AdvisorClass>> = {
  className: { value: (row) => row.className },
  cohort: { value: (row) => row.cohort },
  advisorName: { value: (row) => row.advisorName, by: "name" },
  students: { value: (row) => row.students, by: "number" },
  signedIn: { value: (row) => (row.students ? row.signedIn / row.students : null), by: "number" },
  withTranscript: { value: (row) => (row.students ? row.withTranscript / row.students : null), by: "number" },
  assessed: { value: (row) => (row.students ? row.assessed / row.students : null), by: "number" },
  surveyDone: { value: (row) => (row.students ? row.surveyDone / row.students : null), by: "number" },
  roadmap: { value: (row) => (row.students ? row.roadmap / row.students : null), by: "number" },
};

/**
 * The classes (AD-AST-01; exported for its test). showAdvisor: the column of each class's cố vấn học tập (scope "all").
 * Each row's actions are in the shared ⋮ menu (reviewer note 2026-11-14, user: "Cô đề xuất dùng menu ba chấm để nhóm các
 * thao tác “Xem danh sách sinh viên” và “Import danh sách sinh viên”, giúp giao diện gọn hơn"); the chosen class's row is
 * the current one. onImport: the import of a class list, for the classes the account may import (every class listed here:
 * its own classes, or every class for admins and Ban chủ nhiệm khoa; the API checks it again). Sinh viên counts the whole
 * class, its class list's students who never signed in too; Đã đăng nhập those with an account.
 */
export function ClassTable({ classes, sort, sortHeader, selected, onPick, onImport, showAdvisor = false }: {
  classes: readonly AdvisorClass[]; sort: TableSort; sortHeader: ReturnType<typeof useTableSort>["sortHeader"]; selected: string;
  onPick: (className: string) => void; onImport?: (className: string) => void; showAdvisor?: boolean;
}) {
  return <div className="cm-table-scroll"><table className={`cm-table av-classes-table${showAdvisor ? " av-classes-table-all" : ""}`}>
    <thead><tr>{sortHeader("Khóa", "cohort")}{sortHeader("Lớp", "className")}{showAdvisor && sortHeader("Cố vấn học tập", "advisorName")}{sortHeader("Sinh viên", "students")}
      {sortHeader("Đã đăng nhập", "signedIn")}{sortHeader("Có bảng điểm", "withTranscript")}{sortHeader("Đã đánh giá năng lực", "assessed")}{sortHeader("Đã làm khảo sát", "surveyDone")}{sortHeader("Có Lộ trình AI", "roadmap")}
      <th scope="col">Thao tác</th></tr></thead>
    <tbody>{sortRows(classes, classSort, sort).map(({ row }) => <tr key={row.className} className={row.className === selected ? "av-row-current" : undefined}
      aria-current={row.className === selected ? "true" : undefined}>
      <td>{row.cohort ?? "—"}</td>
      <td><strong>{row.className}</strong></td>
      {showAdvisor && <td>{row.advisorName?.trim() ? row.advisorName : <span className="career-empty">Chưa phân công</span>}</td>}
      <td className="av-num">{row.students.toLocaleString("vi-VN")}</td>
      <td className="av-num">{share(row.signedIn, row.students)}</td>
      <td className="av-num">{share(row.withTranscript, row.students)}</td>
      <td className="av-num">{share(row.assessed, row.students)}</td>
      <td className="av-num">{share(row.surveyDone, row.students)}</td>
      <td className="av-num">{share(row.roadmap, row.students)}</td>
      <td><ActionMenu label={`Thao tác với lớp ${row.className}`} items={[
        { key: "students", icon: "users", label: "Xem danh sách sinh viên", onSelect: () => onPick(row.className) },
        ...(onImport ? [{ key: "import", icon: "upload", label: "Import danh sách sinh viên", onSelect: () => onImport(row.className) }] : []),
      ]} /></td>
    </tr>)}</tbody>
  </table></div>;
}

/** One step of a student: done ("Có") or not yet ("Chưa"); words, not colour alone. */
function Step({ done, label }: { done: boolean; label: string }) {
  return <span className={`av-step ${done ? "av-step-done" : "av-step-todo"}`} title={`${label}: ${done ? "đã có" : "chưa có"}`}>
    {done && <Icon name="check" />}{done ? "Có" : "Chưa"}
  </span>;
}

/** What opens a student's page: their account, else the MSSV of their class list row (the API makes the account, 075). */
export const studentPageKey = (student: Pick<AdvisedStudentRow, "userId" | "studentCode">) => student.userId ?? student.studentCode;

/**
 * One page of the students (AD-AST-02…06; exported for its test): "Xem chi tiết" opens the student's own page, also of a
 * student of a class list who never signed in (user 2026-12-16: "CVHT hay Quản trị viên vẫn có quyền thao tác như các bạn
 * sinh viên khác dù sinh viên đã đăng nhập hay chưa"). Such a row says Chưa đăng nhập, with the school email of the list,
 * and its ⋮ menu removes the student from the list (onRemove; the API checks the class and that they never signed in).
 */
export function StudentTable({ students, page, sortHeader, opening, onOpen, onRemove }: {
  students: readonly AdvisedStudentRow[]; page: number; sortHeader: ReturnType<typeof useTableSort>["sortHeader"]; opening: string | null;
  onOpen: (student: AdvisedStudentRow) => void; onRemove?: (student: AdvisedStudentRow) => void;
}) {
  return <div className="cm-table-scroll"><table className="cm-table av-students-table">
    <thead><tr>{sortHeader("STT", "stt", "cm-stt")}{sortHeader("Sinh viên", "name")}{sortHeader("Lớp", "className")}{sortHeader("Chuyên ngành", "specialty")}
      {sortHeader("Vị trí mục tiêu", "targetCareer")}{sortHeader("Bảng điểm", "hasTranscript")}{sortHeader("Đánh giá năng lực", "assessed")}
      {sortHeader("Khảo sát", "surveyDone")}{sortHeader("Lộ trình AI", "roadmap")}<th scope="col">Thao tác</th></tr></thead>
    <tbody>{students.map((student, index) => {
      const key = studentPageKey(student);
      return <tr key={student.userId ?? `list-${student.studentCode}`} className={student.signedIn ? undefined : "av-row-listed"}>
        <td className="cm-stt">{student.stt ?? (page - 1) * 10 + index + 1}</td>
        <td><strong>{student.name}</strong><small>{student.studentCode ? `MSSV ${student.studentCode}` : "Chưa có MSSV"}</small>
          {!student.signedIn && <>{student.email && <small>{student.email}</small>}<span className="am-state av-state am-not-signed-in av-listed-state">Chưa đăng nhập</span></>}</td>
        <td className="av-class-code">{student.className}{student.cohort && <small>{student.cohort}</small>}</td>
        <td>{student.specialty ?? <span className="career-empty">Chưa chọn</span>}</td>
        <td>{student.targetCareer ?? <span className="career-empty">Chưa chọn</span>}</td>
        <td><Step done={student.hasTranscript} label="Bảng điểm" /></td>
        <td><Step done={student.assessed} label="Đánh giá năng lực" /></td>
        <td><Step done={student.surveyDone} label="Khảo sát nhanh" /></td>
        <td><Step done={student.roadmap} label="Lộ trình AI" /></td>
        <td><div className="av-row-actions">
          {key && <button type="button" className="am-primary av-open" disabled={opening !== null} onClick={() => onOpen(student)}>
            <Icon name="eye" /> {opening === key ? "Đang mở…" : "Xem chi tiết"}</button>}
          {!student.signedIn && student.studentCode && onRemove && <ActionMenu label={`Thao tác với sinh viên ${student.name}`} items={[
            { key: "remove", icon: "trash", label: "Xóa khỏi danh sách lớp", danger: true, onSelect: () => onRemove(student) },
          ]} />}
        </div></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

const emptyFilters = { q: "", class: "", status: "all" };

/**
 * The filters after Xem danh sách sinh viên on a class: that class, the other filters kept (exported for its test). A
 * second choice of the same class keeps it (QA 2026-11-04: it cleared the filter and listed every class); Xóa bộ lọc or
 * "Tất cả lớp" clears it.
 */
export const withClass = <T extends { class: string }>(filters: T, className: string): T => ({ ...filters, class: className });

function StudentManagement({ scope }: { scope: StudentScope }) {
  const text = SCOPE_TEXT[scope];
  // An import of a class list changes the classes and the students: both are read again.
  const [revision, setRevision] = useState(0);
  // The import dialog: of a class (its ⋮ menu) or, className null, of the page's button (each student in the class of their row).
  const [importing, setImporting] = useState<{ className: string | null } | null>(null);
  const [removing, setRemoving] = useState<AdvisedStudentRow | null>(null);
  const [notice, setNotice] = useState("");
  const classes = useData<{ items: AdvisorClass[] }>(`${ADVISOR_PORTAL_API}/classes`, revision);
  const classTable = useTableSort();
  const { draft, setDraft, filters, page, setPage, flush, reset } = useLiveFilters(emptyFilters);
  // The server sorts and pages the students (advisors/portal-router.ts); STT stays the row's number in the list by name.
  const studentTable = useTableSort(() => setPage(1));
  const params = sortParams(studentTable.sort, new URLSearchParams({ page: String(page), pageSize: "10" }));
  if (filters.q) params.set("q", filters.q);
  if (filters.class) params.set("class", filters.class);
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  const students = useData<{ items: AdvisedStudentRow[]; total: number }>(`${ADVISOR_PORTAL_API}/students?${params}`, revision);
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState("");
  const [blocked, setBlocked] = useState<{ url: string; name: string } | null>(null);
  const studentsPanel = useRef<HTMLElement>(null);
  const items = classes.data?.items ?? [];
  const pickClass = (className: string) => {
    setDraft(withClass(draft, className));
    studentsPanel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // A student of a class list without an account is opened by the MSSV: the API makes their account first (075), so the
  // list is read again and their row gets it.
  const open = async (student: AdvisedStudentRow) => {
    const key = studentPageKey(student);
    if (!key) return;
    setOpening(key); setOpenError(""); setBlocked(null);
    try {
      const url = await openStudentPage(() => advisorRequest<{ url: string }>(`${ADVISOR_PORTAL_API}/students/${encodeURIComponent(key)}/open`,
        { method: "POST", body: "{}" }));
      if (url) setBlocked({ url, name: student.name });
    } catch (failure) { setOpenError((failure as Error).message); }
    finally {
      setOpening(null);
      if (!student.userId) setRevision((value) => value + 1);
    }
  };
  const filtered = Boolean(filters.q || filters.class || filters.status !== "all");
  return <>
    <section className="cm-panel" aria-labelledby="av-classes-title">
      <div className="career-list-heading">
        <div>
          <h2 id="av-classes-title">{text.classes}{classes.data && <span className="am-count">{items.length}</span>}</h2>
          <p>Bấm Import danh sách sinh viên để nhập danh sách lớp từ tệp Excel (tệp tải từ hệ thống của trường hoặc theo tệp mẫu), mỗi sinh viên vào đúng lớp ghi ở cột Lớp học phần, kể cả sinh viên chưa đăng nhập EduPath AI. Ở cột Thao tác, chọn Xem danh sách sinh viên để xem sinh viên của một lớp.</p>
        </div>
        {(scope === "all" || items.length > 0) && <div className="av-heading-actions">
          <button type="button" className="am-outline" onClick={() => { setNotice(""); setImporting({ className: null }); }}>
            <Icon name="upload" /> Import danh sách sinh viên</button>
        </div>}
      </div>
      {notice && <p className="cm-success av-notice av-roster-notice" role="status">{notice}</p>}
      <Status {...classes} />
      {classes.data && (items.length
        ? <ClassTable classes={items} sort={classTable.sort} sortHeader={classTable.sortHeader} selected={filters.class} onPick={pickClass}
          onImport={(className) => { setNotice(""); setImporting({ className }); }} showAdvisor={scope === "all"} />
        : <p className="am-empty">{text.noClass}</p>)}
    </section>
    {importing && <AdvisorRosterImport className={importing.className} ownClasses={scope === "own" ? items.map((item) => item.className) : null}
      close={() => setImporting(null)} imported={(result) => {
        setNotice(rosterResultText(importing.className, result, rosterClassesOf(result.preview))); setImporting(null); setRevision((value) => value + 1);
      }} />}
    {removing && <RosterRemoveDialog student={removing} close={() => setRemoving(null)} removed={() => {
      setNotice(rosterRemovedText(removing)); setRemoving(null); setRevision((value) => value + 1);
    }} />}
    <section ref={studentsPanel} className="cm-panel av-students" aria-labelledby="av-students-title">
      <div className="career-list-heading">
        <div>
          <h2 id="av-students-title">{text.students}{students.data && <span className="am-count">{students.data.total}</span>}</h2>
          <p>Ở trang sinh viên, bạn xem được các mục sinh viên đã cung cấp, có thể import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa Kế hoạch học kỳ, làm Khảo sát định hướng, chạy Đánh giá năng lực, Lộ trình AI và hỏi Trợ lý AI thay sinh viên. Mỗi việc làm thay được ghi vào Nhật ký thao tác và báo cho sinh viên.
            Sinh viên có trong danh sách lớp nhưng chưa đăng nhập hiện “Chưa đăng nhập”; bạn vẫn mở trang và làm thay được như với sinh viên khác. Khi sinh viên đăng nhập lần đầu bằng tài khoản Microsoft của trường, tài khoản được ghép theo MSSV và sinh viên thấy mọi việc đã làm thay.</p>
        </div>
      </div>
      <CheckedForm className="cm-filters av-student-filters" onSubmit={(event) => { event.preventDefault(); flush(); }}>
        <label className="cm-search">Tìm sinh viên<input type="search" maxLength={120} value={draft.q} placeholder="MSSV hoặc họ tên…" onChange={(event) => setDraft({ ...draft, q: event.target.value })} /></label>
        <label>Lớp<select value={draft.class} onChange={(event) => setDraft({ ...draft, class: event.target.value })}>
          <option value="">Tất cả lớp</option>{items.map((item) => <option key={item.className} value={item.className}>{item.className}</option>)}</select></label>
        <label>Tình trạng<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: isStudentStatus(event.target.value) ? event.target.value : "all" })}>
          {Object.entries(STUDENT_STATUS_TEXT).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="am-quiet" type="button" onClick={reset}>Xóa bộ lọc</button>
      </CheckedForm>
      {openError && <p className="admin-error av-open-error" role="alert">{openError}</p>}
      {blocked && <p className="cm-warning av-open-blocked" role="status">Trình duyệt chặn mở thẻ mới. <a href={blocked.url} target="_blank" rel="noopener">Mở trang của {blocked.name}</a></p>}
      <Status {...students} />
      {students.data && <>
        <StudentTable students={students.data.items} page={page} sortHeader={studentTable.sortHeader} opening={opening} onOpen={(student) => void open(student)}
          onRemove={(student) => { setNotice(""); setRemoving(student); }} />
        {!students.data.items.length && <p className="am-empty">{filtered ? "Không có sinh viên phù hợp. Thử từ khóa khác hoặc xóa bộ lọc." : text.noStudent}</p>}
        <Pagination total={students.data.total} page={page} setPage={setPage} />
      </>}
    </section>
  </>;
}

// The detail page of one curriculum: summary, tabs (courses, rules, warnings, history) and its dialogs.
import { useEffect, useRef, useState } from "react";
import { Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { CurriculumCourse, CurriculumData, CurriculumDetail } from "./curriculum-types";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { SourceDownloadLink } from "../common/source-download";
import { date, endpoint } from "./curriculum-admin";
import { Summary, WarningList } from "./CurriculumSummary";
import { ImportDialog } from "./CurriculumImportDialog";
import { Courses } from "./CurriculumCourses";
import { GroupCoursePicker } from "./CurriculumGroupCoursePicker";
import { DeleteCourseDialog } from "./CurriculumDeleteCourseDialog";
import { MetadataDialog } from "./CurriculumMetadataDialog";
import { StatusDialog } from "./CurriculumStatusDialog";
import { CourseDialog } from "./CurriculumCourseDialog";

// The columns of Điều kiện học phần that sort: Tiên quyết before Học trước, Cần rà soát first.
const relationSort: Record<string, SortRule<CurriculumData["relations"][number]>> = {
  course: { value: (r) => r.courseCode },
  kind: { value: (r) => r.kind, order: ["prerequisite", "prior"] },
  raw: { value: (r) => r.raw },
  review: { value: (r) => r.reviewRequired, order: [true, false] },
};

export function CurriculumView({
  id,
  canManage,
  back,
}: {
  id: string;
  canManage: boolean;
  back: () => void;
}) {
  const [revision, setRevision] = useState(0),
    [version, setVersion] = useState(""),
    [tab, setTab] = useState("courses"),
    [edit, setEdit] = useState<"metadata" | "import" | "status" | null>(null),
    [course, setCourse] = useState<CurriculumCourse | null>(null),
    [courseMode, setCourseMode] = useState<"view" | "edit" | "add" | "delete">(
      "view",
    ),
    [groupAction, setGroupAction] = useState<{
      id: string;
      mode: "edit" | "delete";
    } | null>(null),
    [notice, setNotice] = useState("");
  const remote = useData<CurriculumDetail>(
    `${endpoint}/${id}${version ? "?revision=" + version : ""}`,
    revision,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  // Only after a load the person waited for; background refreshes must not move focus.
  useEffect(() => { if (!remote.loading) heading.current?.focus(); }, [remote.loading]);
  // The sort of the Điều kiện học phần table; Cấu trúc học phần keeps its own (Courses).
  const { sort, sortHeader } = useTableSort();
  const current = remote.data;
  const historical = current && current.revisionId !== current.history[0]?.id;
  const mutable = canManage && !historical;
  function saved() {
    setEdit(null);
    setCourse(null);
    setGroupAction(null);
    setVersion("");
    setRevision((n) => n + 1);
    setNotice("Đã lưu thay đổi. Dữ liệu và phiên bản trước được giữ nguyên.");
  }
  function actOnCourse(
    c: CurriculumCourse,
    mode: "view" | "edit" | "add" | "delete",
  ) {
    setCourseMode(mode);
    setCourse(c);
    setGroupAction(null);
  }
  function addToGroup(groupId: string) {
    actOnCourse(
      {
        position: 1,
        code: "",
        name: "",
        englishName: "",
        description: "",
        credits: 3,
        type: "",
        block: "",
        specialty: "",
        semester: null,
        studyYear: null,
        prerequisite: "",
        prior: "",
        notes: "",
        department: "",
        departmentCode: "",
        hours: {
          lecture: null,
          practice: null,
          project: null,
          internship: null,
        },
        groupId,
        sourceRow: 0,
        sourceSheet: "Thêm trực tiếp",
        sourceCells: {},
      },
      "add",
    );
  }
  return (
    <section className="cm-workspace">
      <div className="cm-toolbar">
        <button className="am-outline" onClick={back}>
          <Icon name="back" /> Trở về danh sách
        </button>
      </div>
      <Status {...remote} />
      {current && (
        <>
          <div className="cm-panel cm-intro">
            <div className="cm-toolbar">
              <div>
                <p className="cm-eyebrow">
                  {current.data.major} · {current.data.cohortCode}
                </p>
                <h2 ref={heading} tabIndex={-1}>
                  {current.data.name}
                </h2>
                <p>
                  <span
                    className={`cm-tag ${current.isActive ? "cm-open" : ""}`}
                  >
                    {current.isActive ? "Đang mở" : "Đã khóa"}
                  </span>{" "}
                  <span>
                    Phiên bản {current.version}{" "}
                    {historical ? "· Bản lưu lịch sử" : ""}
                  </span>
                </p>
              </div>
            </div>
            {mutable && (
              <button
                className="am-icon-btn cm-metadata-edit"
                title="Chỉnh sửa thông tin khung"
                aria-label="Chỉnh sửa thông tin khung"
                onClick={() => setEdit("metadata")}
              >
                <Icon name="edit" />
              </button>
            )}
            <Summary data={current.data} />
            {current.data.notes && (
              <p className="cm-prewrap">{current.data.notes}</p>
            )}
            {/* The source workbook is the Quản trị viên's (no CVHT row in the function list, 2026-11-04). */}
            {canManage && (
              <div className="cm-actions">
                <SourceDownloadLink
                  href={`${endpoint}/${id}/source/${current.revisionId}`}
                  fallbackName="khung-ctdt-goc.xlsx"
                  label="Tải xuống Excel CTĐT"
                  title="Tải xuống tệp Excel CTĐT đã import; các chỉnh sửa trực tiếp được lưu trong phiên bản trên hệ thống"
                />
                {mutable && (
                  <>
                    <button
                      className="am-outline"
                      onClick={() => setEdit("import")}
                    >
                      <Icon name="upload" /> Cập nhật CTĐT từ Excel
                    </button>
                    <button
                      className="am-outline"
                      onClick={() => setEdit("status")}
                    >
                      <Icon name={current.isActive ? "lock" : "unlock"} />{" "}
                      {current.isActive ? "Khóa khung" : "Mở khóa khung"}
                    </button>
                  </>
                )}
              </div>
            )}
            <p className="cm-help">
              Tệp nguồn: {current.sourceFilename}. Tổng tín chỉ chương trình
              không phải tổng của tất cả các học phần tự chọn và chuyên ngành.
              {canManage && " Tệp tải xuống là tệp Excel CTĐT đã import; các chỉnh sửa trực tiếp được lưu trong phiên bản trên hệ thống."}
            </p>
          </div>
          {notice && (
            <p className="cm-success" role="status">
              {notice}
            </p>
          )}
          <div className="cm-panel">
            <div className="cm-tabs" aria-label="Nội dung khung CTĐT">
              {[
                ["courses", "Cấu trúc học phần"],
                ["rules", "Nhóm & điều kiện"],
                ["warnings", `Cảnh báo (${current.data.warnings.length})`],
                ["history", "Lịch sử phiên bản"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={tab === value}
                  onClick={() => setTab(value!)}
                >
                  <Icon name={value === "history" ? "clock" : value === "warnings" ? "info" : value === "rules" ? "shield" : "book"} /> {label}
                </button>
              ))}
            </div>
            {tab === "courses" && (
              <Courses
                data={current.data}
                open={(c) => actOnCourse(c, "view")}
                onGroupAction={
                  mutable
                    ? (groupId, mode) =>
                      mode === "add"
                        ? addToGroup(groupId)
                        : setGroupAction({ id: groupId, mode })
                    : undefined
                }
              />
            )}
            {tab === "rules" && (
              <div className="cm-dialog-body">
                <h3>Các khối trong khung gốc</h3>
                <div className="cm-blocks">
                  {current.data.groups.map((g) => (
                    <div key={g.id}>
                      <strong>{g.label}</strong>
                      <span>
                        {g.credits === null
                          ? "Chưa ghi số tín chỉ"
                          : g.credits + " tín chỉ theo khung"}
                      </span>
                    </div>
                  ))}
                </div>
                <h3>Nhóm tự chọn</h3>
                <p className="cm-help">
                  Các nhóm và chuyên ngành là những lựa chọn theo quy định;
                  không mặc định sinh viên học tất cả.
                </p>
                <div className="cm-blocks">
                  {current.data.electives.map((g) => (
                    <div key={g.code}>
                      <strong>{g.code}</strong>
                      <span>
                        {g.requiredCredits === null
                          ? "Số tín chỉ phải chọn: cần rà soát khung gốc"
                          : `Chọn ${g.requiredCredits} tín chỉ`}
                      </span>
                      <small>{g.courseCodes.length} phương án học phần</small>
                    </div>
                  ))}
                </div>
                <h3>Điều kiện học phần</h3>
                <div className="cm-table-scroll">
                  <table className="cm-table">
                    <thead>
                      <tr>
                        {sortHeader("STT", "stt", "cm-stt")}
                        {sortHeader("Học phần", "course")}
                        {sortHeader("Loại điều kiện", "kind")}
                        {sortHeader("Nội dung", "raw")}
                        {sortHeader("Đối chiếu", "review")}
                      </tr>
                    </thead>
                    <tbody>
                      {sortRows(current.data.relations, relationSort, sort).map(({ row: r, stt }) => (
                        <tr key={r.courseCode + r.kind}>
                          <td className="cm-stt">{stt}</td>
                          <td>{r.courseCode}</td>
                          <td>
                            {r.kind === "prior" ? "Học trước" : "Tiên quyết"}
                          </td>
                          <td className="cm-prewrap">{r.raw}</td>
                          <td>
                            {r.reviewRequired ? (
                              <span className="cm-warning-text">
                                Cần rà soát
                              </span>
                            ) : (
                              "Đã nhận diện mã trong khung"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {tab === "warnings" && (
              <div className="cm-dialog-body">
                <WarningList data={current.data} />
              </div>
            )}
            {tab === "history" && (
              <div className="cm-dialog-body">
                <h3>Lịch sử cập nhật</h3>
                <p>
                  Chọn một phiên bản để xem toàn bộ khung tại thời điểm đó.
                  Chỉnh sửa chỉ thực hiện trên bản hiện hành.
                </p>
                <div className="cm-history">
                  {current.history.map((h, i) => (
                    <div key={h.id}>
                      <div>
                        <strong>
                          Phiên bản {h.version}
                          {i === 0 ? " · Hiện hành" : ""}
                        </strong>
                        <p>{h.note}</p>
                        <small>{date(h.createdAt)}</small>
                      </div>
                      <button
                        className="am-outline"
                        disabled={h.id === current.revisionId}
                        onClick={() => {
                          setVersion(i === 0 ? "" : h.id);
                          setTab("courses");
                          setNotice("");
                        }}
                      >
                        <Icon name="eye" /> Xem phiên bản
                      </button>
                    </div>
                  ))}
                </div>
                {current.events.length > 0 && (
                  <>
                    <h3>Lịch sử mở / khóa</h3>
                    {current.events.map((e, i) => (
                      <p key={i}>
                        {date(e.createdAt)} · {e.action}
                      </p>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
          {edit === "import" && (
            <ImportDialog
              current={current}
              onClose={() => setEdit(null)}
              onSaved={saved}
            />
          )}
          {edit === "metadata" && (
            <MetadataDialog
              current={current}
              onClose={() => setEdit(null)}
              onSaved={saved}
            />
          )}
          {edit === "status" && (
            <StatusDialog
              current={current}
              onClose={() => setEdit(null)}
              onSaved={saved}
            />
          )}
          {groupAction && (
            <GroupCoursePicker
              data={current.data}
              groupId={groupAction.id}
              mode={groupAction.mode}
              onClose={() => setGroupAction(null)}
              onPick={(c) => actOnCourse(c, groupAction.mode)}
            />
          )}
          {course && courseMode === "delete" && (
            <DeleteCourseDialog
              current={current}
              course={course}
              onClose={() => setCourse(null)}
              onSaved={saved}
            />
          )}
          {course && courseMode !== "delete" && (
            <CourseDialog
              mode={courseMode}
              onDelete={() => setCourseMode("delete")}
              current={current}
              course={course}
              canManage={!!mutable}
              onClose={() => setCourse(null)}
              onSaved={saved}
            />
          )}
        </>
      )}
    </section>
  );
}

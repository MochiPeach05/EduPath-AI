import { useEffect, useState } from "react";
import { Modal, Pagination, Status, useData } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import type {
  GraduationData,
  GraduationDetail,
  GraduationList,
  GraduationPreview,
} from "./graduation-types";
import "../curricula/curricula.css";
import "./graduation.css";
import { CheckedForm } from "../common/CheckedForm";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { importFileProblem } from "../common/import-file";
import { SourceDownloadLink } from "../common/source-download";
import { adminRequest } from "../common/admin-errors";
import { formatVnDateTime } from "../../shared/display-format";
const endpoint = "/api/admin/graduation";
/** The files POST /preview, /import and /:id/replace read (graduation/router.ts: .xls, .xlsx or .zip, at most 5 MB). */
const importTypes = [".xls", ".xlsx", ".zip"] as const;
const errors: Record<string, string> = {
  invalid_workbook:
    "Tệp không đúng biểu mẫu tiêu chuẩn xét tốt nghiệp. Chọn tệp Excel (.xls, .xlsx) hoặc ZIP chứa các biểu mẫu.",
  workbook_too_large:
    "Tệp vượt giới hạn: tối đa 5 MB, 30 tệp trong ZIP và 50 trang tính tiêu chuẩn.",
  invalid_graduation_metadata:
    "Biểu mẫu thiếu tên tiêu chuẩn, khối lớp hoặc ngành đào tạo.",
  invalid_graduation_columns:
    "Không tìm thấy các cột Mã MH, Tên môn học trong biểu mẫu.",
  invalid_graduation_row:
    "Có dòng môn học thiếu mã hoặc tên. Kiểm tra lại biểu mẫu.",
  invalid_numeric_value: "Có ô tín chỉ hoặc điểm trung bình không phải số.",
  course_without_group: "Có môn học chưa thuộc nhóm điều kiện.",
  no_courses: "Biểu mẫu chưa có môn học.",
  import_busy: "Đang xử lý một lượt import khác. Vui lòng thử lại.",
  import_timeout: "Đọc biểu mẫu quá thời gian cho phép.",
  standard_exists:
    "Tiêu chuẩn đã tồn tại. Mở chi tiết và dùng Cập nhật tiêu chuẩn từ Excel để tạo phiên bản mới.",
  duplicate_selection:
    "Các trang tính được chọn trùng mã tiêu chuẩn và khối lớp. Chỉ chọn một bản cho mỗi tiêu chuẩn.",
  standard_changed:
    "Tiêu chuẩn đã được cập nhật ở nơi khác. Đóng hộp thoại và tải lại trước khi lưu.",
  preview_required: "Tệp đã thay đổi. Vui lòng xem trước lại.",
  identity_mismatch:
    "Bản cập nhật phải có cùng mã tiêu chuẩn, khối lớp và khóa tuyển sinh.",
  invalid_graduation_input:
    "Thông tin chưa hợp lệ. Kiểm tra các ngưỡng, nhóm và môn học.",
  insufficient_role: "Bạn không có quyền thay đổi tiêu chuẩn.",
  authentication_required: "Phiên đăng nhập đã hết hạn.",
  invalid_filename: "Tên hoặc phần mở rộng tệp không hợp lệ.",
  not_found: "Không tìm thấy tiêu chuẩn.",
};
// A failure is worded by admin-errors.ts, with this page's texts first.
function request<T>(path: string, init?: RequestInit): Promise<T> {
  return adminRequest<T>(path, init, errors);
}
const fmt = (n: number | null) => (n === null ? "Chưa xác định" : String(n));
const thresholdFields = [
  ["minimumCredits", "Tín chỉ tích lũy tối thiểu"],
  ["mandatoryCredits", "Tín chỉ bắt buộc"],
  ["electiveCredits", "Tín chỉ nhóm tự chọn"],
  ["freeElectiveCredits", "Tín chỉ tự chọn tự do"],
  ["minimumGpa", "Điểm trung bình tích lũy tối thiểu"],
] as const;
// The columns the list sorts by (table-sort.tsx): Tiêu chuẩn by its name, Đang mở before Đã khóa.
const standardSort: Record<string, SortRule<GraduationList["items"][number]>> = {
  name: { value: (item) => item.name },
  cohort: { value: (item) => item.cohortCode },
  specialty: { value: (item) => item.specialty },
  minimumCredits: { value: (item) => item.minimumCredits, by: "number" },
  active: { value: (item) => item.isActive, order: [true, false] },
};
// The columns of a condition group that sort: Mã học phần by its own code, Môn điều kiện "Có" first.
const conditionSort: Record<string, SortRule<GraduationData["courses"][number]>> = {
  code: { value: (c) => c.code },
  name: { value: (c) => c.name },
  credits: { value: (c) => c.credits, by: "number" },
  conditionOnly: { value: (c) => c.conditionOnly, order: [true, false] },
};
export default function GraduationManagement({
  canManage,
}: {
  canManage: boolean;
}) {
  const [id, setId] = useState(() => window.location.hash.slice(1)),
    [revision, setRevision] = useState(0),
    [importing, setImporting] = useState(false);
  const { draft, setDraft, filters, page, setPage, reset } = useLiveFilters({
    q: "",
    cohort: "",
    active: "",
  });
  const { sort, sortHeader } = useTableSort(() => setPage(1));
  const setFilter = (key: keyof typeof draft, value: string) =>
    setDraft({ ...draft, [key]: value });
  const list = useData<GraduationList>(
    `${endpoint}?${new URLSearchParams(filters)}`,
    revision,
  );
  const catalogue = useData<GraduationList>(endpoint, revision);
  const cohorts = [...new Set((catalogue.data?.items ?? []).map((item) => item.cohortCode))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  useEffect(() => {
    const change = () => setId(window.location.hash.slice(1));
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const open = (value: string) => {
    window.location.hash = value;
    setId(value);
  };
  if (id)
    return (
      <Standard
        key={id}
        id={id}
        canManage={canManage}
        back={() => {
          open("");
          setRevision((n) => n + 1);
        }}
      />
    );
  return (
    <section className="cm-workspace grad-workspace">
      <div className="cm-toolbar">
        <div>
          <h2>Tiêu chuẩn xét tốt nghiệp</h2>
          <p>
            Quản lý ngưỡng tín chỉ, điểm trung bình và nhóm môn theo từng khóa,
            chuyên ngành.
          </p>
        </div>
        {canManage && (
          <button className="am-primary" onClick={() => setImporting(true)}>
            <Icon name="upload" /> Import tiêu chuẩn
          </button>
        )}
      </div>
      <section className="cm-panel">
        <div className="cm-filters">
          <label className="cm-search">
            Tìm tiêu chuẩn
            <input
              value={draft.q}
              onChange={(e) => setFilter("q", e.target.value)}
              placeholder="Tên, khóa hoặc chuyên ngành…"
            />
          </label>
          <label>
            Khóa học
            <select value={draft.cohort} onChange={(e) => setFilter("cohort", e.target.value)}>
              <option value="">Tất cả khóa</option>
              {cohorts.map((cohort) => <option key={cohort} value={cohort}>{cohort}</option>)}
            </select>
          </label>
          <label>
            Trạng thái
            <select
              value={draft.active}
              onChange={(e) => setFilter("active", e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="true">Đang mở</option>
              <option value="false">Đã khóa</option>
            </select>
          </label>
          <button className="am-outline" onClick={reset}>
            <Icon name="refresh" /> Xóa bộ lọc
          </button>
        </div>
        <Status {...list} />
        {list.data && (
          <>
            <div className="cm-table-scroll">
              <table className="cm-table">
                <thead>
                  <tr>
                    {sortHeader("STT", "stt", "cm-stt")}
                    {sortHeader("Tiêu chuẩn", "name")}
                    {sortHeader("Khóa", "cohort")}
                    {sortHeader("Chuyên ngành", "specialty")}
                    {sortHeader("TC tối thiểu", "minimumCredits")}
                    {sortHeader("Trạng thái", "active")}
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {sortRows(list.data.items, standardSort, sort)
                    .slice((page - 1) * 10, page * 10)
                    .map(({ row: item, stt }) => (
                      <tr key={item.id}>
                        <td className="cm-stt">{stt}</td>
                        <td>
                          <strong>{item.name}</strong>
                          <small>
                            {item.classBlock} · Phiên bản {item.version}
                          </small>
                        </td>
                        <td><span className="cm-cohort">{item.cohortCode}</span></td>
                        <td>{item.specialty || "Không phân chuyên ngành"}</td>
                        <td>{fmt(item.minimumCredits)}</td>
                        <td><span className={`cm-tag ${item.isActive ? "cm-open" : ""}`}>{item.isActive ? "Đang mở" : "Đã khóa"}</span></td>
                        <td>
                          <button
                            className="am-outline"
                            onClick={() => open(item.id)}
                          >
                            <Icon name="eye" />
                            Xem chi tiết
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!list.data.items.length && (
              <p className="am-empty">
                Chưa có tiêu chuẩn phù hợp. Import biểu mẫu để bắt đầu.
              </p>
            )}
            <Pagination
              total={list.data.items.length}
              page={page}
              setPage={setPage}
            />
          </>
        )}
      </section>
      {importing && (
        <ImportDialog
          close={() => setImporting(false)}
          saved={() => {
            setImporting(false);
            setRevision((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}
function ImportDialog({
  close,
  saved,
  current,
}: {
  close: () => void;
  saved: () => void;
  current?: GraduationDetail;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<GraduationPreview | null>(null),
    [selected, setSelected] = useState<number[]>([]),
    [inspect, setInspect] = useState<number | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const headers = () => ({
    "Content-Type": "application/octet-stream",
    "x-filename": encodeURIComponent(file!.name),
  });
  async function read() {
    if (!file) return;
    const problem = importFileProblem(file, importTypes);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      const p = await request<GraduationPreview>(`${endpoint}/preview`, {
        method: "POST",
        headers: headers(),
        body: file,
      });
      setPreview(p);
      setSelected([]);
      setInspect(p.items[0]?.index ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!file || !preview) return;
    setBusy(true);
    setError("");
    try {
      await request(
        current ? `${endpoint}/${current.id}/replace` : `${endpoint}/import`,
        {
          method: "POST",
          headers: {
            ...headers(),
            "x-preview": preview.fingerprint,
            ...(current
              ? { "x-version": current.token, "x-sheet": String(selected[0]) }
              : { "x-selection": JSON.stringify(selected) }),
          },
          body: file,
        },
      );
      saved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const chosen = preview?.items.find((p) => p.index === inspect);
  return (
    <Modal
      title={
        current
          ? "Cập nhật tiêu chuẩn từ Excel"
          : "Import tiêu chuẩn xét tốt nghiệp"
      }
      onClose={close}
      busy={busy}
    >
      <div className="cm-dialog-body cm-form">
        <p>1. Chọn tệp Excel → 2. Xem trước và rà soát → 3. Lưu vào hệ thống</p>
        <p>
          Chọn tệp Excel (.xls, .xlsx) hoặc ZIP, tối đa 5 MB.
        </p>
        <label className="cm-upload">
          Biểu mẫu
          <input
            type="file"
            accept=".xls,.xlsx,.zip"
            disabled={busy}
            onChange={(e) => {
              // A file the server would refuse (another type, empty, over 5 MB) is not kept, so nothing is sent.
              const picked = e.target.files?.[0] ?? null;
              const problem = picked ? importFileProblem(picked, importTypes) : "";
              if (problem) e.target.value = "";
              setFile(problem ? null : picked);
              setPreview(null);
              setSelected([]);
              setError(problem);
            }}
          />
        </label>
        {preview && (
          <>
            <p>
              Chọn{" "}
              {current
                ? "một trang tính có cùng mã tiêu chuẩn và khối lớp"
                : "các tiêu chuẩn cần lưu"}
              . Bản trùng mã/khối lớp cần chọn riêng hoặc cập nhật qua trang chi
              tiết.
            </p>
            <div className="grad-preview-list">
              {preview.items.map((item) => {
                const duplicate =
                  preview.items.filter((p) => p.key === item.key).length > 1;
                const allowed = current
                  ? item.data.standardCode === current.data.standardCode &&
                  item.data.classBlock === current.data.classBlock
                  : !item.existingId;
                return (
                  <div className="grad-preview-item" key={item.index}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(item.index)}
                        disabled={busy || !allowed}
                        onChange={(e) =>
                          setSelected(
                            current
                              ? e.target.checked
                                ? [item.index]
                                : []
                              : e.target.checked
                                ? [...selected, item.index]
                                : selected.filter((i) => i !== item.index),
                          )
                        }
                      />
                      <span>
                        <strong>{item.data.name}</strong>
                        <small>
                          {item.data.sourceWorkbook} · Trang tính{" "}
                          {item.data.sourceSheet}
                        </small>
                        {item.existingId && (
                          <small>Tiêu chuẩn đã tồn tại</small>
                        )}
                        {duplicate && (
                          <small>Có bản trùng mã/khối lớp trong tệp này</small>
                        )}
                      </span>
                    </label>
                    <button
                      className="am-outline"
                      disabled={busy}
                      onClick={() => setInspect(item.index)}
                    >
                      <Icon name="eye" /> Xem trước
                    </button>
                  </div>
                );
              })}
            </div>
            {chosen && (
              <div className="grad-preview-detail">
                <h3>{chosen.data.name}</h3>
                <DataSummary data={chosen.data} />
                <WarningList items={chosen.warnings} />
                <Conditions data={chosen.data} />
              </div>
            )}
          </>
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        {!preview && (
          <div className="cm-actions cm-dialog-actions">
            <button type="button" className="am-outline" disabled={busy} onClick={close}>
              <Icon name="close" /> Hủy
            </button>
            <button type="button" className="am-primary" disabled={!file || busy} onClick={() => void read()}>
              <Icon name="eye" /> {busy ? "Đang xử lý…" : "Đọc và xem trước"}
            </button>
          </div>
        )}
        {preview && (
          <div className="cm-actions cm-dialog-actions">
            <button className="am-outline" disabled={busy} onClick={close}>
              <Icon name="close" /> Hủy
            </button>
            <button
              className="am-primary"
              disabled={busy || !preview || !selected.length}
              onClick={() => void save()}
            >
              <Icon name="save" /> {busy ? "Đang lưu…" : `Lưu ${selected.length} tiêu chuẩn`}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
function DataSummary({ data }: { data: GraduationData }) {
  return (
    <>
      <div className="cm-stats grad-stats">
        {thresholdFields.map(([key, label]) => (
          <div key={key}>
            <small>{label}</small>
            <strong>{fmt(data[key])}{key === "minimumGpa" ? ` / ${data.gpaScale ?? 4}` : ""}</strong>
          </div>
        ))}
      </div>
      <p>
        {data.major}
        {data.specialty ? ` · ${data.specialty}` : ""} · {data.classBlock}
      </p>
      <p>
        {data.educationSystem} · {data.faculty}
      </p>
      {data.notes && <p className="cm-prewrap">{data.notes}</p>}
    </>
  );
}
function WarningList({ items }: { items: string[] }) {
  return items.length ? (
    <div className="cm-warning">
      <h3>Cần lưu ý</h3>
      <ul>
        {items.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  ) : null;
}
function Conditions({
  data,
  editGroup,
  editCourse,
}: {
  data: GraduationData;
  editGroup?: (id: string) => void;
  editCourse?: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  // One sort for every group: each group's rows are sorted inside its own table.
  const { sort, sortHeader } = useTableSort();
  const fold = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase();
  return (
    <>
      <label className="grad-search">
        Tìm học phần trong tiêu chuẩn
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Mã hoặc tên học phần…"
        />
      </label>
      {data.groups.map((group) => {
        const items = data.courses.filter(
          (c) =>
            c.groupId === group.id &&
            fold(`${c.code} ${c.name}`).includes(fold(q)),
        );
        if (q && !items.length) return null;
        return (
          <section key={group.id} className="grad-group">
            <div className="cm-toolbar">
              <div>
                <h3>{group.name}</h3>
                <p>
                  {group.kind === "mandatory"
                    ? "Nhóm bắt buộc"
                    : "Nhóm tự chọn"}{" "}
                  · Yêu cầu {fmt(group.minimumCredits)} tín chỉ
                </p>
              </div>
              {editGroup && (
                <button
                  className="am-outline"
                  onClick={() => editGroup(group.id)}
                >
                  <Icon name="edit" /> Chỉnh sửa nhóm điều kiện
                </button>
              )}
            </div>
            <div className="cm-table-scroll">
              <table className="cm-table">
                <thead>
                  <tr>
                    {sortHeader("STT", "stt", "cm-stt")}
                    {sortHeader("Mã học phần", "code")}
                    {sortHeader("Tên học phần", "name")}
                    {sortHeader("TC", "credits")}
                    {sortHeader("Môn điều kiện (*)", "conditionOnly")}
                    {editCourse && <th>Thao tác</th>}
                  </tr>
                </thead>
                <tbody>
                  {sortRows(items, conditionSort, sort).map(({ row: c, stt }) => (
                    <tr key={c.id}>
                      <td className="cm-stt">{stt}</td>
                      <td>{[c.code, ...(c.alternativeCodes ?? [])].join(" / ")}</td>
                      <td>{c.name}</td>
                      <td>{fmt(c.credits)}</td>
                      <td>
                        {c.conditionOnly ? "Có · không tính TC/GPA" : "Không"}
                      </td>
                      {editCourse && (
                        <td>
                          <button
                            className="am-outline"
                            onClick={() => editCourse(c.id)}
                          >
                            <Icon name="edit" /> Chỉnh sửa học phần
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
function Standard({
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
    [dialog, setDialog] = useState<"edit" | "import" | "status" | null>(null),
    [group, setGroup] = useState<string | undefined>(),
    [course, setCourse] = useState<string | undefined>(),
    [tab, setTab] = useState<"conditions" | "history">("conditions");
  const remote = useData<GraduationDetail>(
    `${endpoint}/${id}${version ? "?revision=" + version : ""}`,
    revision,
  );
  const data = remote.data;
  const saved = () => {
    setDialog(null);
    setVersion("");
    setRevision((n) => n + 1);
  };
  const editable = canManage && data?.revisionId === data?.history[0]?.id;
  return (
    <section className="cm-workspace grad-workspace">
      <div className="cm-toolbar">
        <button className="am-outline" onClick={back}>
          <Icon name="back" /> Trở về danh sách
        </button>
      </div>
      <Status {...remote} />
      {data && (
        <>
          <section className="cm-intro cm-panel">
            <div className="cm-toolbar">
              <div>
                <p className="cm-eyebrow">
                  {data.data.cohortCode}
                </p>
                <h2>{data.data.name}</h2>
                <p><span className={`cm-tag ${data.isActive ? "cm-open" : ""}`}>{data.isActive ? "Đang mở" : "Đã khóa"}</span>{" "}<span>Phiên bản {data.version}</span></p>
              </div>
            </div>
            {editable && (
              <button
                    className="am-icon-btn cm-metadata-edit" title="Chỉnh sửa thông tin tiêu chuẩn" aria-label="Chỉnh sửa thông tin tiêu chuẩn"
                    onClick={() => {
                      setGroup(undefined);
                      setCourse(undefined);
                      setDialog("edit");
                    }}
                  >
                    <Icon name="edit" />
              </button>
            )}
            <DataSummary data={data.data} />
            {/* The source workbook is the Quản trị viên's (no CVHT row in the function list, 2026-11-04). */}
            {canManage && (
              <div className="cm-actions">
                <SourceDownloadLink
                  href={`${endpoint}/${id}/source/${data.revisionId}`}
                  fallbackName="tieu-chuan-goc.xlsx"
                  label="Tải xuống Excel tiêu chuẩn"
                />
                {editable && (
                  <>
                    <button
                      className="am-outline"
                      onClick={() => setDialog("import")}
                    >
                      <Icon name="upload" /> Cập nhật tiêu chuẩn từ Excel
                    </button>
                    <button
                      className="am-outline"
                      onClick={() => setDialog("status")}
                    >
                      <Icon name={data.isActive ? "lock" : "unlock"} />
                      {data.isActive ? "Khóa tiêu chuẩn" : "Mở khóa tiêu chuẩn"}
                    </button>
                  </>
                )}
              </div>
            )}
            <p className="cm-help">
              Nguồn: {data.data.sourceWorkbook} · Trang tính {data.data.sourceSheet}.
              {canManage && " Tệp tải xuống là tệp gốc, chưa bao gồm chỉnh sửa trực tiếp."}
            </p>
          </section>
          <section className="cm-panel">
            <div className="cm-tabs">
              <button
                aria-pressed={tab === "conditions"}
                onClick={() => setTab("conditions")}
              >
                <Icon name="shield" /> Điều kiện xét tốt nghiệp
              </button>
              <button
                aria-pressed={tab === "history"}
                onClick={() => setTab("history")}
              >
                <Icon name="clock" /> Lịch sử phiên bản
              </button>
            </div>
            <div className="cm-dialog-body">
              {tab === "conditions" ? (
                <>
                  <WarningList items={data.warnings} />
                  <Conditions
                    data={data.data}
                    editGroup={
                      editable
                        ? (g) => {
                          setGroup(g);
                          setCourse(undefined);
                          setDialog("edit");
                        }
                        : undefined
                    }
                    editCourse={
                      editable
                        ? (c) => {
                          setCourse(c);
                          setGroup(undefined);
                          setDialog("edit");
                        }
                        : undefined
                    }
                  />
                </>
              ) : (
                <>
                  <p>Chọn phiên bản để tra cứu. Bản lịch sử chỉ xem.</p>
                  {data.history.map((h) => (
                    <div className="cm-toolbar grad-history" key={h.id}>
                      <div>
                        <strong>Phiên bản {h.version}</strong>
                        <p>
                          {h.note} ·{" "}
                          {formatVnDateTime(h.createdAt)}
                        </p>
                      </div>
                      <button
                        className="am-outline"
                        onClick={() =>
                          setVersion(h.id === data.history[0]?.id ? "" : h.id)
                        }
                      >
                        <Icon name="eye" /> Xem phiên bản
                      </button>
                    </div>
                  ))}
                  <h3>Hoạt động</h3>
                  {data.events.map((e, i) => (
                    <p key={i}>
                      {e.action} ·{" "}
                      {formatVnDateTime(e.createdAt)}
                    </p>
                  ))}
                </>
              )}
            </div>
          </section>
          {dialog === "import" && (
            <ImportDialog
              current={data}
              close={() => setDialog(null)}
              saved={saved}
            />
          )}
          {dialog === "edit" && (
            <EditDialog
              current={data}
              groupId={group}
              courseId={course}
              close={() => setDialog(null)}
              saved={saved}
            />
          )}
          {dialog === "status" && (
            <StatusDialog
              current={data}
              close={() => setDialog(null)}
              saved={saved}
            />
          )}
        </>
      )}
    </section>
  );
}
function EditDialog({
  current,
  groupId,
  courseId,
  close,
  saved,
}: {
  current: GraduationDetail;
  groupId?: string;
  courseId?: string;
  close: () => void;
  saved: () => void;
}) {
  const [form, setForm] = useState(() => ({ ...structuredClone(current.data), gpaScale: current.data.gpaScale ?? 4 })),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const group = form.groups.find((g) => g.id === groupId),
    course = form.courses.find((c) => c.id === courseId);
  const setGroup = (patch: Partial<GraduationData["groups"][number]>) =>
    setForm({
      ...form,
      groups: form.groups.map((g) =>
        g.id === groupId ? { ...g, ...patch } : g,
      ),
    });
  const setCourse = (patch: Partial<GraduationData["courses"][number]>) =>
    setForm({
      ...form,
      courses: form.courses.map((c) =>
        c.id === courseId ? { ...c, ...patch } : c,
      ),
    });
  return (
    <Modal
      title={
        group
          ? "Chỉnh sửa nhóm điều kiện"
          : course
            ? "Chỉnh sửa học phần"
            : "Chỉnh sửa thông tin tiêu chuẩn"
      }
      onClose={close}
      busy={busy}
    >
      <CheckedForm
        className="cm-dialog-body cm-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await request(`${endpoint}/${current.id}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-version": current.token,
              },
              body: JSON.stringify(form),
            });
            saved();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {group ? (
          <>
            <label>
              <RequiredLabel>Tên nhóm</RequiredLabel>
              <input
                required
                maxLength={500}
                value={group.name}
                onChange={(e) => setGroup({ name: e.target.value })}
              />
            </label>
            <label>
              Loại nhóm
              <select
                value={group.kind}
                onChange={(e) =>
                  setGroup({ kind: e.target.value as typeof group.kind })
                }
              >
                <option value="mandatory">Bắt buộc</option>
                <option value="elective">Tự chọn</option>
              </select>
            </label>
            <NumberField
              label="Tín chỉ yêu cầu"
              value={group.minimumCredits}
              change={(n) => setGroup({ minimumCredits: n })}
            />
          </>
        ) : course ? (
          <>
            <label>
              <RequiredLabel>Mã học phần</RequiredLabel>
              <input
                required
                maxLength={500}
                value={course.code}
                onChange={(e) => setCourse({ code: e.target.value })}
              />
            </label>
            <label>
              <RequiredLabel>Tên học phần</RequiredLabel>
              <input
                required
                maxLength={500}
                value={course.name}
                onChange={(e) => setCourse({ name: e.target.value })}
              />
            </label>
            <label>
              Nhóm điều kiện
              <select
                value={course.groupId}
                onChange={(e) => setCourse({ groupId: e.target.value })}
              >
                {form.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <NumberField
              label="Tín chỉ"
              value={course.credits}
              max={50}
              change={(n) => setCourse({ credits: n })}
            />
            <label className="grad-check">
              <input
                type="checkbox"
                checked={course.conditionOnly}
                onChange={(e) => setCourse({ conditionOnly: e.target.checked })}
              />
              Môn điều kiện, không tính vào tín chỉ tích lũy và GPA
            </label>
          </>
        ) : (
          <>
            <label>
              <RequiredLabel>Tên tiêu chuẩn</RequiredLabel>
              <input
                required
                maxLength={500}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <p>
              Mã: {form.standardCode} · Khối lớp: {form.classBlock} ·{" "}
              {form.cohortCode}
            </p>
            <div className="cm-form-grid">
              {thresholdFields.map(([key, label]) => (
                <NumberField
                  key={key}
                  label={label}
                  value={form[key]}
                  max={key === "minimumGpa" ? form.gpaScale : 500}
                  change={(n) => setForm({ ...form, [key]: n })}
                />
              ))}
              <label>
                Thang điểm trung bình
                <select
                  value={form.gpaScale}
                  onChange={(e) => setForm({ ...form, gpaScale: Number(e.target.value) as 4 | 10 })}
                >
                  <option value="4">Hệ 4 (mặc định)</option>
                  <option value="10">Hệ 10</option>
                </select>
              </label>
            </div>
            <label>
              Ghi chú điều kiện
              <textarea
                maxLength={12000}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </label>
          </>
        )}
        <p className="cm-help">
          Lưu sẽ tạo phiên bản mới; bản hiện tại vẫn được giữ trong lịch sử.
        </p>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button
            type="button"
            className="am-outline"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" /> Hủy
          </button>
          <button type="submit" className="am-primary" disabled={busy}>
            <Icon name="save" /> {busy ? "Đang lưu…" : group ? "Lưu nhóm điều kiện" : course ? "Lưu học phần" : "Lưu thông tin tiêu chuẩn"}
          </button>
        </div>
      </CheckedForm>
    </Modal>
  );
}
function NumberField({
  label,
  value,
  change,
  max = 500,
}: {
  label: string;
  value: number | null;
  change: (n: number | null) => void;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={max}
        step="0.01"
        value={value ?? ""}
        onChange={(e) =>
          change(e.target.value === "" ? null : Number(e.target.value))
        }
      />
    </label>
  );
}
function StatusDialog({
  current,
  close,
  saved,
}: {
  current: GraduationDetail;
  close: () => void;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title={current.isActive ? "Khóa tiêu chuẩn" : "Mở khóa tiêu chuẩn"}
      onClose={close}
      busy={busy}
      size="sm"
    >
      <div className="cm-dialog-body cm-form">
        <p>
          {current.isActive
            ? "Tiêu chuẩn sẽ được đánh dấu ngừng áp dụng. Lịch sử và dữ liệu vẫn được giữ để tra cứu."
            : "Cho phép áp dụng lại tiêu chuẩn này."}
        </p>
        <strong>{current.data.name}</strong>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button className="am-outline" disabled={busy} onClick={close}>
            <Icon name="close" /> Hủy
          </button>
          <button
            className="am-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await request(`${endpoint}/${current.id}/status`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    "x-version": current.token,
                  },
                  body: JSON.stringify({ isActive: !current.isActive }),
                });
                saved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name={current.isActive ? "lock" : "unlock"} /> {busy ? "Đang lưu…" : current.isActive ? "Xác nhận khóa" : "Xác nhận mở khóa"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

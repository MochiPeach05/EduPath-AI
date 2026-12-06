import { Fragment, useEffect, useRef, useState } from "react";
import { Modal, Pagination, Status, useData } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import type { PlanData, PlanDetail, PlanItem, PlanList } from "../../shared/plan-types";
import "../curricula/curricula.css";
import "./plans.css";
import { CheckedForm } from "../common/CheckedForm";
import { sortParams, sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { SourceDownloadLink } from "../common/source-download";
import { adminRequest } from "../common/admin-errors";
import { formatVnDateTime } from "../../shared/display-format";

const endpoint = "/api/admin/plans";
const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
const date = (s: string) => formatVnDateTime(s);
// The columns the plan table sorts by (table-sort.tsx); Tiên quyết / Học trước by its two texts in that order; a row by
// the code it shows (the real code when the API sends one, plan-types.ts realCode).
const itemSort: Record<string, SortRule<PlanItem>> = {
  code: { value: (i) => i.realCode ?? i.code },
  name: { value: (i) => i.name },
  credits: { value: (i) => i.credits, by: "number" },
  type: { value: (i) => i.type },
  relations: { value: (i) => [i.prerequisite, i.prior].join(" ") },
};
const messages: Record<string, string> = {
  invalid_workbook:
    "Không đọc được Excel. Hãy dùng tệp .xlsx theo mẫu kế hoạch của Khoa.",
  unsupported_plan_template:
    "Không đúng mẫu kế hoạch đào tạo. Cần các cột Phân bổ học kỳ, Năm thứ, Mã học phần và Tên học phần.",
  missing_plan_metadata: "Thiếu ngành hoặc khóa trong tiêu đề kế hoạch.",
  invalid_plan_row:
    "Dòng môn học thiếu dữ liệu hoặc có năm/học kỳ mâu thuẫn. Hãy kiểm tra Excel.",
  invalid_plan_input:
    "Thông tin chưa hợp lệ. Kiểm tra tín chỉ, năm, học kỳ và nhóm môn.",
  plan_exists:
    "Kế hoạch của ngành và khóa này đã tồn tại. Hãy mở kế hoạch đó và chọn Cập nhật KHĐT từ Excel.",
  plan_changed:
    "Kế hoạch đã thay đổi. Đóng hộp thoại và tải lại trước khi sửa tiếp.",
  preview_changed:
    "Dữ liệu liên kết đã thay đổi. Hãy xem trước lại rồi xác nhận lưu.",
  plan_identity_mismatch:
    "Tệp thay thế phải cùng ngành và khóa với kế hoạch đang mở.",
  review_warnings: "Hãy đọc và xác nhận các cảnh báo trước khi lưu.",
  workbook_too_large: "Tệp vượt giới hạn 5 MB hoặc có quá nhiều dữ liệu.",
  no_courses: "Không tìm thấy môn học trong kế hoạch.",
  import_busy: "Hệ thống đang đọc một tệp khác. Vui lòng thử lại sau.",
  import_timeout: "Đọc Excel quá lâu. Hãy thử lại với tệp theo mẫu.",
  insufficient_role: "Chỉ quản trị viên được chỉnh sửa kế hoạch.",
  authentication_required: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
  invalid_origin: "Không xác nhận được yêu cầu. Hãy tải lại trang.",
  invalid_filename: "Tên tệp không hợp lệ.",
  not_found: "Không tìm thấy kế hoạch hoặc dòng môn học.",
};
// A failure is worded by admin-errors.ts: this page's texts first, the server's detail lines under them.
function request<T>(url: string, init: RequestInit): Promise<T> {
  return adminRequest<T>(url, init, messages, { details: true });
}
/**
 * The body of Lưu phân bổ: the row's editable fields. realCode is the API's reading of the graduation standard (never saved;
 * the API's item schema is strict): the row is edited by its file code.
 */
export function planItemChange(form: PlanItem) {
  const { id, position, sourceRow, sourceSheet, sourceCells, realCode, ...change } = form;
  void id;
  void position;
  void sourceRow;
  void sourceSheet;
  void sourceCells;
  void realCode;
  return change;
}
function Warnings({ data }: { data: PlanData }) {
  return data.warnings.length ? (
    <div className="cm-warning">
      <strong>{data.warnings.length} cảnh báo cần rà soát</strong>
      <p>
        Dữ liệu được đối chiếu với CTĐT cùng ngành và khóa khi có khung tương ứng.
        Các cảnh báo không chặn import: bạn vẫn có thể xác nhận và lưu nguyên dữ
        liệu sau khi rà soát.
      </p>
      <ul>
        {data.warnings.map((w, i) => (
          <li key={i}>
            {w.row !== null && <span>Dòng {w.row} · </span>}
            {w.message}
          </li>
        ))}
      </ul>
    </div>
  ) : (
    <p className="cm-success">
      Không phát hiện vấn đề theo các quy tắc kiểm tra hiện tại.
    </p>
  );
}
function Summary({ data }: { data: PlanData }) {
  return (
    <>
      <div className="cm-stats">
        <div>
          <span>Khóa tuyển sinh</span>
          <strong>{data.cohortCode}</strong>
          <small>Nhập học {data.admissionYear}</small>
        </div>
        <div>
          <span>Tổng tín chỉ kế hoạch</span>
          <strong>{data.totalCredits ?? "—"}</strong>
          <small>Không cộng mọi phương án tự chọn</small>
        </div>
        <div>
          <span>Lượt phân bổ môn</span>
          <strong>{data.items.length}</strong>
          <small>Giữ các lần xuất hiện khác kỳ</small>
        </div>
        <div>
          <span>Học kỳ được phân bổ</span>
          <strong>{data.terms.length}</strong>
          <small>Năm học và học kỳ 1–3 tách riêng</small>
        </div>
      </div>
      <p className="pm-link-note">
        {data.curriculum ? (
          <>
            Liên kết CTĐT:{" "}
            <a href={`/quantri/chuong-trinh#${data.curriculum.id}`}>
              {data.curriculum.name}
            </a>{" "}
            · Phiên bản {data.curriculum.version}
          </>
        ) : (
          "Chưa liên kết CTĐT cùng ngành và khóa."
        )}
      </p>
    </>
  );
}
export default function PlansManagement({ canManage }: { canManage: boolean }) {
  const [id, setId] = useState(window.location.hash.slice(1));
  const [revision, setRevision] = useState(0),
    [importOpen, setImportOpen] = useState(false),
    [notice, setNotice] = useState("");
  const { draft, setDraft, filters, page, setPage, reset, flush } =
    useLiveFilters({ q: "", cohort: "", active: "" });
  // The server sorts the whole list (plans/repository.ts); STT stays the row's number in its own order.
  const { sort, sortHeader } = useTableSort(() => setPage(1));
  const remote = useData<PlanList>(
    `${endpoint}?${sortParams(sort, new URLSearchParams({ ...filters, page: String(page) }))}`,
    revision,
  );
  useEffect(() => {
    const onHash = () => setId(window.location.hash.slice(1));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  function open(next: string) {
    window.location.hash = next;
    setId(next);
    setNotice("");
  }
  const refresh = () => setRevision((n) => n + 1);
  if (id)
    return (
      <PlanView
        key={id}
        id={id}
        canManage={canManage}
        initialNotice={notice}
        onBack={() => {
          open("");
          refresh();
        }}
        onChanged={refresh}
      />
    );
  return (
    <section className="cm-workspace">
      <div className="cm-toolbar">
        <div>
          <h2>Kế hoạch đào tạo</h2>
          <p>Quản lý phân bổ học phần theo khóa, năm học và học kỳ.</p>
        </div>
        {canManage ? (
          <button className="am-primary" onClick={() => setImportOpen(true)}>
            <Icon name="upload" /> Import kế hoạch
          </button>
        ) : (
          <span className="cm-tag">Chỉ xem</span>
        )}
      </div>
      {notice && (
        <p role="status" className="cm-success">
          {notice}
        </p>
      )}
      <div className="cm-panel">
        <CheckedForm
          className="cm-filters"
          onSubmit={(e) => {
            e.preventDefault();
            flush();
          }}
        >
          <label className="cm-search">
            Tìm kế hoạch
            <input
              type="search"
              placeholder="Tên, ngành, chuyên ngành hoặc khóa…"
              value={draft.q}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            />
          </label>
          <label>
            Khóa học
            <select
              value={draft.cohort}
              onChange={(e) => setDraft({ ...draft, cohort: e.target.value })}
            >
              <option value="">Tất cả khóa</option>
              {remote.data?.cohorts.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Trạng thái
            <select
              value={draft.active}
              onChange={(e) => setDraft({ ...draft, active: e.target.value })}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="true">Đang mở</option>
              <option value="false">Đã khóa</option>
            </select>
          </label>
          <button type="button" className="am-outline" onClick={reset}>
            <Icon name="refresh" /> Xóa bộ lọc
          </button>
        </CheckedForm>
        <Status {...remote} />
        {remote.data && (
          <>
            <div className="cm-table-scroll">
              <table className="cm-table">
                <thead>
                  <tr>
                    {sortHeader("STT", "stt", "cm-stt")}
                    {sortHeader("Kế hoạch đào tạo", "name")}
                    {sortHeader("Khóa", "cohortCode")}
                    {sortHeader("Lượt môn", "itemCount")}
                    {sortHeader("Phiên bản", "version")}
                    {sortHeader("Trạng thái", "isActive")}
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {remote.data.items.map((p, index) => (
                    <tr key={p.id}>
                      <td className="cm-stt">{p.stt ?? (page - 1) * 10 + index + 1}</td>
                      <td>
                        <strong>{p.name}</strong>
                        <small>
                          {p.major} · {p.totalCredits ?? "—"} tín chỉ
                        </small>
                        {p.warningCount > 0 && (
                          <small className="cm-warning-text">
                            {p.warningCount} cảnh báo cần rà soát
                          </small>
                        )}
                      </td>
                      <td>
                        <span className="cm-cohort">{p.cohortCode}</span>
                      </td>
                      <td>{p.itemCount}</td>
                      <td>v{p.version}</td>
                      <td>
                        <span
                          className={`cm-tag ${p.isActive ? "cm-open" : ""}`}
                        >
                          {p.isActive ? "Đang mở" : "Đã khóa"}
                        </span>
                      </td>
                      <td>
                        <button
                          className="am-outline"
                          onClick={() => open(p.id)}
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
            {!remote.data.total && (
              <p className="am-empty">
                Chưa có kế hoạch phù hợp. Thử đổi bộ lọc
                {canManage ? " hoặc import tệp Excel mới." : "."}
              </p>
            )}
            <Pagination
              total={remote.data.total}
              page={page}
              setPage={setPage}
            />
          </>
        )}
      </div>
      <p className="cm-help">
        Mỗi kế hoạch gắn với một ngành và khóa. Kế hoạch đã khóa vẫn giữ lịch sử
        để tra cứu; các phiên bản cũ không bị xóa khi cập nhật.
      </p>
      {importOpen && (
        <ImportPlan
          onClose={() => setImportOpen(false)}
          onSaved={(p) => {
            setImportOpen(false);
            refresh();
            open(p.id);
            setNotice("Đã nhập kế hoạch đào tạo.");
          }}
        />
      )}
    </section>
  );
}
function PlanView({
  id,
  canManage,
  initialNotice,
  onBack,
  onChanged,
}: {
  id: string;
  canManage: boolean;
  initialNotice: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [revision, setRevision] = useState(""),
    [reload, setReload] = useState(0),
    [tab, setTab] = useState("items");
  const remote = useData<PlanDetail>(
    `${endpoint}/${id}${revision ? `?revision=${revision}` : ""}`,
    reload,
  );
  const [modal, setModal] = useState<"metadata" | "import" | "status" | null>(
    null,
  ),
    [item, setItem] = useState<PlanItem | null>(null),
    [notice, setNotice] = useState(initialNotice);
  const heading = useRef<HTMLHeadingElement>(null);
  // Only after a load the person waited for; background refreshes must not move focus.
  useEffect(() => { if (!remote.loading) heading.current?.focus(); }, [remote.loading]);
  const p = remote.data,
    historical = !!p && p.revisionId !== p.history[0]?.id,
    editable = !!p && canManage && !historical;
  const saved = () => {
    setModal(null);
    setItem(null);
    setRevision("");
    setReload((n) => n + 1);
    onChanged();
    setNotice("Đã lưu thay đổi. Dữ liệu và phiên bản trước được giữ nguyên.");
  };
  return (
    <section className="cm-workspace">
      <div className="cm-toolbar">
        <button className="am-outline" onClick={onBack}>
          <Icon name="back" /> Trở về danh sách
        </button>
      </div>
      <Status {...remote} />
      {p && (
        <>
          <div className="cm-panel cm-intro">
            <div className="cm-toolbar">
              <div>
                <p className="cm-eyebrow">
                  {p.data.major} · {p.data.cohortCode}
                </p>
                <h2 ref={heading} tabIndex={-1}>
                  {p.data.name}
                </h2>
                <p>
                  <span className={`cm-tag ${p.isActive ? "cm-open" : ""}`}>
                    {p.isActive ? "Đang mở" : "Đã khóa"}
                  </span>{" "}
                  <span>
                    Phiên bản {p.version} {historical ? "· Bản lưu lịch sử" : ""}
                  </span>
                </p>
              </div>
            </div>
            {editable && (
              <button
                    className="am-icon-btn cm-metadata-edit" title="Chỉnh sửa thông tin kế hoạch" aria-label="Chỉnh sửa thông tin kế hoạch"
                    onClick={() => setModal("metadata")}
                  >
                    <Icon name="edit" />
              </button>
            )}
            <Summary data={p.data} />
            {p.data.notes && <p className="cm-prewrap">{p.data.notes}</p>}
            {/* AD-PLAN-14, Tải xuống Excel KHĐT, is the Quản trị viên's alone (function list, 2026-11-04). */}
            {canManage && (
              <div className="cm-actions">
                <SourceDownloadLink
                  href={`${endpoint}/${id}/source/${p.revisionId}`}
                  fallbackName="ke-hoach-goc.xlsx"
                  label="Tải xuống Excel KHĐT"
                />
                {editable && (
                  <>
                    <button
                      className="am-outline"
                      onClick={() => setModal("import")}
                    >
                      <Icon name="upload" /> Cập nhật KHĐT từ Excel
                    </button>
                    <button
                      className="am-outline"
                      onClick={() => setModal("status")}
                    >
                      <Icon name={p.isActive ? "lock" : "unlock"} />{" "}
                      {p.isActive ? "Khóa kế hoạch" : "Mở khóa kế hoạch"}
                    </button>
                  </>
                )}
              </div>
            )}
            <p className="cm-help">
              Tệp nguồn: {p.sourceFilename}. Tín chỉ từng kỳ giữ theo tệp
              nguồn, không cộng mọi môn tự chọn hoặc chuyên ngành.
            </p>
          </div>
          {notice && (
            <p className="cm-success" role="status">
              {notice}
            </p>
          )}
          <div className="cm-panel">
            <div className="cm-tabs" aria-label="Nội dung kế hoạch đào tạo">
              {[
                ["items", "Phân bổ học phần"],
                ["warnings", `Cảnh báo (${p.data.warnings.length})`],
                ["history", "Lịch sử phiên bản"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={tab === value}
                  onClick={() => setTab(value!)}
                >
                  <Icon name={value === "history" ? "clock" : value === "warnings" ? "info" : "book"} /> {label}
                </button>
              ))}
            </div>
            {tab === "items" && (
              <PlanStructure data={p.data} onItem={setItem} />
            )}
            {tab === "warnings" && (
              <div className="cm-dialog-body">
                <Warnings data={p.data} />
              </div>
            )}
            {tab === "history" && (
              <div className="cm-dialog-body">
                <h3>Lịch sử cập nhật</h3>
                <p>
                  Chọn một phiên bản để xem toàn bộ kế hoạch tại thời điểm đó.
                  Chỉnh sửa chỉ thực hiện trên bản hiện hành.
                </p>
                <div className="cm-history">
                  {p.history.map((h, i) => (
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
                        disabled={h.id === p.revisionId}
                        onClick={() => {
                          setRevision(i === 0 ? "" : h.id);
                          setTab("items");
                          setNotice("");
                        }}
                      >
                        <Icon name="eye" /> Xem phiên bản
                      </button>
                    </div>
                  ))}
                </div>
                {p.events.length > 0 && (
                  <>
                    <h3>Lịch sử mở / khóa</h3>
                    {p.events.map((e, i) => (
                      <p key={i}>
                        {date(e.createdAt)} · {e.action}
                      </p>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
          {modal === "import" && (
            <ImportPlan
              target={p}
              onClose={() => setModal(null)}
              onSaved={saved}
            />
          )}
          {modal === "metadata" && (
            <MetadataEditor
              plan={p}
              onClose={() => setModal(null)}
              onSaved={saved}
            />
          )}
          {modal === "status" && (
            <StatusEditor
              plan={p}
              onClose={() => setModal(null)}
              onSaved={saved}
            />
          )}
          {item && (
            <ItemEditor
              key={item.id}
              item={item}
              plan={p}
              canManage={editable}
              onClose={() => setItem(null)}
              onSaved={saved}
            />
          )}
        </>
      )}
    </section>
  );
}
function PlanStructure({
  data,
  onItem,
}: {
  data: PlanData;
  onItem?: (i: PlanItem) => void;
}) {
  const { draft, setDraft, filters, reset } = useLiveFilters({
    q: "",
    term: "",
    group: "",
  });
  const labels = new Map(data.sections.map((s) => [s.id, s.label]));
  // Tìm học phần finds a row by the code it shows or by the file's code (a row with realCode has both).
  const items = data.items.filter(
    (i) =>
      (!filters.q || fold([i.code, i.realCode, i.name].filter(Boolean).join(" ")).includes(fold(filters.q))) &&
      (!filters.term || i.termCode === filters.term) &&
      (!filters.group || labels.get(i.sectionId) === filters.group),
  );
  // STT runs through the whole table in display order, across the terms.
  const stt = new Map(
    data.terms
      .flatMap((t) => items.filter((i) => i.termCode === t.code))
      .map((i, index) => [i.id, index + 1]),
  );
  // A sort moves rows only inside each run of one section in a term, so the term and section headings stay in
  // place; each row keeps its STT.
  const { sort, sortHeader } = useTableSort();
  const termItems = (code: string) =>
    items
      .filter((i) => i.termCode === code)
      .reduce<PlanItem[][]>((runs, i) => {
        const run = runs.at(-1);
        if (run?.[0].sectionId === i.sectionId) run.push(i);
        else runs.push([i]);
        return runs;
      }, [])
      .flatMap((run) => sortRows(run, itemSort, sort).map(({ row }) => row));
  return (
    <>
      <div className="cm-filters">
        <label className="cm-search">
          Tìm học phần
          <input
            type="search"
            value={draft.q}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            placeholder="Mã hoặc tên học phần…"
          />
        </label>
        <label>
          Năm / Học kỳ
          <select
            value={draft.term}
            onChange={(e) => setDraft({ ...draft, term: e.target.value })}
          >
            <option value="">Tất cả học kỳ</option>
            {data.terms.map((t) => (
              <option key={t.code} value={t.code}>
                Năm {t.studyYear} · HK {t.semester} · {t.code}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nhóm / Chuyên ngành
          <select
            value={draft.group}
            onChange={(e) => setDraft({ ...draft, group: e.target.value })}
          >
            <option value="">Tất cả nhóm</option>
            {[...new Set(data.sections.map((s) => s.label))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button type="button" className="am-outline" onClick={reset}>
          <Icon name="refresh" /> Xóa bộ lọc
        </button>
      </div>
      <p className="cm-result" role="status">
        {items.length} / {data.items.length} lượt môn
      </p>
      <div className="cm-table-scroll">
        <table className="cm-table cm-courses">
          <thead>
            <tr>
              {sortHeader("STT", "stt", "cm-stt")}
              {sortHeader("Mã học phần", "code")}
              {sortHeader("Tên học phần", "name")}
              {sortHeader("TC", "credits")}
              {sortHeader("Loại môn", "type")}
              {sortHeader("Tiên quyết / Học trước", "relations")}
              <th>Thao tác</th>
            </tr>
          </thead>
          {data.terms
            .filter((t) => items.some((i) => i.termCode === t.code))
            .map((t) => (
              <tbody key={t.code}>
                <tr className="pm-term-row">
                  <th colSpan={7}>
                    Năm {t.studyYear} · Học kỳ {t.semester}
                    <span>
                      {t.code} · {t.sourceCredits ?? "—"} tín chỉ
                    </span>
                  </th>
                </tr>
                {termItems(t.code)
                  .map((i, index, all) => (
                    <Fragment key={i.id}>
                      {i.sectionId !== all[index - 1]?.sectionId && (
                        <tr className="cm-group-row">
                          <th colSpan={7}>
                            {labels.get(i.sectionId) ?? "Các học phần trong kỳ"}
                          </th>
                        </tr>
                      )}
                      <tr>
                        <td className="cm-stt">{stt.get(i.id)}</td>
                        <td>{i.realCode ?? (i.code || "Chưa có mã")}{i.realCode && <small className="cm-file-code">Mã trong tệp KHĐT: {i.code}</small>}</td>
                        <td>
                          <strong>{i.name}</strong>
                        </td>
                        <td>{i.credits ?? "—"}</td>
                        <td>{i.type || "—"}</td>
                        <td className="pm-relations">
                          <small>
                            Tiên quyết: {i.prerequisite || "Chưa ghi"}
                          </small>
                          <small>Học trước: {i.prior || "Chưa ghi"}</small>
                        </td>
                        <td>
                          {onItem ? (
                            <button
                              className="am-outline"
                              onClick={() => onItem(i)}
                            >
                              <Icon name="eye" /> Xem chi tiết
                            </button>
                          ) : (
                            <small>Dòng {i.sourceRow}</small>
                          )}
                        </td>
                      </tr>
                    </Fragment>
                  ))}
              </tbody>
            ))}
        </table>
      </div>
      {!items.length && (
        <p className="am-empty">Không có môn phù hợp với bộ lọc.</p>
      )}
    </>
  );
}
function ImportPlan({
  target,
  onClose,
  onSaved,
}: {
  target?: PlanDetail;
  onClose: () => void;
  onSaved: (p: PlanDetail) => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<{
      data: PlanData;
      previewHash: string;
    } | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  async function act(save: boolean) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 5 * 1024 * 1024 || !/\.xlsx$/i.test(file.name))
        throw new Error("Chọn tệp .xlsx tối đa 5 MB.");
      const result = await request<
        PlanDetail & { data: PlanData; previewHash: string }
      >(
        save
          ? target
            ? `${endpoint}/${target.id}/import`
            : endpoint
          : `${endpoint}/preview`,
        {
          method: save && target ? "PUT" : "POST",
          headers: {
            "Content-Type": mime,
            "x-filename": encodeURIComponent(file.name),
            "x-confirm-warnings": String(confirmed),
            "x-preview-hash": preview?.previewHash ?? "",
            ...(target ? { "x-version": target.token } : {}),
          },
          body: file,
        },
      );
      if (save) onSaved(result);
      else {
        setPreview(result);
        setConfirmed(false);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={target ? "Cập nhật KHĐT từ Excel" : "Import kế hoạch đào tạo"}
      busy={busy}
      onClose={onClose}
    >
      <div className="cm-dialog-body pm-import">
        <p>1. Chọn tệp Excel → 2. Xem trước và rà soát → 3. Lưu vào hệ thống</p>
        <p>
          Chọn kế hoạch hoàn chỉnh theo mẫu Khoa. Tên tệp bất kỳ; ngành và khóa
          được đọc từ nội dung.
        </p>
        {target && (
          <p>
            Thay toàn bộ phân bổ của {target.data.cohortCode}; bản hiện tại vẫn
            được giữ trong lịch sử.
          </p>
        )}
        <label className="cm-upload">
          Tệp kế hoạch (.xlsx, tối đa 5 MB)
          <input
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
              setConfirmed(false);
              setError("");
            }}
          />
        </label>
        {error && (
          <p
            className="admin-error pm-prewrap"
            role="alert"
            tabIndex={-1}
            ref={errorRef}
          >
            {error}
          </p>
        )}
        {!preview && (
          <div className="cm-actions cm-dialog-actions">
            <button type="button" className="am-outline" disabled={busy} onClick={onClose}>
              <Icon name="close" /> Hủy
            </button>
            <button type="button" className="am-primary" disabled={!file || busy} onClick={() => void act(false)}>
              <Icon name="eye" /> {busy ? "Đang xử lý…" : "Xem trước"}
            </button>
          </div>
        )}
        {preview && (
          <>
            <h3>{preview.data.name}</h3>
            <Summary data={preview.data} />
            <Warnings data={preview.data} />
            <PlanStructure data={preview.data} />
            <label className="cm-check">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                Tôi đã rà soát dữ liệu và các cảnh báo, đồng ý lưu kế hoạch này.
              </span>
            </label>
            <div className="cm-actions cm-dialog-actions">
              <button className="am-outline" disabled={busy} onClick={onClose}>
                <Icon name="close" /> Hủy
              </button>
              <button
                className="am-primary"
                disabled={!confirmed || busy}
                onClick={() => void act(true)}
              >
                <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu kế hoạch"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
function MetadataEditor({
  plan,
  onClose,
  onSaved,
}: {
  plan: PlanDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(plan.data.name),
    [total, setTotal] = useState(String(plan.data.totalCredits ?? "")),
    [notes, setNotes] = useState(plan.data.notes);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal title="Chỉnh sửa thông tin kế hoạch" busy={busy} onClose={onClose}>
      <CheckedForm
        className="cm-dialog-body cm-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await request(`${endpoint}/${plan.id}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-version": plan.token,
              },
              body: JSON.stringify({
                name,
                totalCredits: total === "" ? null : Number(total),
                notes,
              }),
            });
            onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          <RequiredLabel>Tên kế hoạch</RequiredLabel>
          <input
            required
            maxLength={500}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Tổng tín chỉ kế hoạch
          <input
            type="number"
            min={0}
            max={400}
            step="0.5"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </label>
        <label>
          Ghi chú
          <textarea
            maxLength={12000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <p className="cm-help">
          Lưu sẽ tạo phiên bản mới; bản hiện tại vẫn được giữ trong lịch sử.
        </p>
        {error && (
          <p className="admin-error pm-prewrap" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" disabled={busy} onClick={onClose}>
            <Icon name="close" /> Hủy
          </button>
          <button type="submit" className="am-primary" disabled={busy}>
            <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu thông tin kế hoạch"}
          </button>
        </div>
      </CheckedForm>
    </Modal>
  );
}
function StatusEditor({
  plan,
  onClose,
  onSaved,
}: {
  plan: PlanDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title={plan.isActive ? "Khóa kế hoạch đào tạo" : "Mở khóa kế hoạch đào tạo"}
      busy={busy}
      onClose={onClose}
      size="sm"
    >
      <div className="cm-dialog-body">
        <p>
          {plan.isActive
            ? "Kế hoạch sẽ chuyển sang trạng thái Đã khóa và được giữ lại để tra cứu lịch sử."
            : "Kế hoạch sẽ được đánh dấu đang mở để tiếp tục áp dụng."}
        </p>
        <strong>{plan.data.name}</strong>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" disabled={busy} onClick={onClose}>
            <Icon name="close" /> Hủy
          </button>
          <button
            className="am-primary"
            disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                await request(`${endpoint}/${plan.id}/status`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    "x-version": plan.token,
                  },
                  body: JSON.stringify({ isActive: !plan.isActive }),
                });
                onSaved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name={plan.isActive ? "lock" : "unlock"} /> {busy ? "Đang lưu…" : plan.isActive ? "Xác nhận khóa" : "Xác nhận mở khóa"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
function ItemEditor({
  item,
  plan,
  canManage,
  onClose,
  onSaved,
}: {
  item: PlanItem;
  plan: PlanDetail;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(item),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const textFields = [
    ["code", "Mã học phần"],
    ["name", "Tên học phần"],
    ["type", "Loại môn (BB/TC theo kế hoạch)"],
    ["prerequisite", "Điều kiện tiên quyết"],
    ["prior", "Học phần học trước"],
    ["notes", "Ghi chú"],
  ] as const;
  const hours = [
    ["lecture", "Lý thuyết"],
    ["practice", "Thực hành"],
    ["project", "Đồ án"],
    ["internship", "Thực tập"],
  ] as const;
  return (
    <Modal
      title={`${item.realCode ?? (item.code || "Học phần")} · ${item.name}`}
      onClose={onClose}
      busy={busy}
    >
      <CheckedForm
        className="cm-dialog-body cm-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !canManage || !editing) return;
          setBusy(true);
          setError("");
          try {
            await request(`${endpoint}/${plan.id}/items/${item.id}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-version": plan.token,
              },
              body: JSON.stringify(planItemChange(form)),
            });
            onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {editing ? (
          <>
            <div className="pm-edit-grid">
              <label>
                Năm / Học kỳ
                <select
                  value={form.termCode}
                  onChange={(e) => {
                    const t = plan.data.terms.find(
                      (t) => t.code === e.target.value,
                    )!;
                    setForm({
                      ...form,
                      termCode: t.code,
                      semester: t.semester,
                      studyYear: t.studyYear,
                      sectionId: "",
                    });
                  }}
                >
                  {plan.data.terms.map((t) => (
                    <option key={t.code} value={t.code}>
                      Năm {t.studyYear} · Học kỳ {t.semester} · {t.code}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nhóm môn
                <select
                  value={form.sectionId}
                  onChange={(e) =>
                    setForm({ ...form, sectionId: e.target.value })
                  }
                >
                  <option value="">Không thuộc nhóm riêng</option>
                  {plan.data.sections
                    .filter((s) => s.termCode === form.termCode)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Tín chỉ (để trống nếu chưa xác định)
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  value={form.credits ?? ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credits:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            {textFields.map(([key, label]) => (
              <label key={key}>
                {key === "name" ? <RequiredLabel>{label}</RequiredLabel> : label}
                <textarea
                  rows={key === "prerequisite" || key === "prior" ? 4 : 2}
                  required={key === "name"}
                  maxLength={
                    ["code", "name", "type"].includes(key)
                      ? key === "code"
                        ? 100
                        : 500
                      : 12000
                  }
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
            <div className="pm-edit-grid">
              {hours.map(([key, label]) => (
                <label key={key}>
                  Giờ {label.toLowerCase()}
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={form.hours[key] ?? ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        hours: {
                          ...form.hours,
                          [key]:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="pm-muted">
              Dùng Cập nhật KHĐT từ Excel để thay toàn bộ cấu trúc hoặc các nhóm môn.
            </p>
          </>
        ) : (
          <>
            <dl className="pm-detail-fields">
              <div>
                <dt>Phân bổ</dt>
                <dd>
                  Năm {item.studyYear} · Học kỳ {item.semester} ·{" "}
                  {item.termCode}
                </dd>
              </div>
              <div>
                <dt>Tín chỉ</dt>
                <dd>{item.credits ?? "Chưa xác định"}</dd>
              </div>
              <div>
                <dt>Nhóm môn</dt>
                <dd>
                  {plan.data.sections.find((s) => s.id === item.sectionId)
                    ?.label ?? "Không thuộc nhóm riêng"}
                </dd>
              </div>
              {hours.map(([key, label]) => (
                <div key={key}>
                  <dt>Giờ {label.toLowerCase()}</dt>
                  <dd>{item.hours[key] ?? "Chưa ghi"}</dd>
                </div>
              ))}
            </dl>
            {textFields.map(([key, label]) => (
              <section key={key}>
                <h3>{label}</h3>
                {key === "code" && item.realCode ? (
                  <p className="pm-prewrap">
                    {item.realCode}
                    <small className="cm-file-code">Mã trong tệp KHĐT: {item.code}</small>
                  </p>
                ) : (
                  <p className="pm-prewrap">{item[key] || "Chưa ghi"}</p>
                )}
              </section>
            ))}
            <details>
              <summary>
                Đối chiếu ô nguồn · {item.sourceSheet}, dòng {item.sourceRow}
              </summary>
              <dl className="pm-source">
                {Object.entries(item.sourceCells).map(([key, val]) => (
                  <div key={key}>
                    <dt>
                      {key}
                      {item.sourceRow}
                    </dt>
                    <dd className="pm-prewrap">{val || "Ô trống"}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        )}
        {error && (
          <p className="admin-error pm-prewrap" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button
            type="button"
            className="am-outline"
            disabled={busy}
            onClick={() => {
              if (editing) {
                setForm(item);
                setEditing(false);
                setError("");
              } else {
                onClose();
              }
            }}
          >
            <Icon name="close" /> {editing ? "Hủy" : "Đóng"}
          </button>
          {canManage && (editing ? (
            <button
              key="save-allocation"
              type="submit"
              className="am-primary"
              disabled={busy}
            >
              <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu phân bổ"}
            </button>
          ) : (
            <button
              key="edit-allocation"
              type="button"
              className="am-primary"
              onClick={(event) => {
                event.preventDefault();
                setEditing(true);
              }}
            >
              <Icon name="edit" /> Chỉnh sửa phân bổ
            </button>
          ))}
        </div>
      </CheckedForm>
    </Modal>
  );
}

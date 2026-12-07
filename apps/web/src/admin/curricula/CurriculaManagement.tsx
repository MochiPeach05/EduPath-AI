import { useEffect, useState } from "react";
import { Pagination, Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import type { CurriculumList } from "./curriculum-types";
import "./curricula.css";
import { CheckedForm } from "../common/CheckedForm";
import { sortParams, useTableSort } from "../common/table-sort";
import { date, endpoint } from "./curriculum-admin";
import { ImportDialog } from "./CurriculumImportDialog";
import { CurriculumView } from "./CurriculumView";

export default function CurriculaManagement({
  canManage,
}: {
  canManage: boolean;
}) {
  const [id, setId] = useState(() => window.location.hash.slice(1));
  const [revision, setRevision] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const { draft, setDraft, filters, page, setPage, reset, flush } =
    useLiveFilters({ q: "", cohort: "", active: "" });
  // The server sorts the whole list (curricula/repository.ts); STT stays the row's number in its own order.
  const { sort, sortHeader } = useTableSort(() => setPage(1));
  const remote = useData<CurriculumList>(
    `${endpoint}?${sortParams(sort, new URLSearchParams({ ...filters, page: String(page) }))}`,
    revision,
  );
  useEffect(() => {
    const handler = () => setId(window.location.hash.slice(1));
    window.addEventListener("hashchange", handler);
    return () => window.removeEventListener("hashchange", handler);
  }, []);
  function open(next: string) {
    window.location.hash = next;
    setId(next);
    setNotice("");
  }
  if (id)
    return (
      <CurriculumView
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
    <section className="cm-workspace">
      <div className="cm-toolbar">
        <div>
          <h2>Khung chương trình đào tạo</h2>
          <p>
            Quản lý học phần, điều kiện học và kế hoạch đào tạo theo từng khóa.
          </p>
        </div>
        {canManage ? (
          <button className="am-primary" onClick={() => setImportOpen(true)}>
            <Icon name="upload" /> Import khung CTĐT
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
            Tìm khung CTĐT
            <input
              type="search"
              placeholder="Tên chương trình, ngành, chuyên ngành, khóa…"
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
              {remote.data?.cohorts.map((c) => (
                <option key={c}>{c}</option>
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
                    {sortHeader("Chương trình đào tạo", "name")}
                    {sortHeader("Khóa", "cohortCode")}
                    {sortHeader("Học phần", "courseCount")}
                    {sortHeader("Phiên bản", "version")}
                    {sortHeader("Trạng thái", "isActive")}
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {remote.data.items.map((c, index) => (
                    <tr key={c.id}>
                      <td className="cm-stt">{c.stt ?? (page - 1) * 10 + index + 1}</td>
                      <td>
                        <strong>{c.name}</strong>
                        <small>
                          {c.major} · {c.totalCredits === null ? "chưa có tổng tín chỉ" : `${c.totalCredits} tín chỉ`}
                        </small>
                        {c.warningCount > 0 && (
                          <small className="cm-warning-text">
                            {c.warningCount} cảnh báo cần rà soát
                          </small>
                        )}
                      </td>
                      <td>
                        <span className="cm-cohort">{c.cohortCode}</span>
                      </td>
                      <td>{c.courseCount}</td>
                      <td>
                        v{c.version}
                        <small>{date(c.updatedAt)}</small>
                      </td>
                      <td>
                        <span
                          className={`cm-tag ${c.isActive ? "cm-open" : ""}`}
                        >
                          {c.isActive ? "Đang mở" : "Đã khóa"}
                        </span>
                      </td>
                      <td>
                        <button
                          className="am-outline"
                          onClick={() => open(c.id)}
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
                Chưa có khung phù hợp. Thử đổi bộ lọc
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
        Mỗi khung gắn với một ngành và khóa. Khung đã khóa vẫn giữ lịch sử để
        tra cứu; các phiên bản cũ không bị xóa khi cập nhật.
      </p>
      {importOpen && (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onSaved={(d) => {
            setImportOpen(false);
            setRevision((n) => n + 1);
            setNotice(
              `Đã nhập khung ${d.data.cohortCode}, gồm ${d.data.courses.length} học phần.`,
            );
          }}
        />
      )}
    </section>
  );
}

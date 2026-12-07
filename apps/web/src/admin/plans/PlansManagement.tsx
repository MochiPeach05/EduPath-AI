import { useEffect, useState } from "react";
import { Pagination, Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import type { PlanList } from "../../shared/plan-types";
import "../curricula/curricula.css";
import "./plans.css";
import { CheckedForm } from "../common/CheckedForm";
import { sortParams, useTableSort } from "../common/table-sort";
import { endpoint } from "./plan-admin";
import { ImportPlan } from "./ImportPlan";
import { PlanView } from "./PlanView";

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

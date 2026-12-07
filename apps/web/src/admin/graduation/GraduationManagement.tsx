import { useEffect, useState } from "react";
import { Pagination, Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import type { GraduationList } from "./graduation-types";
import "../curricula/curricula.css";
import "./graduation.css";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { endpoint } from "./graduation-api";
import { fmt } from "./GraduationStandardParts";
import { ImportDialog } from "./GraduationImportDialog";
import { Standard } from "./GraduationStandard";
// The columns the list sorts by (table-sort.tsx): Tiêu chuẩn by its name, Đang mở before Đã khóa.
const standardSort: Record<string, SortRule<GraduationList["items"][number]>> = {
  name: { value: (item) => item.name },
  cohort: { value: (item) => item.cohortCode },
  specialty: { value: (item) => item.specialty },
  minimumCredits: { value: (item) => item.minimumCredits, by: "number" },
  active: { value: (item) => item.isActive, order: [true, false] },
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

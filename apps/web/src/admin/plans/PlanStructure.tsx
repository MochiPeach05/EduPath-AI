// The Phân bổ học phần table of a plan: filters and the rows by term and section.
import { Fragment } from "react";
import { Icon } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import type { PlanData, PlanItem } from "../../shared/plan-types";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { searchTerm } from "../../shared/text";

// The columns the plan table sorts by (table-sort.tsx); Tiên quyết / Học trước by its two texts in that order; a row by
// the code it shows (the real code when the API sends one, plan-types.ts realCode).
const itemSort: Record<string, SortRule<PlanItem>> = {
  code: { value: (i) => i.realCode ?? i.code },
  name: { value: (i) => i.name },
  credits: { value: (i) => i.credits, by: "number" },
  type: { value: (i) => i.type },
  relations: { value: (i) => [i.prerequisite, i.prior].join(" ") },
};

export function PlanStructure({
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
      (!filters.q || searchTerm([i.code, i.realCode, i.name].filter(Boolean).join(" ")).includes(searchTerm(filters.q))) &&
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

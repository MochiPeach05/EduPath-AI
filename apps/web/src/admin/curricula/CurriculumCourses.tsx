// The Cấu trúc học phần tab: filters and the course table grouped by knowledge block.
import { Fragment } from "react";
import { ActionMenu } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { useLiveFilters } from "../../shared/use-live-filters";
import { termLabel } from "../../student/curriculum/student-curriculum-types";
import { creditLabel, curriculumCredits } from "./curriculum-credits";
import type { CurriculumCourse, CurriculumData } from "./curriculum-types";
import { sortRows, useTableSort } from "../common/table-sort";
import { courseSort } from "./curriculum-admin";

export function Courses({
  data,
  open,
  onGroupAction,
}: {
  data: CurriculumData;
  open: (c: CurriculumCourse) => void;
  onGroupAction?: (id: string, mode: "add" | "edit" | "delete") => void;
}) {
  const creditBlocks = new Map(curriculumCredits(data).blocks.map((block) => [block.id, block]));
  const { draft, setDraft, filters, reset } = useLiveFilters({
    q: "",
    block: "",
    specialty: "",
    semester: "",
  });
  const rows = data.courses.filter(
    (c) =>
      (!filters.q ||
        `${c.code} ${c.realCode ?? ""} ${c.name} ${c.englishName}`
          .toLocaleLowerCase("vi")
          .includes(filters.q.toLocaleLowerCase("vi"))) &&
      (!filters.block || c.groupId === filters.block) &&
      (!filters.specialty || c.specialty === filters.specialty) &&
      (!filters.semester || String(c.semester) === filters.semester),
  );
  const blocks = [
    ...data.groups,
    ...(data.courses.some(
      (c) => !data.groups.some((g) => g.id === c.groupId),
    )
      ? [{ id: "", label: "Học phần chưa phân khối" }]
      : []),
  ].filter(
    (g) =>
      (!filters.block || filters.block === g.id) &&
      (rows.some((c) => c.groupId === g.id) ||
        (!filters.q && !filters.specialty && !filters.semester)),
  );
  // STT runs through the whole table in display order, across the blocks.
  const stt = new Map(
    blocks
      .flatMap((g) => rows.filter((c) => c.groupId === g.id))
      .map((c, index) => [c, index + 1]),
  );
  // A sort moves courses only inside their block, so the block rows stay in place; each course keeps its STT.
  const { sort, sortHeader } = useTableSort();
  return (
    <>
      <div className="cm-filters">
        <label className="cm-search">
          Tìm học phần
          <input
            type="search"
            value={draft.q}
            placeholder="Mã hoặc tên học phần…"
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
          />
        </label>
        <label>
          Khối kiến thức
          <select
            value={draft.block}
            onChange={(e) => setDraft({ ...draft, block: e.target.value })}
          >
            <option value="">Tất cả khối</option>
            {data.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Chuyên ngành
          <select
            value={draft.specialty}
            onChange={(e) => setDraft({ ...draft, specialty: e.target.value })}
          >
            <option value="">Tất cả chuyên ngành</option>
            {[
              ...new Set(data.courses.map((c) => c.specialty).filter(Boolean)),
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Học kỳ
          <select
            value={draft.semester}
            onChange={(e) => setDraft({ ...draft, semester: e.target.value })}
          >
            <option value="">Tất cả</option>
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                Học kỳ {n}
              </option>
            ))}
          </select>
        </label>
        <button className="am-outline" onClick={reset}>
          <Icon name="refresh" /> Xóa bộ lọc
        </button>
      </div>
      <p className="cm-result" role="status">
        {rows.length} / {data.courses.length} học phần
      </p>
      <div className="cm-table-scroll">
        <table className="cm-table cm-courses">
          <thead>
            <tr>
              {sortHeader("STT", "stt", "cm-stt")}
              {sortHeader("Mã học phần", "code")}
              {sortHeader("Tên học phần", "name")}
              {sortHeader("TC", "credits")}
              {sortHeader("BB / TC", "type")}
              {sortHeader("Năm · HK", "term")}
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {blocks.map((g) => (
                <Fragment key={g.id}>
                  <tr className="cm-group-row">
                    <th colSpan={3}>{g.label}</th>
                    <td colSpan={3}>
                          <span className="cm-block-credits">
                            {"credits" in g && g.credits !== null
                              ? `Yêu cầu: ${g.credits} tín chỉ`
                              : "Chưa có số tín chỉ yêu cầu trong tệp"}
                          </span>
                          {!!creditBlocks.get(g.id)?.courseCount && (
                            <span className="cm-block-credits">
                              TC bắt buộc: {creditLabel(creditBlocks.get(g.id)!.requiredCredits)}
                              {" · "}TC tự chọn: {creditLabel(creditBlocks.get(g.id)!.electiveCredits)}
                              {creditBlocks.get(g.id)!.conditionOnly && " · Khối điều kiện, không tính tích lũy"}
                            </span>
                          )}
                    </td>
                    <td>
                      <div className="cm-group-heading">
                        {onGroupAction &&
                          g.id &&
                          !("isHeading" in g && g.isHeading) && (
                            <ActionMenu
                              label={`Thao tác ${g.label}`}
                              items={(
                                [
                                  ["add", "Thêm học phần", "plus"],
                                  ["edit", "Chỉnh sửa học phần", "edit"],
                                  ["delete", "Xóa học phần", "trash"],
                                ] as const
                              ).map(([mode, label, icon]) => ({
                                key: mode,
                                icon,
                                label,
                                danger: mode === "delete",
                                disabled:
                                  mode !== "add" &&
                                  !data.courses.some((c) => c.groupId === g.id),
                                onSelect: () => onGroupAction(g.id, mode),
                              }))}
                            />
                          )}
                      </div>
                    </td>
                  </tr>
                  {sortRows(rows.filter((c) => c.groupId === g.id), courseSort, sort)
                    .map(({ row: c }) => (
                      <Fragment key={`${c.code}-${c.position}-${c.sourceRow}`}>
                        <tr>
                          <td className="cm-stt">{stt.get(c)}</td>
                          <td>{c.realCode ?? c.code}{c.realCode && <small className="cm-file-code">Mã trong tệp CTĐT: {c.code}</small>}</td>
                          <td>
                            <strong>{c.name}</strong>
                            <small>{c.englishName}</small>
                            {c.specialty && <small>{c.specialty}</small>}
                          </td>
                          <td>{c.credits}</td>
                          <td>{c.type || "—"}</td>
                          <td className="cm-term">
                            {termLabel(c.studyYear, c.semester)}
                          </td>
                          <td>
                            <button
                              className="am-outline"
                              onClick={() => open(c)}
                            >
                              <Icon name="eye" /> Xem chi tiết
                            </button>
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                </Fragment>
              ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="am-empty">Không có học phần phù hợp với bộ lọc.</p>
      )}
    </>
  );
}

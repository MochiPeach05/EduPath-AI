// What a graduation standard shows in both the import preview and its detail page: thresholds, warnings, condition groups.

import { useState } from "react";
import { Icon } from "../common/admin-account-shared";
import type { GraduationData } from "./graduation-types";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";
import { foldText } from "../../shared/text";
import { decimalText } from "../../shared/display-format";

// Vietnamese decimal comma ("2,5", not "2.5": LỖI-05 of the 2026-12-07 test run).
export const fmt = (n: number | null) => (n === null ? "Chưa xác định" : decimalText(n));
export const thresholdFields = [
  ["minimumCredits", "Tín chỉ tích lũy tối thiểu"],
  ["mandatoryCredits", "Tín chỉ bắt buộc"],
  ["electiveCredits", "Tín chỉ nhóm tự chọn"],
  ["freeElectiveCredits", "Tín chỉ tự chọn tự do"],
  ["minimumGpa", "Điểm trung bình tích lũy tối thiểu"],
] as const;

// The columns of a condition group that sort: Mã học phần by its own code, Môn điều kiện "Có" first.
const conditionSort: Record<string, SortRule<GraduationData["courses"][number]>> = {
  code: { value: (c) => c.code },
  name: { value: (c) => c.name },
  credits: { value: (c) => c.credits, by: "number" },
  conditionOnly: { value: (c) => c.conditionOnly, order: [true, false] },
};

export function DataSummary({ data }: { data: GraduationData }) {
  return (
    <>
      <div className="cm-stats grad-stats">
        {thresholdFields.map(([key, label]) => (
          <div key={key}>
            <small>{label}</small>
            <strong>{fmt(data[key])}{key === "minimumGpa" ? ` / ${decimalText(data.gpaScale ?? 4)}` : ""}</strong>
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
export function WarningList({ items }: { items: string[] }) {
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
export function Conditions({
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
            foldText(`${c.code} ${c.name}`).includes(foldText(q)),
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

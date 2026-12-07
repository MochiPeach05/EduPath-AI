// A course of the curriculum: its details, and the form that adds or edits it.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import type { CurriculumCourse, CurriculumDetail } from "./curriculum-types";
import { CheckedForm } from "../common/CheckedForm";
import { endpoint, request } from "./curriculum-admin";

export function CourseDialog({
  mode = "view",
  onDelete,
  current,
  course,
  canManage,
  onClose,
  onSaved,
}: {
  mode?: "view" | "edit" | "add";
  onDelete: () => void;
  current: CurriculumDetail;
  course: CurriculumCourse;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [credits, setCredits] = useState(
    mode === "add" ? "" : String(course.credits),
  );
  const [form, setForm] = useState(course),
    [editing, setEditing] = useState(mode !== "view"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const fields = [
    ["code", "Mã học phần"],
    ["name", "Tên học phần"],
    ["englishName", "Tên tiếng Anh"],
    ["type", "Loại (BB, BBKTL, TC…)"],
    ["specialty", "Chuyên ngành"],
    ["departmentCode", "Mã bộ môn"],
    ["department", "Bộ môn"],
  ] as const;
  async function save() {
    if (busy || !editing || !canManage || credits.trim() === "") return;
    setBusy(true);
    setError("");
    // realCode is the API's reading of the standard (never saved): the row is edited by its file code.
    const { position, sourceRow, sourceSheet, sourceCells, realCode, ...change } = form;
    void position;
    void sourceRow;
    void sourceSheet;
    void sourceCells;
    void realCode;
    change.credits = Number(credits);
    try {
      await request(
        `${endpoint}/${current.id}/courses${mode === "add" ? "" : "/" + encodeURIComponent(course.code)}`,
        {
          method: mode === "add" ? "POST" : "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-version": current.token,
          },
          body: JSON.stringify(change),
        },
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        mode === "add"
          ? "Thêm học phần"
          : editing
            ? "Chỉnh sửa học phần"
            : course.name
      }
      onClose={onClose}
      busy={busy}
    >
      <CheckedForm
        className="cm-dialog-body cm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {editing ? (
          <>
            <p>
              Các trường có dấu * là bắt buộc. Các thông tin còn lại có thể bổ
              sung sau.
            </p>
            <div className="cm-form-grid">
              <label>
                <RequiredLabel>Khối kiến thức</RequiredLabel>
                <select
                  required
                  value={form.groupId}
                  onChange={(e) =>
                    setForm({ ...form, groupId: e.target.value })
                  }
                >
                  <option value="" disabled>
                    Chọn khối kiến thức
                  </option>
                  {current.data.groups
                    .filter((g) => !g.isHeading)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                </select>
              </label>
              {fields.map(([key, label]) => (
                <label key={key}>
                  {["code", "name"].includes(key) ? <RequiredLabel>{label}</RequiredLabel> : label}
                  <input
                    maxLength={key === "code" ? 100 : 500}
                    placeholder={key === "code" ? "Nhập mã học phần" : undefined}
                    aria-describedby={key === "code" ? "course-code-help" : undefined}
                    required={["code", "name"].includes(key)}
                    value={form[key]}
                    onChange={(e) => {
                      setForm({ ...form, [key]: e.target.value });
                    }}
                  />
                  {key === "code" && <small id="course-code-help" className="cm-help">Nhập mã theo chương trình đào tạo, tối đa 100 ký tự.</small>}
                </label>
              ))}
              <label>
                <RequiredLabel>Số tín chỉ</RequiredLabel>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  required
                  value={credits}
                  onChange={(e) => setCredits(e.target.value)}
                />
              </label>
              <label>
                Học kỳ
                <select
                  value={form.semester ?? ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      semester: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                >
                  <option value="">Chưa xác định</option>
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      Học kỳ {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Năm thứ (dự kiến)
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={form.studyYear ?? ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      studyYear: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </label>
            </div>
            <div className="cm-form-grid">
              {(
                [
                  ["lecture", "Giờ lý thuyết"],
                  ["practice", "Giờ thực hành"],
                  ["project", "Giờ đồ án"],
                  ["internship", "Giờ thực tập"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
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
                          [key]: e.target.value ? Number(e.target.value) : null,
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            {(
              [
                ["description", "Mô tả học phần"],
                ["prerequisite", "Điều kiện tiên quyết"],
                ["prior", "Học phần học trước"],
                ["notes", "Ghi chú"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  maxLength={12000}
                  rows={3}
                  value={form[key] ?? ""}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
            <p className="cm-help">
              Ghi mã học phần trong dấu ngoặc vuông: [mã học phần].
              Điều kiện theo chuyên ngành hoặc quy định sẽ được giữ nguyên để rà
              soát.
            </p>
          </>
        ) : (
          <>
            <div className="cm-detail-grid">
              <div>
                <span>Khối kiến thức</span>
                <strong>
                  {current.data.groups.find((g) => g.id === course.groupId)
                    ?.label ?? course.block}
                </strong>
              </div>
              {fields.map(([key, label]) => (
                <div key={key}>
                  <span>{label}</span>
                  {key === "code" && course.realCode ? (
                    <strong>
                      {course.realCode}
                      <small className="cm-file-code">Mã trong tệp CTĐT: {course.code}</small>
                    </strong>
                  ) : (
                    <strong>{course[key] || "Chưa xác định"}</strong>
                  )}
                </div>
              ))}
              <div>
                <span>Tín chỉ</span>
                <strong>{course.credits}</strong>
              </div>
              <div>
                <span>Kế hoạch học</span>
                <strong>
                  Năm {course.studyYear ?? "—"} · Học kỳ{" "}
                  {course.semester ?? "—"}
                </strong>
              </div>
              <div>
                <span>Giờ LT / TH / ĐA / TT</span>
                <strong>
                  {Object.values(course.hours)
                    .map((v) => v ?? "—")
                    .join(" / ")}
                </strong>
              </div>
            </div>
            {(
              [
                ["description", "Mô tả học phần"],
                ["prerequisite", "Tiên quyết"],
                ["prior", "Học trước"],
                ["notes", "Ghi chú"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <h3>{label}</h3>
                <p className="cm-prewrap">
                  {course[key] || "Không ghi trong khung"}
                </p>
              </div>
            ))}
            <details>
              <summary>
                {course.sourceRow > 0
                  ? `Dữ liệu Excel gốc · ${course.sourceSheet}, dòng ${course.sourceRow}`
                  : "Học phần được thêm trực tiếp trong khung"}
              </summary>
              <dl className="cm-source">
                {Object.entries(course.sourceCells).map(([col, value]) => (
                  <div key={col}>
                    <dt>Cột {col}</dt>
                    <dd>{value || "—"}</dd>
                  </div>
                ))}
              </dl>
              <p className="cm-help">
                Giữ nguyên bản nguồn để đối chiếu với các lần chỉnh sửa.
              </p>
            </details>
          </>
        )}
        {editing && (
          <p className="cm-help">
            Lưu sẽ tạo phiên bản mới; bản hiện tại vẫn được giữ trong lịch sử.
          </p>
        )}
        {error && (
          <p role="alert" className="admin-error cm-prewrap">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button
            className="am-outline"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="close" /> Đóng
          </button>
          <div className="cm-dialog-actions-main">
            {canManage && mode !== "add" && (
              <button
                type="button"
                className="am-outline am-tone-danger cm-delete"
                disabled={busy}
                onClick={onDelete}
              >
                <Icon name="trash" />
                Xóa học phần
              </button>
            )}
            {canManage &&
              (editing ? (
                <button
                  key="save-course"
                  type="submit"
                  className="am-primary"
                  disabled={busy}
                >
                  <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu học phần"}
                </button>
              ) : (
                <button
                  key="edit-course"
                  className="am-primary"
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setEditing(true);
                  }}
                >
                  <Icon name="edit" /> Chỉnh sửa học phần
                </button>
              ))}
          </div>
        </div>
      </CheckedForm>
    </Modal>
  );
}

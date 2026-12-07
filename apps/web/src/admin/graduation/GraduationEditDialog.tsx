// The dialog that edits a graduation standard: its name, thresholds and notes, one condition group or one course.

import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import type { GraduationData, GraduationDetail } from "./graduation-types";
import { CheckedForm } from "../common/CheckedForm";
import { endpoint, request } from "./graduation-api";
import { thresholdFields } from "./GraduationStandardParts";

export function EditDialog({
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

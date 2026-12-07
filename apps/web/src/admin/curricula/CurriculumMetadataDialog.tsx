// Edits the name, total credits and notes of a curriculum.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import type { CurriculumDetail } from "./curriculum-types";
import { CheckedForm } from "../common/CheckedForm";
import { endpoint, request } from "./curriculum-admin";

export function MetadataDialog({
  current,
  onClose,
  onSaved,
}: {
  current: CurriculumDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: current.data.name,
    totalCredits: current.data.totalCredits,
    notes: current.data.notes,
  }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal title="Chỉnh sửa thông tin khung CTĐT" onClose={onClose} busy={busy}>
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
            onSaved();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          <RequiredLabel>Tên chương trình</RequiredLabel>
          <input
            required
            maxLength={500}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          <RequiredLabel>Tổng tín chỉ quy định</RequiredLabel>
          <input
            type="number"
            required
            min={1}
            max={400}
            value={form.totalCredits ?? ""}
            onChange={(e) =>
              setForm({ ...form, totalCredits: Number(e.target.value) })
            }
          />
        </label>
        <label>
          Ghi chú
          <textarea
            rows={4}
            maxLength={12000}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </label>
        <p className="cm-help">
          Ngành và khóa giữ nguyên để bảo toàn liên kết dữ liệu. Thêm, chỉnh sửa
          hoặc xóa học phần bằng menu … ở từng khối kiến thức.
        </p>
        <p className="cm-help">
          Lưu sẽ tạo phiên bản mới; bản hiện tại vẫn được giữ trong lịch sử.
        </p>
        {error && (
          <p className="admin-error cm-prewrap" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button
            type="button"
            className="am-outline"
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="close" /> Hủy
          </button>
          <button className="am-primary" disabled={busy}>
            <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu thông tin khung"}
          </button>
        </div>
      </CheckedForm>
    </Modal>
  );
}

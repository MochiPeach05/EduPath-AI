// Edits the name, total credits and notes of a training plan.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import type { PlanDetail } from "../../shared/plan-types";
import { CheckedForm } from "../common/CheckedForm";
import { endpoint, request } from "./plan-admin";

export function MetadataEditor({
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

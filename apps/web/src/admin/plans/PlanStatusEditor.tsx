// Confirms locking or unlocking a training plan.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { PlanDetail } from "../../shared/plan-types";
import { endpoint, request } from "./plan-admin";

export function StatusEditor({
  plan,
  onClose,
  onSaved,
}: {
  plan: PlanDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title={plan.isActive ? "Khóa kế hoạch đào tạo" : "Mở khóa kế hoạch đào tạo"}
      busy={busy}
      onClose={onClose}
      size="sm"
    >
      <div className="cm-dialog-body">
        <p>
          {plan.isActive
            ? "Kế hoạch sẽ chuyển sang trạng thái Đã khóa và được giữ lại để tra cứu lịch sử."
            : "Kế hoạch sẽ được đánh dấu đang mở để tiếp tục áp dụng."}
        </p>
        <strong>{plan.data.name}</strong>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" disabled={busy} onClick={onClose}>
            <Icon name="close" /> Hủy
          </button>
          <button
            className="am-primary"
            disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              try {
                await request(`${endpoint}/${plan.id}/status`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    "x-version": plan.token,
                  },
                  body: JSON.stringify({ isActive: !plan.isActive }),
                });
                onSaved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name={plan.isActive ? "lock" : "unlock"} /> {busy ? "Đang lưu…" : plan.isActive ? "Xác nhận khóa" : "Xác nhận mở khóa"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

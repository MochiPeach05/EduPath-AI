// Confirms locking or unlocking a curriculum.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { CurriculumDetail } from "./curriculum-types";
import { endpoint, request } from "./curriculum-admin";

export function StatusDialog({
  current,
  onClose,
  onSaved,
}: {
  current: CurriculumDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title={
        current.isActive
          ? "Khóa khung chương trình đào tạo"
          : "Mở khóa khung chương trình đào tạo"
      }
      onClose={onClose}
      busy={busy}
      size="sm"
    >
      <div className="cm-dialog-body">
        <p>
          {current.isActive
            ? "Khung không còn được áp dụng cho lựa chọn mới. Dữ liệu và lịch sử vẫn được giữ để tra cứu."
            : "Khung được phép áp dụng trở lại."}
        </p>
        <strong>{current.data.name}</strong>
        {error && (
          <p role="alert" className="admin-error">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button className="am-outline" onClick={onClose} disabled={busy}>
            <Icon name="close" /> Hủy
          </button>
          <button
            className="am-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await request(`${endpoint}/${current.id}/status`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    "x-version": current.token,
                  },
                  body: JSON.stringify({ isActive: !current.isActive }),
                });
                onSaved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name={current.isActive ? "lock" : "unlock"} /> {busy ? "Đang lưu…" : current.isActive ? "Xác nhận khóa" : "Xác nhận mở khóa"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

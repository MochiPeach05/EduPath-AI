// The dialog that locks or unlocks a graduation standard.

import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { GraduationDetail } from "./graduation-types";
import { endpoint, request } from "./graduation-api";

export function StatusDialog({
  current,
  close,
  saved,
}: {
  current: GraduationDetail;
  close: () => void;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title={current.isActive ? "Khóa tiêu chuẩn" : "Mở khóa tiêu chuẩn"}
      onClose={close}
      busy={busy}
      size="sm"
    >
      <div className="cm-dialog-body cm-form">
        <p>
          {current.isActive
            ? "Tiêu chuẩn sẽ được đánh dấu ngừng áp dụng. Lịch sử và dữ liệu vẫn được giữ để tra cứu."
            : "Cho phép áp dụng lại tiêu chuẩn này."}
        </p>
        <strong>{current.data.name}</strong>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button className="am-outline" disabled={busy} onClick={close}>
            <Icon name="close" /> Hủy
          </button>
          <button
            className="am-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await request(`${endpoint}/${current.id}/status`, {
                  method: "PATCH",
                  headers: {
                    "Content-Type": "application/json",
                    "x-version": current.token,
                  },
                  body: JSON.stringify({ isActive: !current.isActive }),
                });
                saved();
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

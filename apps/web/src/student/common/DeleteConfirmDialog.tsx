import type { ReactNode } from "react";
import { useModalDialog } from "../../shared/use-modal-dialog";
import "./student-records.css";

/**
 * The confirmation before something of the student's is deleted for good; the text (children) says what goes and what
 * stays. Esc and Hủy close it, except while the delete is on its way (busy). `id` names the heading for the dialog.
 */
export function DeleteConfirmDialog({ id, title, className, busy, error, onClose, onConfirm, children }: {
  id: string; title: string; className?: string; busy: boolean; error: string; onClose: () => void; onConfirm: () => void; children: ReactNode;
}) {
  const modal = useModalDialog(onClose, busy);
  return <dialog ref={modal.ref} className={className ? `sr-confirm-dialog ${className}` : "sr-confirm-dialog"} aria-labelledby={id} aria-busy={busy} onCancel={modal.onCancel}>
    <h2 id={id}>{title}</h2>
    <p>{children}</p>
    {error && <p className="sr-error" role="alert">{error}</p>}
    <div className="sr-actions sr-form-actions">
      <button type="button" className="sr-secondary" disabled={busy} onClick={onClose} autoFocus>Hủy</button>
      <button type="button" className="sw-primary sr-delete-confirm" disabled={busy} onClick={onConfirm}>{busy ? "Đang xóa…" : "Xác nhận xóa"}</button>
    </div>
  </dialog>;
}

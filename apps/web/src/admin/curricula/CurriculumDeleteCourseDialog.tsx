// Confirms removing a course from the current revision of a curriculum.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { CurriculumCourse, CurriculumDetail } from "./curriculum-types";
import { endpoint, request } from "./curriculum-admin";

export function DeleteCourseDialog({
  current,
  course,
  onClose,
  onSaved,
}: {
  current: CurriculumDetail;
  course: CurriculumCourse;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const references = current.data.relations.filter(
    (r) => r.courseCode !== course.code && r.targetCodes.includes(course.code),
  );
  return (
    <Modal title="Xóa học phần khỏi khung" onClose={onClose} busy={busy} size="sm">
      <div className="cm-dialog-body cm-form">
        <p>
          Bạn muốn xóa{" "}
          <strong>
            {course.code} · {course.name}
          </strong>{" "}
          khỏi phiên bản hiện hành?
        </p>
        <p>
          Phiên bản trước vẫn giữ học phần này. Tổng tín chỉ quy định của khung không
          tự thay đổi.
        </p>
        {references.length > 0 && (
          <div className="cm-warning">
            <strong>
              Còn {references.length} điều kiện tham chiếu học phần này
            </strong>
            <p>
              {[...new Set(references.map((r) => r.courseCode))].join(", ")}.
              Các điều kiện này sẽ được đánh dấu cần rà soát sau khi xóa.
            </p>
          </div>
        )}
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
          <button
            type="button"
            className="am-primary am-delete"
            disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              setError("");
              try {
                await request(
                  `${endpoint}/${current.id}/courses/${encodeURIComponent(course.code)}`,
                  { method: "DELETE", headers: { "x-version": current.token } },
                );
                onSaved();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name="trash" /> {busy ? "Đang xóa…" : "Xác nhận xóa"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

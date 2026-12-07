// Picks the course of a knowledge block to edit or delete.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import type { CurriculumCourse, CurriculumData } from "./curriculum-types";
import { CheckedForm } from "../common/CheckedForm";

export function GroupCoursePicker({
  data,
  groupId,
  mode,
  onClose,
  onPick,
}: {
  data: CurriculumData;
  groupId: string;
  mode: "edit" | "delete";
  onClose: () => void;
  onPick: (course: CurriculumCourse) => void;
}) {
  const courses = data.courses.filter((c) => c.groupId === groupId);
  const [code, setCode] = useState(courses[0]?.code ?? "");
  return (
    <Modal
      title={
        mode === "edit"
          ? "Chỉnh sửa học phần trong khối"
          : "Xóa học phần trong khối"
      }
      onClose={onClose}
    >
      <CheckedForm
        className="cm-dialog-body cm-form"
        onSubmit={(e) => {
          e.preventDefault();
          const course = courses.find((c) => c.code === code);
          if (course) onPick(course);
        }}
      >
        <p>{data.groups.find((g) => g.id === groupId)?.label}</p>
        <label>
          <RequiredLabel>Học phần</RequiredLabel>
          <select
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          >
            {courses.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </label>
        {!courses.length && <p>Khối chưa có học phần.</p>}
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" onClick={onClose}>
            <Icon name="close" /> Hủy
          </button>
          <button type="submit" className="am-primary" disabled={!code}>
            <Icon name="chevron" /> Tiếp tục
          </button>
        </div>
      </CheckedForm>
    </Modal>
  );
}

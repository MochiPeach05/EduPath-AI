// One allocated course of a plan: its details and the form of Lưu phân bổ.
import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import type { PlanDetail, PlanItem } from "../../shared/plan-types";
import { CheckedForm } from "../common/CheckedForm";
import { endpoint, request } from "./plan-admin";

/**
 * The body of Lưu phân bổ: the row's editable fields. realCode is the API's reading of the graduation standard (never saved;
 * the API's item schema is strict): the row is edited by its file code.
 */
export function planItemChange(form: PlanItem) {
  const { id, position, sourceRow, sourceSheet, sourceCells, realCode, ...change } = form;
  void id;
  void position;
  void sourceRow;
  void sourceSheet;
  void sourceCells;
  void realCode;
  return change;
}

export function ItemEditor({
  item,
  plan,
  canManage,
  onClose,
  onSaved,
}: {
  item: PlanItem;
  plan: PlanDetail;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(item),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const textFields = [
    ["code", "Mã học phần"],
    ["name", "Tên học phần"],
    ["type", "Loại môn (BB/TC theo kế hoạch)"],
    ["prerequisite", "Điều kiện tiên quyết"],
    ["prior", "Học phần học trước"],
    ["notes", "Ghi chú"],
  ] as const;
  const hours = [
    ["lecture", "Lý thuyết"],
    ["practice", "Thực hành"],
    ["project", "Đồ án"],
    ["internship", "Thực tập"],
  ] as const;
  return (
    <Modal
      title={`${item.realCode ?? (item.code || "Học phần")} · ${item.name}`}
      onClose={onClose}
      busy={busy}
    >
      <CheckedForm
        className="cm-dialog-body cm-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !canManage || !editing) return;
          setBusy(true);
          setError("");
          try {
            await request(`${endpoint}/${plan.id}/items/${item.id}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-version": plan.token,
              },
              body: JSON.stringify(planItemChange(form)),
            });
            onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {editing ? (
          <>
            <div className="pm-edit-grid">
              <label>
                Năm / Học kỳ
                <select
                  value={form.termCode}
                  onChange={(e) => {
                    const t = plan.data.terms.find(
                      (t) => t.code === e.target.value,
                    )!;
                    setForm({
                      ...form,
                      termCode: t.code,
                      semester: t.semester,
                      studyYear: t.studyYear,
                      sectionId: "",
                    });
                  }}
                >
                  {plan.data.terms.map((t) => (
                    <option key={t.code} value={t.code}>
                      Năm {t.studyYear} · Học kỳ {t.semester} · {t.code}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nhóm môn
                <select
                  value={form.sectionId}
                  onChange={(e) =>
                    setForm({ ...form, sectionId: e.target.value })
                  }
                >
                  <option value="">Không thuộc nhóm riêng</option>
                  {plan.data.sections
                    .filter((s) => s.termCode === form.termCode)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Tín chỉ (để trống nếu chưa xác định)
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  value={form.credits ?? ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credits:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            {textFields.map(([key, label]) => (
              <label key={key}>
                {key === "name" ? <RequiredLabel>{label}</RequiredLabel> : label}
                <textarea
                  rows={key === "prerequisite" || key === "prior" ? 4 : 2}
                  required={key === "name"}
                  maxLength={
                    ["code", "name", "type"].includes(key)
                      ? key === "code"
                        ? 100
                        : 500
                      : 12000
                  }
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </label>
            ))}
            <div className="pm-edit-grid">
              {hours.map(([key, label]) => (
                <label key={key}>
                  Giờ {label.toLowerCase()}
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
                          [key]:
                            e.target.value === ""
                              ? null
                              : Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="pm-muted">
              Dùng Cập nhật KHĐT từ Excel để thay toàn bộ cấu trúc hoặc các nhóm môn.
            </p>
          </>
        ) : (
          <>
            <dl className="pm-detail-fields">
              <div>
                <dt>Phân bổ</dt>
                <dd>
                  Năm {item.studyYear} · Học kỳ {item.semester} ·{" "}
                  {item.termCode}
                </dd>
              </div>
              <div>
                <dt>Tín chỉ</dt>
                <dd>{item.credits ?? "Chưa xác định"}</dd>
              </div>
              <div>
                <dt>Nhóm môn</dt>
                <dd>
                  {plan.data.sections.find((s) => s.id === item.sectionId)
                    ?.label ?? "Không thuộc nhóm riêng"}
                </dd>
              </div>
              {hours.map(([key, label]) => (
                <div key={key}>
                  <dt>Giờ {label.toLowerCase()}</dt>
                  <dd>{item.hours[key] ?? "Chưa ghi"}</dd>
                </div>
              ))}
            </dl>
            {textFields.map(([key, label]) => (
              <section key={key}>
                <h3>{label}</h3>
                {key === "code" && item.realCode ? (
                  <p className="pm-prewrap">
                    {item.realCode}
                    <small className="cm-file-code">Mã trong tệp KHĐT: {item.code}</small>
                  </p>
                ) : (
                  <p className="pm-prewrap">{item[key] || "Chưa ghi"}</p>
                )}
              </section>
            ))}
            <details>
              <summary>
                Đối chiếu ô nguồn · {item.sourceSheet}, dòng {item.sourceRow}
              </summary>
              <dl className="pm-source">
                {Object.entries(item.sourceCells).map(([key, val]) => (
                  <div key={key}>
                    <dt>
                      {key}
                      {item.sourceRow}
                    </dt>
                    <dd className="pm-prewrap">{val || "Ô trống"}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        )}
        {error && (
          <p className="admin-error pm-prewrap" role="alert">
            {error}
          </p>
        )}
        <div className="cm-actions cm-dialog-actions">
          <button
            type="button"
            className="am-outline"
            disabled={busy}
            onClick={() => {
              if (editing) {
                setForm(item);
                setEditing(false);
                setError("");
              } else {
                onClose();
              }
            }}
          >
            <Icon name="close" /> {editing ? "Hủy" : "Đóng"}
          </button>
          {canManage && (editing ? (
            <button
              key="save-allocation"
              type="submit"
              className="am-primary"
              disabled={busy}
            >
              <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu phân bổ"}
            </button>
          ) : (
            <button
              key="edit-allocation"
              type="button"
              className="am-primary"
              onClick={(event) => {
                event.preventDefault();
                setEditing(true);
              }}
            >
              <Icon name="edit" /> Chỉnh sửa phân bổ
            </button>
          ))}
        </div>
      </CheckedForm>
    </Modal>
  );
}

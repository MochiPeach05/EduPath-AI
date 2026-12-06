import { useState } from "react";
import { ActionMenu, Modal, Pagination, Status, useData } from "../common/admin-ui";
import { Icon, RequiredLabel } from "../common/admin-account-shared";
import { careerRequest, type ManagedCareerSkill } from "./career-types";
import { useLiveFilters } from "../../shared/use-live-filters";
import "../curricula/curricula.css";
import "./careers.css";
import { CheckedForm, DescriptionField } from "../common/CheckedForm";
import { DESCRIPTION_MAX_WORDS } from "../common/form-checks";
import { sortRows, useTableSort, type SortRule } from "../common/table-sort";

const endpoint = "/api/admin/careers/skills";
// The columns the list sorts by (table-sort.tsx).
const skillSort: Record<string, SortRule<ManagedCareerSkill>> = { name: { value: skill => skill.name }, description: { value: skill => skill.description } };

export default function CareerSkillsManagement({ canManage }: { canManage: boolean }) {
  const [revision, setRevision] = useState(0);
  const { draft, setDraft, filters, page, setPage } = useLiveFilters({ q: "" });
  const { sort, sortHeader } = useTableSort(() => setPage(1));
  const remote = useData<{ items: ManagedCareerSkill[] }>(`${endpoint}?${new URLSearchParams(filters)}`, revision);
  const [selected, setSelected] = useState<ManagedCareerSkill | null>(null);
  const [mode, setMode] = useState<"detail" | "edit" | "delete" | null>(null);
  const close = () => { setMode(null); setSelected(null); };
  const saved = () => { close(); setRevision(value => value + 1); };
  const add = () => { setSelected(null); setMode("edit"); };
  return <section className="cm-workspace career-workspace">
    <section className="cm-panel">
      <div className="career-list-heading">
        <div>
          <h2>Kỹ năng dùng chung{remote.data && <span className="am-count">{remote.data.items.length}</span>}</h2>
          <p>Quản lý kỹ năng dùng chung với các vị trí nghề nghiệp và mục Quản lý năng lực.</p>
        </div>
        {canManage && <button className="am-primary" onClick={add}><Icon name="plus" /> Thêm kỹ năng</button>}
      </div>
      <div className="cm-filters career-catalog-filters">
        <label className="cm-search">Tìm kỹ năng<input type="search" value={draft.q} maxLength={200} placeholder="Tên hoặc mô tả kỹ năng…" onChange={event => setDraft({ q: event.target.value })} /></label>
      </div>
      <Status {...remote} />
      {remote.data && <>
        <div className="cm-table-scroll"><table className="cm-table career-catalog-table">
          <thead><tr>{sortHeader("STT", "stt", "cm-stt")}{sortHeader("Tên kỹ năng", "name")}{sortHeader("Mô tả", "description")}<th>Thao tác</th></tr></thead>
          <tbody>{sortRows(remote.data.items, skillSort, sort).slice((page - 1) * 10, page * 10).map(({ row: skill, stt }) => <tr key={skill.id}>
            <td className="cm-stt">{stt}</td>
            <td><strong>{skill.name}</strong></td>
            <td><div className="career-clip" title={skill.description || undefined}>{skill.description || <span className="career-empty">Chưa bổ sung</span>}</div></td>
            <td><ActionMenu label={`Thao tác với kỹ năng ${skill.name}`} items={[
              { key: "detail", icon: "eye", label: "Xem chi tiết", onSelect: () => { setSelected(skill); setMode("detail"); } },
              ...(canManage ? [
                { key: "edit", icon: "edit", label: "Chỉnh sửa kỹ năng", onSelect: () => { setSelected(skill); setMode("edit"); } },
                { key: "delete", icon: "trash", label: "Xóa kỹ năng", danger: true, onSelect: () => { setSelected(skill); setMode("delete"); } },
              ] : []),
            ]} /></td>
          </tr>)}</tbody>
        </table></div>
        {!remote.data.items.length && <p className="am-empty">Không có kỹ năng phù hợp.</p>}
        <Pagination total={remote.data.items.length} page={page} setPage={setPage} />
      </>}
    </section>
    {mode === "detail" && selected && <Modal title="Chi tiết kỹ năng" onClose={close}>
      <div className="cm-dialog-body cm-form career-detail">
        <dl><div><dt>Tên kỹ năng</dt><dd>{selected.name}</dd></div><div><dt>Mô tả</dt><dd className="career-description">{selected.description || "Chưa bổ sung mô tả."}</dd></div></dl>
        <div className="cm-actions cm-dialog-actions">
          <button className="am-outline" onClick={close}><Icon name="close" /> Đóng</button>
          {canManage && <button className="am-primary" onClick={() => setMode("edit")}><Icon name="edit" /> Chỉnh sửa kỹ năng</button>}
        </div>
      </div>
    </Modal>}
    {canManage && mode === "edit" && <SkillEditor current={selected} close={close} saved={saved} />}
    {canManage && mode === "delete" && selected && <SkillDelete current={selected} close={close} saved={saved} />}
  </section>;
}

type SkillForm = { name: string; description: string };
/** A skill name as the API saves and compares it: one Unicode form, runs of spaces made one, no spaces at the ends. */
export const skillName = (value: string) => value.normalize("NFC").replace(/\s+/gu, " ").trim();
/** What Lưu kỹ năng sends (" api " is sent as "api", so it meets the existing "API" as a duplicate). */
export const skillPayload = (form: SkillForm): SkillForm => ({ name: skillName(form.name), description: form.description.trim() });
/** Whether saving changes anything: always for a new skill; for an edit, only when the name or the description sent differs. */
export function skillChanged(current: SkillForm | null, form: SkillForm): boolean {
  if (!current) return true;
  const next = skillPayload(form);
  return next.name !== skillName(current.name) || next.description !== current.description.trim();
}

export function SkillEditor({ current, close, saved }: { current: ManagedCareerSkill | null; close: () => void; saved: () => void }) {
  const [form, setForm] = useState({ name: current?.name ?? "", description: current?.description ?? "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  // Sửa then Lưu without a change sends nothing: Lưu kỹ năng waits for a change (2026-11-04 QA).
  const changed = skillChanged(current, form);
  return <Modal title={current ? "Chỉnh sửa kỹ năng" : "Thêm kỹ năng"} onClose={close} busy={busy}>
    <CheckedForm className="cm-dialog-body cm-form" onSubmit={async event => {
      event.preventDefault();
      if (!changed) return;
      setBusy(true); setError("");
      try {
        await careerRequest(current ? `${endpoint}/${current.id}` : endpoint, {
          method: current ? "PATCH" : "POST", headers: { "Content-Type": "application/json", ...(current ? { "x-version": current.version } : {}) },
          body: JSON.stringify(skillPayload(form)),
        }); saved();
      } catch (failure) { setError((failure as Error).message); }
      finally { setBusy(false); }
    }}>
      <fieldset className="cm-fields" disabled={busy}>
        <label><RequiredLabel>Tên kỹ năng</RequiredLabel><input required maxLength={100} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Ví dụ: SQL, Docker, Phân tích dữ liệu" /></label>
        <DescriptionField label="Mô tả" maxWords={DESCRIPTION_MAX_WORDS} rows={4} maxLength={2000} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} />
        {current && <p>Đổi tên kỹ năng sẽ cập nhật tên trong mục Vị trí nghề nghiệp và mục Quản lý năng lực; các liên kết vẫn được giữ nguyên.</p>}
      </fieldset>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="cm-actions cm-dialog-actions">
        <button type="button" className="am-outline" disabled={busy} onClick={close}><Icon name="close" /> Hủy</button>
        <button className="am-primary" disabled={busy || !changed} title={changed ? undefined : "Chưa có thay đổi để lưu"}><Icon name="save" /> {busy ? "Đang lưu…" : "Lưu kỹ năng"}</button>
      </div>
    </CheckedForm>
  </Modal>;
}

function SkillDelete({ current, close, saved }: { current: ManagedCareerSkill; close: () => void; saved: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const assessmentInUse = (current.assessmentCount ?? 0) > 0;
  const inUse = current.careerCount > 0 || assessmentInUse;
  return <Modal title="Xóa kỹ năng" onClose={close} busy={busy} size="sm">
    <div className="cm-dialog-body cm-form">
      <strong>{current.name}</strong>
      {current.careerCount > 0 && <p>Kỹ năng đang liên kết với {current.careerCount} vị trí nghề nghiệp. Vào mục Vị trí nghề nghiệp, mở menu Thao tác của từng vị trí → Tạo liên kết kỹ năng và xóa liên kết trước khi xóa.</p>}
      {assessmentInUse && <p>Kỹ năng đang được dùng trong mục Quản lý năng lực. Hãy xóa liên kết của kỹ năng khỏi các cấu hình kỹ năng môn học đang áp dụng và xóa cấu hình năng lực của kỹ năng trước khi xóa kỹ năng dùng chung. Lịch sử vẫn được giữ nguyên.</p>}
      {!inUse && <p>Kỹ năng sẽ được xóa khỏi danh sách lựa chọn.</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="cm-actions cm-dialog-actions">
        <button className="am-outline" disabled={busy} onClick={close}><Icon name="close" /> Hủy</button>
        <button className="am-primary am-delete" disabled={busy || inUse} onClick={async () => {
          setBusy(true); setError("");
          try {
            await careerRequest(`${endpoint}/${current.id}`, { method: "DELETE", headers: { "Content-Type": "application/json", "x-version": current.version }, body: JSON.stringify({ confirmed: true }) }); saved();
          } catch (failure) { setError((failure as Error).message); }
          finally { setBusy(false); }
        }}><Icon name="trash" /> {busy ? "Đang xóa…" : "Xác nhận xóa"}</button>
      </div>
    </div>
  </Modal>;
}

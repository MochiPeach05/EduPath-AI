import { useEffect, useRef, useState } from "react";
import { Icon } from "../common/admin-account-shared";
import { Modal } from "../common/admin-ui";
import { AI_COMPUTING_MESSAGE } from "./competency-ai";
import {
  competencyDate, competencyRequest, SYLLABUS_API, SYLLABUS_MAX_BYTES, syllabusErrorTexts, syllabusFileUrl, syllabusKind, syllabusStateLabels,
  type CompetencyCourse, type SyllabusBatch, type SyllabusDetail, type SyllabusSummary, type SyllabusUploadItem,
} from "./competency-types";

/*
 * Đề cương chi tiết in "Cấu hình kỹ năng môn học" (AD-SYL-01…07, user 2026-12-03): import one course's or many courses' Word
 * (.docx) or PDF syllabi (70–80 files at once), preview which course each file goes to before saving (AD-SYL-03), the
 * "Đề cương chi tiết" link of each course (AD-SYL-05) and what the AI read and applied. The AI reads the learning outcomes,
 * adds the skills Cấu hình năng lực lacks (one shared name each) and sets the course's skills and weights at once.
 */

const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("vi-VN")} KB`);
const count = (value: number) => value.toLocaleString("vi-VN");

/** The state line of a syllabus: what the AI is doing or did. */
export function syllabusStateText(syllabus: Pick<SyllabusSummary, "state" | "errorCode">, applied?: SyllabusDetail["applied"]): string {
  if (syllabus.state === "failed") return `${syllabusStateLabels.failed}${syllabus.errorCode ? `: ${syllabusErrorTexts[syllabus.errorCode] ?? syllabus.errorCode}` : ""}`;
  if (syllabus.state === "done" && applied?.status === "empty") return "AI không thấy kỹ năng phù hợp trong danh mục; giữ cấu hình cũ";
  return syllabusStateLabels[syllabus.state];
}

/** The "Đề cương chi tiết" cell of a course row: the download link (not hidden in the row menu), the file and its state. */
export function SyllabusCell({ course }: { course: CompetencyCourse }) {
  const syllabus = course.syllabus;
  if (!syllabus) return <small className="comp-syllabus-none">Chưa có</small>;
  return <div className="comp-syllabus-cell">
    <a className="comp-syllabus-link" href={syllabusFileUrl(course.id)} download={syllabus.filename} title={`Tải về ${syllabus.filename}`}
      aria-label={`Tải đề cương chi tiết ${course.code} · ${course.name} (${syllabus.filename})`}><Icon name="download" /> Tải về</a>
    <small>{syllabusKind(syllabus.contentType)} · {sizeText(syllabus.fileSize)} · {competencyDate(syllabus.importedAt)}</small>
    <small className={`comp-syllabus-state comp-syllabus-${syllabus.state}`}>{syllabusStateText(syllabus)}</small>
  </div>;
}

const STATUS_TONES: Record<SyllabusUploadItem["status"], "ok" | "warn" | "bad"> = {
  ready: "ok", unreadable: "warn", not_found: "bad", ambiguous: "bad", mismatch: "bad", duplicate: "bad", unsupported: "bad", too_large: "bad", broken: "bad",
};
const statusLabel = (item: SyllabusUploadItem) => (item.status === "ready" ? (item.replaces ? "Sẽ thay" : "Sẽ lưu") : item.status === "unreadable" && item.saveable ? "Lưu file, không phân tích" : "Không lưu");
/** A file refused before it is sent: too large, or the upload failed. */
const localItem = (file: File, seq: number, status: "too_large" | "broken", message: string): SyllabusUploadItem => ({
  id: `local-${seq}`, seq, filename: file.name, size: file.size, kind: null, code: null, codeSource: null, detectedName: null, status, message, saveable: false, replaces: false, course: null,
});
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (digit) => (Number(digit) ^ (Math.random() * 16 >> (Number(digit) / 4))).toString(16)));

type SavedResult = { saved: number; reading: number; unreadable: number; batch: SyllabusBatch | null };

/**
 * "Import đề cương chi tiết": choose files, each is read by the server one after the other (the code it gives, the course
 * it goes to), then the preview, then "Lưu N đề cương". `course`: the import of one course from its row (AD-SYL-04).
 */
export function SyllabusImportDialog({ course, close, saved }: { course?: CompetencyCourse; close: () => void; saved: (result: SavedResult) => void }) {
  const [uploadId] = useState(newId);
  const [items, setItems] = useState<SyllabusUploadItem[]>([]);
  const [phase, setPhase] = useState<"pick" | "reading" | "preview" | "saving" | "done">("pick");
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SavedResult | null>(null);
  const stopped = useRef(false);
  const sent = useRef(false);
  useEffect(() => () => { stopped.current = true; }, []);
  const busy = phase === "reading" || phase === "saving";
  const saveable = items.filter((item) => item.saveable);
  const replacing = saveable.filter((item) => item.replaces).length;

  async function read(files: File[]) {
    if (!files.length) return;
    setPhase("reading"); setError(""); setTotal(files.length);
    const done: SyllabusUploadItem[] = [];
    for (const [index, file] of files.entries()) {
      if (stopped.current) return;
      const seq = index + 1;
      if (file.size > SYLLABUS_MAX_BYTES) done.push(localItem(file, seq, "too_large", "File lớn hơn 10 MB."));
      else {
        const query = new URLSearchParams({ upload: uploadId, seq: String(seq), ...(course ? { course: course.id } : {}) });
        try {
          sent.current = true;
          const answer = await competencyRequest<{ item: SyllabusUploadItem }>(`${SYLLABUS_API}/uploads?${query}`,
            { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) }, body: file });
          done.push(answer.item);
        } catch (failure) {
          done.push(localItem(file, seq, "broken", `Không đọc được file: ${(failure as Error).message}`));
        }
      }
      setItems([...done]);
    }
    setPhase("preview");
  }

  async function save() {
    if (busy || !saveable.length) return;
    setPhase("saving"); setError("");
    try {
      const answer = await competencyRequest<SavedResult>(`${SYLLABUS_API}/uploads/${uploadId}/confirm`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      sent.current = false;
      setResult(answer); setPhase("done");
      saved(answer);
    } catch (failure) { setError((failure as Error).message); setPhase("preview"); }
  }

  function cancel() {
    if (busy) { stopped.current = true; }
    // The preview the server kept is dropped (it is deleted after a day anyway).
    if (sent.current && phase !== "done") void competencyRequest(`${SYLLABUS_API}/uploads/${uploadId}`, { method: "DELETE" }).catch(() => undefined);
    close();
  }

  const title = course ? `Import đề cương chi tiết · ${course.code}` : "Import đề cương chi tiết";
  return <Modal title={title} onClose={cancel} busy={phase === "saving"}>
    <div className="cm-dialog-body comp-syllabus-dialog">
      {phase === "pick" && <>
        <p className="comp-hint">{course
          ? <>Chọn file đề cương chi tiết của môn <strong>{course.code} · {course.name}</strong>. Đề cương dùng chung cho mọi khóa có môn này ({course.cohorts.join(", ")}); import lại khi kỹ năng trong đề cương thay đổi.</>
          : <>Chọn một hoặc nhiều file đề cương chi tiết (có thể chọn 70–80 file một lần). Hệ thống đọc mã học phần trong từng file để gắn với môn học; môn cùng mã và tên dùng chung một đề cương cho mọi khóa.</>}</p>
        <label className="comp-syllabus-drop"><Icon name="upload" /><strong>Chọn file Word (.docx) hoặc PDF</strong><small>Tối đa 10 MB mỗi file. Trước khi lưu sẽ có bảng xem trước.</small>
          <input type="file" accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple={!course}
            onChange={(event) => void read([...(event.target.files ?? [])])} /></label>
        <p className="comp-hint">Sau khi lưu, AI đọc phần chuẩn đầu ra (kiến thức, kỹ năng, thái độ) của đề cương, thêm vào Cấu hình năng lực những kỹ năng còn thiếu rồi cập nhật kỹ năng và trọng số của môn. Cấu hình cũ vẫn nằm trong lịch sử của môn.</p>
      </>}
      {phase !== "pick" && phase !== "done" && <>
        {phase === "reading" && <p className="comp-syllabus-progress" role="status">Đang đọc {count(items.length)}/{count(total)} file…</p>}
        {phase !== "reading" && <p className="comp-syllabus-progress" role="status">Lưu được <strong>{count(saveable.length)}</strong> đề cương{replacing ? ` (${count(replacing)} môn thay đề cương cũ)` : ""} · {count(items.length - saveable.length)} file không lưu được.</p>}
        <div className="cm-table-scroll" tabIndex={0} role="region" aria-label="Xem trước đề cương chi tiết"><table className="cm-table comp-syllabus-preview">
          <thead><tr><th className="cm-stt">STT</th><th>File</th><th>Mã môn đọc được</th><th>Môn học</th><th>Kết quả</th></tr></thead>
          <tbody>{items.map((item) => <tr key={item.id}>
            <td className="cm-stt">{item.seq}</td>
            <td><span className="comp-syllabus-file">{item.filename}</span><small>{item.kind === "pdf" ? "PDF" : item.kind === "docx" ? "Word" : "Không rõ"} · {sizeText(item.size)}</small></td>
            <td>{item.code ?? "—"}{item.code && item.codeSource === "file_name" && <small>lấy từ tên file</small>}</td>
            <td>{item.course ? <><strong>{item.course.code}</strong> {item.course.name}<small>{item.course.cohorts.join(", ")}</small></> : "—"}</td>
            <td><span className={`comp-syllabus-badge comp-syllabus-${STATUS_TONES[item.status]}`}>{statusLabel(item)}</span><small>{item.message}</small></td>
          </tr>)}</tbody>
        </table></div>
      </>}
      {phase === "done" && result && <div className="comp-syllabus-saved" role="status">
        <p><strong>Đã lưu {count(result.saved)} đề cương chi tiết.</strong>{result.unreadable ? ` ${count(result.unreadable)} file không đọc được nội dung nên chỉ lưu để tải về.` : ""}</p>
        {result.reading > 0 && <p className="comp-hint">AI đang đọc {count(result.reading)} đề cương rồi cập nhật kỹ năng của các môn. {AI_COMPUTING_MESSAGE}</p>}
      </div>}
      {error && <p className="admin-error cm-prewrap" role="alert">{error}</p>}
      <div className="cm-actions cm-dialog-actions">
        <button type="button" className="am-outline" disabled={phase === "saving"} onClick={cancel}><Icon name="close" /> {phase === "done" ? "Đóng" : "Hủy"}</button>
        <div className="cm-dialog-actions-main">
          {phase !== "pick" && phase !== "done" && <button type="button" className="am-primary" disabled={busy || !saveable.length} onClick={() => void save()}>
            <Icon name="save" /> {phase === "saving" ? "Đang lưu…" : `Lưu ${count(saveable.length)} đề cương`}</button>}
        </div>
      </div>
    </div>
  </Modal>;
}

/** How far the newest import is, in words. */
export function batchText(batch: SyllabusBatch): string {
  const analysed = batch.total - batch.unreadable - batch.stored;
  if (batch.phase === "reading") return `AI đang đọc chuẩn đầu ra: xong ${count(analysed - batch.reading)}/${count(analysed)} đề cương.`;
  if (batch.phase === "catalog") return "AI đang đối chiếu kỹ năng của các đề cương với Cấu hình năng lực để thêm kỹ năng còn thiếu.";
  if (batch.phase === "linking") return `AI đang cập nhật kỹ năng: xong ${count(batch.done + batch.failed)}/${count(batch.done + batch.failed + batch.linking)} môn.`;
  const parts = [`${count(batch.done)} môn đã cập nhật kỹ năng`];
  if (batch.failed) parts.push(`${count(batch.failed)} môn AI chưa xử lý được`);
  if (batch.unreadable) parts.push(`${count(batch.unreadable)} file không đọc được nội dung`);
  if (batch.stored) parts.push(`${count(batch.stored)} file chưa phân tích`);
  return `${parts.join(", ")}.${batch.addedSkills.length ? ` Đã thêm ${count(batch.addedSkills.length)} kỹ năng vào Cấu hình năng lực: ${batch.addedSkills.join(", ")}.` : " Không cần thêm kỹ năng mới."}`;
}

/**
 * The "Đề cương chi tiết" panel above the course list: the import button and the newest import's AI progress, asked again
 * every few seconds while the AI works; the list is reloaded when it ends.
 */
export function SyllabusPanel({ canManage, revision, onSaved }: { canManage: boolean; revision: number; onSaved: () => void }) {
  const [batch, setBatch] = useState<SyllabusBatch | null>(null);
  const [importing, setImporting] = useState(false);
  const [tick, setTick] = useState(0);
  const finished = useRef<string | null>(null);
  // The latest onSaved, without asking again whenever the parent renders a new function.
  const reload = useRef(onSaved);
  reload.current = onSaved;
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void competencyRequest<{ batch: SyllabusBatch | null }>(`${SYLLABUS_API}/batches/latest`).then((answer) => {
      if (!live) return;
      setBatch(answer.batch);
      const running = answer.batch && answer.batch.phase !== "done";
      if (running) timer = setTimeout(() => setTick((value) => value + 1), 5000);
      // A run that ends while the page is open: the course list shows its skills.
      if (answer.batch && !running && finished.current === answer.batch.id) { finished.current = null; reload.current(); }
      if (running) finished.current = answer.batch!.id;
    }).catch(() => undefined);
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [revision, tick]);
  return <section className="cm-panel comp-syllabus-panel" aria-labelledby="comp-syllabus-title">
    <div className="comp-syllabus-head">
      <div><h3 id="comp-syllabus-title">Đề cương chi tiết</h3>
        <p className="comp-hint">Import file Word hoặc PDF đề cương chi tiết của một hay nhiều môn. AI đọc chuẩn đầu ra để cập nhật kỹ năng và trọng số của môn; tải lại file ở cột Đề cương chi tiết.</p></div>
      {canManage && <button type="button" className="am-primary" onClick={() => setImporting(true)}><Icon name="upload" /> Import đề cương chi tiết</button>}
    </div>
    {batch && <p className={`comp-syllabus-batch${batch.phase === "done" ? "" : " is-running"}`} role="status">
      <strong>Lượt import lúc {competencyDate(batch.createdAt)}{batch.createdBy ? ` (${batch.createdBy})` : ""}:</strong> {batchText(batch)}
      {batch.phase !== "done" && <span className="comp-hint"> {AI_COMPUTING_MESSAGE}</span>}</p>}
    {importing && <SyllabusImportDialog close={() => setImporting(false)} saved={(result) => { setBatch(result.batch); setTick((value) => value + 1); onSaved(); }} />}
  </section>;
}

/** "Xem chi tiết học phần": the course's syllabus, what the AI read from it and what it applied. */
export function SyllabusSection({ courseId, syllabus }: { courseId: string; syllabus: SyllabusDetail | null | undefined }) {
  if (!syllabus) return <section className="comp-syllabus-section"><h3>Đề cương chi tiết</h3><p className="comp-hint">Môn học chưa có đề cương chi tiết.</p></section>;
  const outcomes = syllabus.outcomes;
  return <section className="comp-syllabus-section" aria-label="Đề cương chi tiết">
    <h3>Đề cương chi tiết</h3>
    <p className="comp-syllabus-meta"><a className="comp-syllabus-link" href={syllabusFileUrl(courseId)} download={syllabus.filename}><Icon name="download" /> {syllabus.filename}</a>
      <small>{syllabusKind(syllabus.contentType)} · {sizeText(syllabus.fileSize)} · import lúc {competencyDate(syllabus.importedAt)}{syllabus.importedBy ? ` bởi ${syllabus.importedBy}` : ""}
        {syllabus.detectedCode ? ` · mã ${syllabus.detectedCode}${syllabus.codeSource === "file_name" ? " (lấy từ tên file)" : ""}` : ""}</small>
      <small className={`comp-syllabus-state comp-syllabus-${syllabus.state}`}>{syllabusStateText(syllabus, syllabus.applied)}</small></p>
    {outcomes && <div className="comp-syllabus-outcomes">
      <h4>Chuẩn đầu ra kỹ năng (AI trích từ đề cương)</h4>
      {outcomes.skills.length ? <ul>{outcomes.skills.map((item, index) => <li key={index}>{item.code && <strong>{item.code}: </strong>}{item.text}</li>)}</ul> : <p className="comp-hint">Không có.</p>}
      {outcomes.knowledge.length > 0 && <details><summary>Chuẩn đầu ra kiến thức ({count(outcomes.knowledge.length)})</summary><ul>{outcomes.knowledge.map((item, index) => <li key={index}>{item.code && <strong>{item.code}: </strong>}{item.text}</li>)}</ul></details>}
      {outcomes.attitudes.length > 0 && <details><summary>Chuẩn đầu ra thái độ ({count(outcomes.attitudes.length)})</summary><ul>{outcomes.attitudes.map((item, index) => <li key={index}>{item.code && <strong>{item.code}: </strong>}{item.text}</li>)}</ul></details>}
    </div>}
    {syllabus.applied?.status === "applied" && syllabus.applied.items.length > 0 && <>
      <h4>Kỹ năng AI cập nhật từ đề cương</h4>
      <div className="cm-table-scroll" tabIndex={0} role="region" aria-label="Kỹ năng AI cập nhật từ đề cương"><table className="cm-table">
        <thead><tr><th>Kỹ năng</th><th>Trọng số</th><th>Căn cứ trong đề cương</th></tr></thead>
        <tbody>{syllabus.applied.items.map((item) => <tr key={item.skillName}><td>{item.skillName}</td><td>{item.percent.toLocaleString("vi-VN")}%</td><td>{item.reason || "—"}</td></tr>)}</tbody>
      </table></div>
      <p className="comp-hint">Trọng số đang áp dụng của môn có thể khác nếu sau đó đã chỉnh sửa tay.</p>
    </>}
    {syllabus.addedSkills.length > 0 && <p className="comp-syllabus-added"><strong>Kỹ năng mới thêm vào Cấu hình năng lực từ đề cương:</strong> {syllabus.addedSkills.map((skill) => `${skill.name}${skill.groupName ? ` (${skill.groupName})` : ""}`).join(", ")}.</p>}
  </section>;
}

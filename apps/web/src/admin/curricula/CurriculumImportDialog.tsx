// Import khung CTĐT / Cập nhật CTĐT từ Excel: choose the workbook, preview it, save.
import { useEffect, useRef, useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { termLabel } from "../../student/curriculum/student-curriculum-types";
import type { CurriculumData, CurriculumDetail } from "./curriculum-types";
import { sortRows, useTableSort } from "../common/table-sort";
import { courseSort, endpoint, request } from "./curriculum-admin";
import { Summary, WarningList } from "./CurriculumSummary";

const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function ImportDialog({
  current,
  onClose,
  onSaved,
}: {
  current?: CurriculumDetail;
  onClose: () => void;
  onSaved: (data: CurriculumDetail) => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<CurriculumData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const generation = useRef(0);
  const errorSummary = useRef<HTMLParagraphElement>(null);
  const { sort, sortHeader } = useTableSort();
  useEffect(() => {
    if (error) errorSummary.current?.focus();
  }, [error]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  async function inspect(selected: File | null) {
    const own = ++generation.current;
    setFile(selected);
    setPreview(null);
    setConfirmed(false);
    setError("");
    if (!selected) return;
    if (!/\.xlsx$/i.test(selected.name) || selected.size > 5 * 1024 * 1024) {
      setError("Chọn tệp .xlsx không quá 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const result = await request<{ data: CurriculumData }>(
        `${endpoint}/preview`,
        { method: "POST", headers: { "Content-Type": mime }, body: selected },
      );
      if (own === generation.current) setPreview(result.data);
    } catch (e) {
      if (own === generation.current) setError((e as Error).message);
    } finally {
      if (own === generation.current) setBusy(false);
    }
  }
  async function save() {
    if (!file || !preview) return;
    setBusy(true);
    setError("");
    try {
      onSaved(
        await request<CurriculumDetail>(
          current ? `${endpoint}/${current.id}/import` : endpoint,
          {
            method: current ? "PUT" : "POST",
            headers: {
              "Content-Type": mime,
              "x-filename": encodeURIComponent(file.name),
              "x-confirm-warnings": String(confirmed),
              ...(current ? { "x-version": current.token } : {}),
            },
            body: file,
          },
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        current
          ? `Cập nhật CTĐT ${current.data.cohortCode} từ Excel`
          : "Import khung chương trình đào tạo"
      }
      onClose={onClose}
      busy={busy}
    >
      <div className="cm-dialog-body">
        <p>1. Chọn tệp Excel → 2. Xem trước và rà soát → 3. Lưu vào hệ thống</p>
        <label className="cm-upload">
          Khung CTĐT (.xlsx · tối đa 5 MB)
          <input
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
              setConfirmed(false);
              setError("");
            }}
          />
        </label>
        <p className="cm-help">
          Dùng mẫu Khoa gồm mã và tên học phần, tín chỉ, BB/TC, tiên quyết, học
          trước, khối kiến thức, chuyên ngành, học kỳ và năm học.
        </p>
        {busy && <p role="status">Đang xử lý khung CTĐT…</p>}
        {error && (
          <p
            ref={errorSummary}
            tabIndex={-1}
            role="alert"
            className="admin-error cm-prewrap"
          >
            {error}
          </p>
        )}
        {preview && (
          <>
            <h3>{preview.name}</h3>
            <Summary data={preview} />
            <WarningList data={preview} />
            <details>
              <summary>Xem trước danh sách học phần</summary>
              <div className="cm-table-scroll">
                <table className="cm-table">
                  <thead>
                    <tr>
                      {sortHeader("STT", "stt", "cm-stt")}
                      {sortHeader("Mã", "code")}
                      {sortHeader("Học phần", "name")}
                      {sortHeader("Tín chỉ", "credits")}
                      {sortHeader("Loại", "type")}
                      {sortHeader("Năm · HK", "term")}
                    </tr>
                  </thead>
                  <tbody>
                    {sortRows(preview.courses, courseSort, sort).map(({ row: c, stt }) => (
                      <tr key={`${c.code}-${c.position}-${c.sourceRow}`}>
                        <td className="cm-stt">{stt}</td>
                        <td>{c.code}</td>
                        <td>{c.name}</td>
                        <td>{c.credits}</td>
                        <td>{c.type || "—"}</td>
                        <td className="cm-term">
                          {termLabel(c.studyYear, c.semester)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            {!!preview.warnings.length && (
              <label className="cm-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                Tôi đã xem các cảnh báo và đồng ý lưu khung cùng các mục cần rà
                soát.
              </label>
            )}
            {current && (
              <p>
                Thao tác này sẽ tạo phiên bản mới cho toàn bộ khung. Phiên bản hiện tại
                v{current.version} được giữ trong lịch sử.
              </p>
            )}
          </>
        )}
        {!preview && (
          <div className="cm-actions cm-dialog-actions">
            <button type="button" className="am-outline" disabled={busy} onClick={onClose}>
              <Icon name="close" /> Hủy
            </button>
            <button type="button" className="am-primary" disabled={!file || busy} onClick={() => void inspect(file)}>
              <Icon name="eye" /> {busy ? "Đang xử lý…" : "Xem trước"}
            </button>
          </div>
        )}
        {preview && (
          <div className="cm-actions cm-dialog-actions">
            <button className="am-outline" disabled={busy} onClick={onClose}>
              <Icon name="close" /> Hủy
            </button>
            <button
              className="am-primary"
              disabled={
                busy || !preview || (!!preview.warnings.length && !confirmed)
              }
              onClick={() => void save()}
            >
              <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu khung CTĐT"}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

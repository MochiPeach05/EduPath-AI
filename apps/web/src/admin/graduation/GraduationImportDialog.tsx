// The dialog that imports graduation standards from an Excel or ZIP file, or updates one standard from a new file.

import { useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { GraduationDetail, GraduationPreview } from "./graduation-types";
import { importFileProblem } from "../common/import-file";
import { endpoint, importTypes, request } from "./graduation-api";
import { Conditions, DataSummary, WarningList } from "./GraduationStandardParts";

export function ImportDialog({
  close,
  saved,
  current,
}: {
  close: () => void;
  saved: () => void;
  current?: GraduationDetail;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<GraduationPreview | null>(null),
    [selected, setSelected] = useState<number[]>([]),
    [inspect, setInspect] = useState<number | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const headers = () => ({
    "Content-Type": "application/octet-stream",
    "x-filename": encodeURIComponent(file!.name),
  });
  async function read() {
    if (!file) return;
    const problem = importFileProblem(file, importTypes);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      const p = await request<GraduationPreview>(`${endpoint}/preview`, {
        method: "POST",
        headers: headers(),
        body: file,
      });
      setPreview(p);
      setSelected([]);
      setInspect(p.items[0]?.index ?? null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!file || !preview) return;
    setBusy(true);
    setError("");
    try {
      await request(
        current ? `${endpoint}/${current.id}/replace` : `${endpoint}/import`,
        {
          method: "POST",
          headers: {
            ...headers(),
            "x-preview": preview.fingerprint,
            ...(current
              ? { "x-version": current.token, "x-sheet": String(selected[0]) }
              : { "x-selection": JSON.stringify(selected) }),
          },
          body: file,
        },
      );
      saved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const chosen = preview?.items.find((p) => p.index === inspect);
  return (
    <Modal
      title={
        current
          ? "Cập nhật tiêu chuẩn từ Excel"
          : "Import tiêu chuẩn xét tốt nghiệp"
      }
      onClose={close}
      busy={busy}
    >
      <div className="cm-dialog-body cm-form">
        <p>1. Chọn tệp Excel → 2. Xem trước và rà soát → 3. Lưu vào hệ thống</p>
        <p>
          Chọn tệp Excel (.xls, .xlsx) hoặc ZIP, tối đa 5 MB.
        </p>
        <label className="cm-upload">
          Biểu mẫu
          <input
            type="file"
            accept=".xls,.xlsx,.zip"
            disabled={busy}
            onChange={(e) => {
              // A file the server would refuse (another type, empty, over 5 MB) is not kept, so nothing is sent.
              const picked = e.target.files?.[0] ?? null;
              const problem = picked ? importFileProblem(picked, importTypes) : "";
              if (problem) e.target.value = "";
              setFile(problem ? null : picked);
              setPreview(null);
              setSelected([]);
              setError(problem);
            }}
          />
        </label>
        {preview && (
          <>
            <p>
              Chọn{" "}
              {current
                ? "một trang tính có cùng mã tiêu chuẩn và khối lớp"
                : "các tiêu chuẩn cần lưu"}
              . Bản trùng mã/khối lớp cần chọn riêng hoặc cập nhật qua trang chi
              tiết.
            </p>
            <div className="grad-preview-list">
              {preview.items.map((item) => {
                const duplicate =
                  preview.items.filter((p) => p.key === item.key).length > 1;
                const allowed = current
                  ? item.data.standardCode === current.data.standardCode &&
                  item.data.classBlock === current.data.classBlock
                  : !item.existingId;
                return (
                  <div className="grad-preview-item" key={item.index}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(item.index)}
                        disabled={busy || !allowed}
                        onChange={(e) =>
                          setSelected(
                            current
                              ? e.target.checked
                                ? [item.index]
                                : []
                              : e.target.checked
                                ? [...selected, item.index]
                                : selected.filter((i) => i !== item.index),
                          )
                        }
                      />
                      <span>
                        <strong>{item.data.name}</strong>
                        <small>
                          {item.data.sourceWorkbook} · Trang tính{" "}
                          {item.data.sourceSheet}
                        </small>
                        {item.existingId && (
                          <small>Tiêu chuẩn đã tồn tại</small>
                        )}
                        {duplicate && (
                          <small>Có bản trùng mã/khối lớp trong tệp này</small>
                        )}
                      </span>
                    </label>
                    <button
                      className="am-outline"
                      disabled={busy}
                      onClick={() => setInspect(item.index)}
                    >
                      <Icon name="eye" /> Xem trước
                    </button>
                  </div>
                );
              })}
            </div>
            {chosen && (
              <div className="grad-preview-detail">
                <h3>{chosen.data.name}</h3>
                <DataSummary data={chosen.data} />
                <WarningList items={chosen.warnings} />
                <Conditions data={chosen.data} />
              </div>
            )}
          </>
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        {!preview && (
          <div className="cm-actions cm-dialog-actions">
            <button type="button" className="am-outline" disabled={busy} onClick={close}>
              <Icon name="close" /> Hủy
            </button>
            <button type="button" className="am-primary" disabled={!file || busy} onClick={() => void read()}>
              <Icon name="eye" /> {busy ? "Đang xử lý…" : "Đọc và xem trước"}
            </button>
          </div>
        )}
        {preview && (
          <div className="cm-actions cm-dialog-actions">
            <button className="am-outline" disabled={busy} onClick={close}>
              <Icon name="close" /> Hủy
            </button>
            <button
              className="am-primary"
              disabled={busy || !preview || !selected.length}
              onClick={() => void save()}
            >
              <Icon name="save" /> {busy ? "Đang lưu…" : `Lưu ${selected.length} tiêu chuẩn`}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

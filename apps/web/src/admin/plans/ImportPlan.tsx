// Import kế hoạch / Cập nhật KHĐT từ Excel: choose the workbook, preview it, save.
import { useEffect, useRef, useState } from "react";
import { Modal } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { PlanData, PlanDetail } from "../../shared/plan-types";
import { endpoint, request } from "./plan-admin";
import { Summary, Warnings } from "./PlanSummary";
import { PlanStructure } from "./PlanStructure";

const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function ImportPlan({
  target,
  onClose,
  onSaved,
}: {
  target?: PlanDetail;
  onClose: () => void;
  onSaved: (p: PlanDetail) => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<{
      data: PlanData;
      previewHash: string;
    } | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  async function act(save: boolean) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 5 * 1024 * 1024 || !/\.xlsx$/i.test(file.name))
        throw new Error("Chọn tệp .xlsx tối đa 5 MB.");
      const result = await request<
        PlanDetail & { data: PlanData; previewHash: string }
      >(
        save
          ? target
            ? `${endpoint}/${target.id}/import`
            : endpoint
          : `${endpoint}/preview`,
        {
          method: save && target ? "PUT" : "POST",
          headers: {
            "Content-Type": mime,
            "x-filename": encodeURIComponent(file.name),
            "x-confirm-warnings": String(confirmed),
            "x-preview-hash": preview?.previewHash ?? "",
            ...(target ? { "x-version": target.token } : {}),
          },
          body: file,
        },
      );
      if (save) onSaved(result);
      else {
        setPreview(result);
        setConfirmed(false);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={target ? "Cập nhật KHĐT từ Excel" : "Import kế hoạch đào tạo"}
      busy={busy}
      onClose={onClose}
    >
      <div className="cm-dialog-body pm-import">
        <p>1. Chọn tệp Excel → 2. Xem trước và rà soát → 3. Lưu vào hệ thống</p>
        <p>
          Chọn kế hoạch hoàn chỉnh theo mẫu Khoa. Tên tệp bất kỳ; ngành và khóa
          được đọc từ nội dung.
        </p>
        {target && (
          <p>
            Thay toàn bộ phân bổ của {target.data.cohortCode}; bản hiện tại vẫn
            được giữ trong lịch sử.
          </p>
        )}
        <label className="cm-upload">
          Tệp kế hoạch (.xlsx, tối đa 5 MB)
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
        {error && (
          <p
            className="admin-error pm-prewrap"
            role="alert"
            tabIndex={-1}
            ref={errorRef}
          >
            {error}
          </p>
        )}
        {!preview && (
          <div className="cm-actions cm-dialog-actions">
            <button type="button" className="am-outline" disabled={busy} onClick={onClose}>
              <Icon name="close" /> Hủy
            </button>
            <button type="button" className="am-primary" disabled={!file || busy} onClick={() => void act(false)}>
              <Icon name="eye" /> {busy ? "Đang xử lý…" : "Xem trước"}
            </button>
          </div>
        )}
        {preview && (
          <>
            <h3>{preview.data.name}</h3>
            <Summary data={preview.data} />
            <Warnings data={preview.data} />
            <PlanStructure data={preview.data} />
            <label className="cm-check">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>
                Tôi đã rà soát dữ liệu và các cảnh báo, đồng ý lưu kế hoạch này.
              </span>
            </label>
            <div className="cm-actions cm-dialog-actions">
              <button className="am-outline" disabled={busy} onClick={onClose}>
                <Icon name="close" /> Hủy
              </button>
              <button
                className="am-primary"
                disabled={!confirmed || busy}
                onClick={() => void act(true)}
              >
                <Icon name="save" /> {busy ? "Đang lưu…" : "Lưu kế hoạch"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

// The detail page of one graduation standard: thresholds, condition groups, history and the dialogs that change it.

import { useState } from "react";
import { Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { GraduationDetail } from "./graduation-types";
import { SourceDownloadLink } from "../common/source-download";
import { formatVnDateTime } from "../../shared/display-format";
import { endpoint } from "./graduation-api";
import { Conditions, DataSummary, WarningList } from "./GraduationStandardParts";
import { ImportDialog } from "./GraduationImportDialog";
import { EditDialog } from "./GraduationEditDialog";
import { StatusDialog } from "./GraduationStatusDialog";

export function Standard({
  id,
  canManage,
  back,
}: {
  id: string;
  canManage: boolean;
  back: () => void;
}) {
  const [revision, setRevision] = useState(0),
    [version, setVersion] = useState(""),
    [dialog, setDialog] = useState<"edit" | "import" | "status" | null>(null),
    [group, setGroup] = useState<string | undefined>(),
    [course, setCourse] = useState<string | undefined>(),
    [tab, setTab] = useState<"conditions" | "history">("conditions");
  const remote = useData<GraduationDetail>(
    `${endpoint}/${id}${version ? "?revision=" + version : ""}`,
    revision,
  );
  const data = remote.data;
  const saved = () => {
    setDialog(null);
    setVersion("");
    setRevision((n) => n + 1);
  };
  const editable = canManage && data?.revisionId === data?.history[0]?.id;
  return (
    <section className="cm-workspace grad-workspace">
      <div className="cm-toolbar">
        <button className="am-outline" onClick={back}>
          <Icon name="back" /> Trở về danh sách
        </button>
      </div>
      <Status {...remote} />
      {data && (
        <>
          <section className="cm-intro cm-panel">
            <div className="cm-toolbar">
              <div>
                <p className="cm-eyebrow">
                  {data.data.cohortCode}
                </p>
                <h2>{data.data.name}</h2>
                <p><span className={`cm-tag ${data.isActive ? "cm-open" : ""}`}>{data.isActive ? "Đang mở" : "Đã khóa"}</span>{" "}<span>Phiên bản {data.version}</span></p>
              </div>
            </div>
            {editable && (
              <button
                    className="am-icon-btn cm-metadata-edit" title="Chỉnh sửa thông tin tiêu chuẩn" aria-label="Chỉnh sửa thông tin tiêu chuẩn"
                    onClick={() => {
                      setGroup(undefined);
                      setCourse(undefined);
                      setDialog("edit");
                    }}
                  >
                    <Icon name="edit" />
              </button>
            )}
            <DataSummary data={data.data} />
            {/* The source workbook is the Quản trị viên's (no CVHT row in the function list, 2026-11-04). */}
            {canManage && (
              <div className="cm-actions">
                <SourceDownloadLink
                  href={`${endpoint}/${id}/source/${data.revisionId}`}
                  fallbackName="tieu-chuan-goc.xlsx"
                  label="Tải xuống Excel tiêu chuẩn"
                />
                {editable && (
                  <>
                    <button
                      className="am-outline"
                      onClick={() => setDialog("import")}
                    >
                      <Icon name="upload" /> Cập nhật tiêu chuẩn từ Excel
                    </button>
                    <button
                      className="am-outline"
                      onClick={() => setDialog("status")}
                    >
                      <Icon name={data.isActive ? "lock" : "unlock"} />
                      {data.isActive ? "Khóa tiêu chuẩn" : "Mở khóa tiêu chuẩn"}
                    </button>
                  </>
                )}
              </div>
            )}
            <p className="cm-help">
              Nguồn: {data.data.sourceWorkbook} · Trang tính {data.data.sourceSheet}.
              {canManage && " Tệp tải xuống là tệp gốc, chưa bao gồm chỉnh sửa trực tiếp."}
            </p>
          </section>
          <section className="cm-panel">
            <div className="cm-tabs">
              <button
                aria-pressed={tab === "conditions"}
                onClick={() => setTab("conditions")}
              >
                <Icon name="shield" /> Điều kiện xét tốt nghiệp
              </button>
              <button
                aria-pressed={tab === "history"}
                onClick={() => setTab("history")}
              >
                <Icon name="clock" /> Lịch sử phiên bản
              </button>
            </div>
            <div className="cm-dialog-body">
              {tab === "conditions" ? (
                <>
                  <WarningList items={data.warnings} />
                  <Conditions
                    data={data.data}
                    editGroup={
                      editable
                        ? (g) => {
                          setGroup(g);
                          setCourse(undefined);
                          setDialog("edit");
                        }
                        : undefined
                    }
                    editCourse={
                      editable
                        ? (c) => {
                          setCourse(c);
                          setGroup(undefined);
                          setDialog("edit");
                        }
                        : undefined
                    }
                  />
                </>
              ) : (
                <>
                  <p>Chọn phiên bản để tra cứu. Bản lịch sử chỉ xem.</p>
                  {data.history.map((h) => (
                    <div className="cm-toolbar grad-history" key={h.id}>
                      <div>
                        <strong>Phiên bản {h.version}</strong>
                        <p>
                          {h.note} ·{" "}
                          {formatVnDateTime(h.createdAt)}
                        </p>
                      </div>
                      <button
                        className="am-outline"
                        onClick={() =>
                          setVersion(h.id === data.history[0]?.id ? "" : h.id)
                        }
                      >
                        <Icon name="eye" /> Xem phiên bản
                      </button>
                    </div>
                  ))}
                  <h3>Hoạt động</h3>
                  {data.events.map((e, i) => (
                    <p key={i}>
                      {e.action} ·{" "}
                      {formatVnDateTime(e.createdAt)}
                    </p>
                  ))}
                </>
              )}
            </div>
          </section>
          {dialog === "import" && (
            <ImportDialog
              current={data}
              close={() => setDialog(null)}
              saved={saved}
            />
          )}
          {dialog === "edit" && (
            <EditDialog
              current={data}
              groupId={group}
              courseId={course}
              close={() => setDialog(null)}
              saved={saved}
            />
          )}
          {dialog === "status" && (
            <StatusDialog
              current={data}
              close={() => setDialog(null)}
              saved={saved}
            />
          )}
        </>
      )}
    </section>
  );
}

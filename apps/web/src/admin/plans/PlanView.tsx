// The detail page of one training plan: summary, tabs (allocation, warnings, history) and its dialogs.
import { useEffect, useRef, useState } from "react";
import { Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import type { PlanDetail, PlanItem } from "../../shared/plan-types";
import { SourceDownloadLink } from "../common/source-download";
import { formatVnDateTime } from "../../shared/display-format";
import { endpoint } from "./plan-admin";
import { Summary, Warnings } from "./PlanSummary";
import { PlanStructure } from "./PlanStructure";
import { ImportPlan } from "./ImportPlan";
import { MetadataEditor } from "./PlanMetadataEditor";
import { StatusEditor } from "./PlanStatusEditor";
import { ItemEditor } from "./PlanItemEditor";

const date = (s: string) => formatVnDateTime(s);

export function PlanView({
  id,
  canManage,
  initialNotice,
  onBack,
  onChanged,
}: {
  id: string;
  canManage: boolean;
  initialNotice: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [revision, setRevision] = useState(""),
    [reload, setReload] = useState(0),
    [tab, setTab] = useState("items");
  const remote = useData<PlanDetail>(
    `${endpoint}/${id}${revision ? `?revision=${revision}` : ""}`,
    reload,
  );
  const [modal, setModal] = useState<"metadata" | "import" | "status" | null>(
    null,
  ),
    [item, setItem] = useState<PlanItem | null>(null),
    [notice, setNotice] = useState(initialNotice);
  const heading = useRef<HTMLHeadingElement>(null);
  // Only after a load the person waited for; background refreshes must not move focus.
  useEffect(() => { if (!remote.loading) heading.current?.focus(); }, [remote.loading]);
  const p = remote.data,
    historical = !!p && p.revisionId !== p.history[0]?.id,
    editable = !!p && canManage && !historical;
  const saved = () => {
    setModal(null);
    setItem(null);
    setRevision("");
    setReload((n) => n + 1);
    onChanged();
    setNotice("Đã lưu thay đổi. Dữ liệu và phiên bản trước được giữ nguyên.");
  };
  return (
    <section className="cm-workspace">
      <div className="cm-toolbar">
        <button className="am-outline" onClick={onBack}>
          <Icon name="back" /> Trở về danh sách
        </button>
      </div>
      <Status {...remote} />
      {p && (
        <>
          <div className="cm-panel cm-intro">
            <div className="cm-toolbar">
              <div>
                <p className="cm-eyebrow">
                  {p.data.major} · {p.data.cohortCode}
                </p>
                <h2 ref={heading} tabIndex={-1}>
                  {p.data.name}
                </h2>
                <p>
                  <span className={`cm-tag ${p.isActive ? "cm-open" : ""}`}>
                    {p.isActive ? "Đang mở" : "Đã khóa"}
                  </span>{" "}
                  <span>
                    Phiên bản {p.version} {historical ? "· Bản lưu lịch sử" : ""}
                  </span>
                </p>
              </div>
            </div>
            {editable && (
              <button
                    className="am-icon-btn cm-metadata-edit" title="Chỉnh sửa thông tin kế hoạch" aria-label="Chỉnh sửa thông tin kế hoạch"
                    onClick={() => setModal("metadata")}
                  >
                    <Icon name="edit" />
              </button>
            )}
            <Summary data={p.data} />
            {p.data.notes && <p className="cm-prewrap">{p.data.notes}</p>}
            {/* AD-PLAN-14, Tải xuống Excel KHĐT, is the Quản trị viên's alone (function list, 2026-11-04). */}
            {canManage && (
              <div className="cm-actions">
                <SourceDownloadLink
                  href={`${endpoint}/${id}/source/${p.revisionId}`}
                  fallbackName="ke-hoach-goc.xlsx"
                  label="Tải xuống Excel KHĐT"
                />
                {editable && (
                  <>
                    <button
                      className="am-outline"
                      onClick={() => setModal("import")}
                    >
                      <Icon name="upload" /> Cập nhật KHĐT từ Excel
                    </button>
                    <button
                      className="am-outline"
                      onClick={() => setModal("status")}
                    >
                      <Icon name={p.isActive ? "lock" : "unlock"} />{" "}
                      {p.isActive ? "Khóa kế hoạch" : "Mở khóa kế hoạch"}
                    </button>
                  </>
                )}
              </div>
            )}
            <p className="cm-help">
              Tệp nguồn: {p.sourceFilename}. Tín chỉ từng kỳ giữ theo tệp
              nguồn, không cộng mọi môn tự chọn hoặc chuyên ngành.
            </p>
          </div>
          {notice && (
            <p className="cm-success" role="status">
              {notice}
            </p>
          )}
          <div className="cm-panel">
            <div className="cm-tabs" aria-label="Nội dung kế hoạch đào tạo">
              {[
                ["items", "Phân bổ học phần"],
                ["warnings", `Cảnh báo (${p.data.warnings.length})`],
                ["history", "Lịch sử phiên bản"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={tab === value}
                  onClick={() => setTab(value!)}
                >
                  <Icon name={value === "history" ? "clock" : value === "warnings" ? "info" : "book"} /> {label}
                </button>
              ))}
            </div>
            {tab === "items" && (
              <PlanStructure data={p.data} onItem={setItem} />
            )}
            {tab === "warnings" && (
              <div className="cm-dialog-body">
                <Warnings data={p.data} />
              </div>
            )}
            {tab === "history" && (
              <div className="cm-dialog-body">
                <h3>Lịch sử cập nhật</h3>
                <p>
                  Chọn một phiên bản để xem toàn bộ kế hoạch tại thời điểm đó.
                  Chỉnh sửa chỉ thực hiện trên bản hiện hành.
                </p>
                <div className="cm-history">
                  {p.history.map((h, i) => (
                    <div key={h.id}>
                      <div>
                        <strong>
                          Phiên bản {h.version}
                          {i === 0 ? " · Hiện hành" : ""}
                        </strong>
                        <p>{h.note}</p>
                        <small>{date(h.createdAt)}</small>
                      </div>
                      <button
                        className="am-outline"
                        disabled={h.id === p.revisionId}
                        onClick={() => {
                          setRevision(i === 0 ? "" : h.id);
                          setTab("items");
                          setNotice("");
                        }}
                      >
                        <Icon name="eye" /> Xem phiên bản
                      </button>
                    </div>
                  ))}
                </div>
                {p.events.length > 0 && (
                  <>
                    <h3>Lịch sử mở / khóa</h3>
                    {p.events.map((e, i) => (
                      <p key={i}>
                        {date(e.createdAt)} · {e.action}
                      </p>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
          {modal === "import" && (
            <ImportPlan
              target={p}
              onClose={() => setModal(null)}
              onSaved={saved}
            />
          )}
          {modal === "metadata" && (
            <MetadataEditor
              plan={p}
              onClose={() => setModal(null)}
              onSaved={saved}
            />
          )}
          {modal === "status" && (
            <StatusEditor
              plan={p}
              onClose={() => setModal(null)}
              onSaved={saved}
            />
          )}
          {item && (
            <ItemEditor
              key={item.id}
              item={item}
              plan={p}
              canManage={editable}
              onClose={() => setItem(null)}
              onSaved={saved}
            />
          )}
        </>
      )}
    </section>
  );
}

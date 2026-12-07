// The figures and the warning list of a training plan, shown by the detail page and the import preview.
import type { PlanData } from "../../shared/plan-types";

export function Warnings({ data }: { data: PlanData }) {
  return data.warnings.length ? (
    <div className="cm-warning">
      <strong>{data.warnings.length} cảnh báo cần rà soát</strong>
      <p>
        Dữ liệu được đối chiếu với CTĐT cùng ngành và khóa khi có khung tương ứng.
        Các cảnh báo không chặn import: bạn vẫn có thể xác nhận và lưu nguyên dữ
        liệu sau khi rà soát.
      </p>
      <ul>
        {data.warnings.map((w, i) => (
          <li key={i}>
            {w.row !== null && <span>Dòng {w.row} · </span>}
            {w.message}
          </li>
        ))}
      </ul>
    </div>
  ) : (
    <p className="cm-success">
      Không phát hiện vấn đề theo các quy tắc kiểm tra hiện tại.
    </p>
  );
}
export function Summary({ data }: { data: PlanData }) {
  return (
    <>
      <div className="cm-stats">
        <div>
          <span>Khóa tuyển sinh</span>
          <strong>{data.cohortCode}</strong>
          <small>Nhập học {data.admissionYear}</small>
        </div>
        <div>
          <span>Tổng tín chỉ kế hoạch</span>
          <strong>{data.totalCredits ?? "—"}</strong>
          <small>Không cộng mọi phương án tự chọn</small>
        </div>
        <div>
          <span>Lượt phân bổ môn</span>
          <strong>{data.items.length}</strong>
          <small>Giữ các lần xuất hiện khác kỳ</small>
        </div>
        <div>
          <span>Học kỳ được phân bổ</span>
          <strong>{data.terms.length}</strong>
          <small>Năm học và học kỳ 1–3 tách riêng</small>
        </div>
      </div>
      <p className="pm-link-note">
        {data.curriculum ? (
          <>
            Liên kết CTĐT:{" "}
            <a href={`/quantri/chuong-trinh#${data.curriculum.id}`}>
              {data.curriculum.name}
            </a>{" "}
            · Phiên bản {data.curriculum.version}
          </>
        ) : (
          "Chưa liên kết CTĐT cùng ngành và khóa."
        )}
      </p>
    </>
  );
}

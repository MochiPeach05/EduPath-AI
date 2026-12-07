// The credit summary and the warning list of a curriculum, shown by the detail page and the import preview.
import { creditLabel, curriculumCredits } from "./curriculum-credits";
import type { CurriculumData } from "./curriculum-types";

export function WarningList({ data }: { data: CurriculumData }) {
  return data.warnings.length ? (
    <div className="cm-warning">
      <strong>{data.warnings.length} cảnh báo cần rà soát</strong>
      <p>
        Giữ nguyên dữ liệu nguồn. Điều kiện học phần chưa rõ sẽ cần được xác nhận trước khi
        dùng để gợi ý lộ trình.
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
export function Summary({ data }: { data: CurriculumData }) {
  const credits = curriculumCredits(data);
  return (
    <>
      <div className="cm-stats">
        <div>
          <span>Khóa tuyển sinh</span>
          <strong>{data.cohortCode}</strong>
          <small>Năm nhập học {data.admissionYear}</small>
        </div>
        <div>
          <span>Tổng tín chỉ</span>
          <strong>{creditLabel(data.totalCredits)}</strong>
          <small>Theo quy định trong khung</small>
        </div>
        <div>
          <span>TC bắt buộc</span>
          <strong>{creditLabel(credits.requiredCredits)}</strong>
          <small>{credits.hasSpecialties ? "Gồm một chuyên ngành được chọn" : "Các học phần bắt buộc tính tích lũy"}</small>
        </div>
        <div>
          <span>TC tự chọn</span>
          <strong>{creditLabel(credits.electiveCredits)}</strong>
          <small>Số tín chỉ cần hoàn thành</small>
        </div>
      </div>
      <p className="cm-help cm-credit-note">
        {data.courses.length} học phần · {data.electives.length} nhóm tự chọn.
        {credits.electiveCredits !== null && " TC tự chọn là phần còn lại của tổng tín chỉ sau khi trừ TC bắt buộc."}
        {credits.hasConditionCredits && " Giáo dục thể chất, quốc phòng và các học phần không tích lũy được thể hiện riêng theo khối, không cộng vào tổng này."}
        {credits.requiredCredits === null && " Cần rà soát loại học phần hoặc số tín chỉ của từng chuyên ngành trước khi xác định TC bắt buộc và TC tự chọn."}
        {credits.requiredCredits !== null && credits.electiveCredits === null && " Số tín chỉ học phần chưa khớp với tổng CTĐT; cần rà soát lại khung."}
      </p>
    </>
  );
}

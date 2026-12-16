# Cố vấn học tập (AD-ADV-01…05, AD-AST-01…09)

## Cập nhật 14/11/2026

Import lại danh sách cố vấn (người dùng: "Phải cho phép import lại file Excel sau khi dữ liệu thay đổi. Không chỉ import một lần. Dòng không thay đổi giữ nguyên, dòng có nội dung thay đổi phải được cập nhật tương ứng."). Phần so sánh với danh sách đã có từ trước; lỗi nằm ở hộp thoại, kiểm tra trên Chrome:
- **Chọn lại đúng tệp vừa sửa làm đóng cả hộp thoại.** Chrome không báo `change` khi chọn lại cùng một tệp mà phát sự kiện `cancel`; sự kiện này lan lên `<dialog>` và `Modal` coi như bấm Esc. Hủy hộp chọn tệp cũng vậy. Nay `Modal` (`admin-ui.tsx`, `ownCancel`) chỉ đóng với `cancel` của chính hộp thoại. Ô chọn tệp quên tệp cũ mỗi lần bấm, nên chọn lại cùng đường dẫn vẫn xem trước bản mới. Ba hộp import khác dùng `Modal` (CTĐT, KHĐT, tiêu chuẩn xét tốt nghiệp) cũng hết bị đóng khi hủy hộp chọn tệp.
- **Sửa tệp sau khi xem trước rồi bấm Xác nhận import thì báo "Không kết nối được máy chủ".** Chrome không gửi tệp đã đổi trên đĩa (`net::ERR_UPLOAD_FILE_CHANGED`). Nay tệp được đọc một lần lúc chọn; xem trước và import gửi đúng các byte đó, nên thứ được import là thứ đã xem trước.
- **Tệp không có cột Đơn vị (file phân công của Khoa) làm mọi dòng thành "Cập nhật: Đổi đơn vị … → trống".** Nay cột tệp không có thì giữ giá trị đang lưu; cột có mà ô trống vẫn là "trống". Họ tên khác nhau chỉ ở cách gõ dấu (Unicode tổ hợp hay dựng sẵn) không tính là thay đổi.

Dòng "Không đổi" không được ghi gì (không đổi `updated_at`, không gán lại lớp). Dòng "Cập nhật" chỉ ghi cố vấn đó; tên tài khoản chỉ ghi khi họ tên đổi. Cố vấn không có trong tệp giữ nguyên, trừ lớp mà tệp giao cho người khác. Hộp thoại có thêm dòng "Có thể import lại tệp nhiều lần sau khi sửa…". Khi mọi dòng đều giống danh sách hiện tại, phần xem trước ghi "Mọi dòng trong tệp đều giống danh sách hiện tại, không có gì cần cập nhật." Kiểm tra trên schema local `e2e_k26k31` bằng tệp giả: import 9 cố vấn; chọn lại cùng tệp thì 9 Không đổi; sửa tệp và chọn lại cùng đường dẫn thì 5 Cập nhật, 3 Không đổi; sau khi import, 4 cố vấn không đổi hoặc không có trong tệp vẫn giữ nguyên `updated_at` và thời điểm gán lớp. Không có migration.

Tệp Excel sai cấu trúc hoặc khác tệp mẫu (người dùng 14/11/2026: "Kiểm thử các trường hợp file Excel sai cấu trúc, thêm cột, thừa dữ liệu hoặc khác file mẫu. Cần có cách xử lý và thông báo phù hợp."). Kiểm thử 71 trường hợp bằng tệp giả, qua bộ đọc, API xem trước trên schema local `e2e_k26k31` và hộp thoại trên Chrome: trước khi sửa 34/71 đạt, sau khi sửa 71/71. Cách xử lý (`import.ts`, `advisor-admin.ts`):
- **Từ chối, nói rõ ở đâu và sửa thế nào:** thiếu cột (nêu trang, dòng tiêu đề, cột còn thiếu theo tên trong tệp mẫu CVHT, EMAIL, MÃ LỚP và tiêu đề chưa nhận ra, `missing_columns`); tệp không có danh sách nào (gợi ý Tải file mẫu, nêu tên trang tính đang ẩn mà không đọc nội dung); trang có cột MSSV là danh sách sinh viên, không bao giờ thành cố vấn (`student_list`); chỉ có dòng tiêu đề, tệp trống (`empty_workbook`); tệp .xls cũ hoặc tệp đặt mật khẩu (`legacy_workbook`); quá 2.000 dòng dữ liệu (`too_many_rows`, trước đây báo nhầm "quá 5 MB"). API trả câu đó trong `message`, hộp thoại hiện nguyên văn. Hộp thoại chặn ngay tệp .xls, .csv, tệp rỗng, sai loại hoặc quá 5 MB, kèm cách lưu thành .xlsx.
- **Bỏ qua kèm ghi chú trong phần xem trước:** cột không dùng; cột trùng (chỉ đọc cột đầu, cảnh báo); dòng tiêu đề lặp lại; dòng tên nhóm gộp ô; các dòng dưới bảng không có email và mã lớp (tổng cộng, nơi ký tên). Dòng đang ẩn trong Excel vẫn được đọc, có cảnh báo nêu số dòng. Dòng chỉ có định dạng (kẻ khung sẵn) không tính là dòng.
- **Lỗi của từng dòng:** dòng ví dụ của tệp mẫu (Nguyễn Văn A, `nguyenvana@…`) không bao giờ được import; ô ngày tháng, công thức chưa có kết quả hay công thức lỗi ở cột được đọc (nêu ô, ví dụ D6); email có dấu hoặc nhiều email trong một ô; một email với hai họ tên chỉ khác dấu (Thử, Thứ); tên lớp không có chữ cái. Ký tự vô hình (khoảng trắng độ rộng 0, BOM) được bỏ khỏi email và họ tên.
- **Đọc thêm:** tên cột tiếng Anh thông dụng (Full name, Email, Class, Staff ID), họ tên tách hai cột (Họ đệm | Tên), dòng tiêu đề trong 50 dòng đầu (trước đây 20). Tệp phân công thật của Khoa vẫn đọc ra như trước: 150 dòng, 30 cố vấn, 120 lớp, không lỗi. Không có migration.

Cố vấn và cán bộ Khoa làm thay như cũ: đổi chuyên ngành trong khung import (hộp xác nhận), chọn vị trí và làm Khảo sát nhanh ở Định hướng nghề nghiệp. Danh sách sinh viên: bộ lọc "Đã đủ các bước" = có bảng điểm, đã đánh giá năng lực và có Lộ trình AI (không còn cần khảo sát); cột và bộ lọc khảo sát ghi "Khảo sát nhanh". Chọn vị trí thay sinh viên có thể tự đánh giá lại; khi đó nhật ký và thông báo ghi như một lần Đánh giá năng lực làm thay.

Người dùng (03/11/2026): "Giờ làm phần nhóm chức năng quản lý cố vấn học tập này đi và sửa lại các phần tác nhân của CVHT theo trong file function list" (`requirements/Nhom1_DanhSachChucNang_ver0.3 (1).xlsx`, không commit). Tác nhân trong file:
- "QTV & CVHT": cố vấn học tập (CVHT) được xem;
- "Quản trị viên": chỉ quản trị viên được thay đổi;
- "Cố vấn học tập": chức năng của CVHT với lớp mình phụ trách.

Ba quyết định của người dùng:
- CVHT được làm thay sinh viên: import bảng điểm; đánh giá năng lực (gồm đánh giá lại và nhận xét AI); Lộ trình AI và lời khuyên xét tốt nghiệp; hỏi Trợ lý AI. CVHT không chọn chuyên ngành, vị trí nghề nghiệp mục tiêu và không sửa Kế hoạch học kỳ thay sinh viên (cả hai đổi ngày 10/11/2026, xem bên dưới).
- Sinh viên chưa đồng ý thì CVHT vẫn làm thay được ("Cho làm, báo sinh viên"). Hệ thống không ghi là sinh viên đã đồng ý, mà ghi nhật ký và gửi thông báo vào chuông của sinh viên.
- Chính sách bảo mật cập nhật luôn, không hỏi lại sinh viên (bản 2026-11-03).

Cùng ngày, người dùng gộp hai trang của CVHT thành "Quản lý sinh viên" và mở cho quản trị viên: "Cái mục quyền cố vấn sửa lại thành quản lý sinh viên … ấn xem chi tiết từng sinh viên … là quản trị viên có giao diện của sinh viên bên trang sinh viên luôn, quản trị viên có thể import bảng điểm và chạy suy luận AI, hỏi đáp ở phần trợ lý AI". Tác nhân của AD-AST-01…09 nay là "QTV & CVHT". Chính sách vẫn là bản 2026-11-03, không hỏi lại sinh viên.

Ngày 10/11/2026, người dùng đổi phần chuyên ngành và vị trí nghề nghiệp của quyết định đầu: "Sửa lại quyền của cố vấn học tập và quản trị viên có thể sửa chuyên ngành và nghề nghiệp của sinh viên luôn là giống như toàn quyền bên trang sinh viên luôn á." Từ đó CVHT, quản trị viên và Ban chủ nhiệm khoa (cùng mọi tài khoản cổng quản trị được gán lớp, với sinh viên lớp đó) chọn được chuyên ngành và vị trí nghề nghiệp mục tiêu thay sinh viên, như sinh viên tự làm. Chính sách bản 2026-11-10, không hỏi lại sinh viên (`CONSENT_VALID_SINCE` giữ 2026-10-25).

Cùng ngày, người dùng mở thêm: "Kế hoạch học kỳ, Khảo sát định hướng … cái này cố vấn học tập và quản trị viên làm luôn nhé". Những người trên sửa được Kế hoạch học kỳ và làm hoặc sửa Khảo sát định hướng thay sinh viên, như sinh viên tự làm. Đồng ý, xóa dữ liệu và thông báo vẫn là của sinh viên. Không ghi đồng ý thay sinh viên: khảo sát do họ làm thay được dùng cho các chức năng AI như khảo sát sinh viên tự làm và đồng ý ("cho làm, báo sinh viên"), trừ khi sinh viên đã rút đồng ý; khi sinh viên tự lưu lại, sinh viên đồng ý như thường. Chính sách vẫn là bản 2026-11-10, sửa trong ngày, không đổi phiên bản.

## Danh sách lớp: import trước sinh viên chưa đăng nhập (14/11/2026, migration 065)

Góp ý của GVHD (người dùng 14/11/2026): "Quản lý sinh viên theo lớp của CVHT: Không được chỉ lấy sinh viên đã đăng nhập hệ thống. Cố vấn có thể import trước danh sách sinh viên đầy đủ của lớp, kể cả sinh viên chưa tạo tài khoản hoặc chưa đăng nhập."

- **Ai import:** CVHT với các lớp Khoa phân công cho mình (cùng mọi tài khoản cổng quản trị được gán lớp); quản trị viên và Ban chủ nhiệm khoa với mọi lớp. Máy chủ đọc lại quyền ở mỗi lần xem trước và import (`roster-repository.ts`); dòng của lớp khác báo lỗi "Lớp … không thuộc các lớp bạn phụ trách nên không import được sinh viên này." Vai trò `advisor` được gửi đúng hai yêu cầu ghi này và tải tệp mẫu (`ADVISOR_ADMIN_WRITES`, `ADVISOR_ADMIN_READS`).
- **Mở ở đâu:** menu ba chấm của một lớp trên trang Quản lý sinh viên, mục "Import danh sách sinh viên" (`AdvisorRosterImport.tsx`): 1. Chọn tệp Excel → 2. Xem trước và rà soát → 3. Xác nhận import. Nút xác nhận ghi "Đang lưu…" khi đang lưu; xong thì trang báo số thêm mới, cập nhật, không đổi, bỏ qua và đọc lại bảng lớp, bảng sinh viên.
- **Tệp** (`roster.ts`): mọi trang tính đang hiện có dòng tiêu đề MSSV (Mã SV, Mã số sinh viên) và Họ và tên (hoặc Họ lót + Tên, kể cả tiêu đề hai dòng dưới ô "Họ và tên" gộp); các dòng tiêu đề của trường phía trên được bỏ qua. Lớp lấy từ cột Lớp (lớp viết gọn cần cột Khóa, như import CVHT); dòng không ghi lớp vào lớp đang import. MSSV phải đúng dạng mà lần đăng nhập đọc từ tên Microsoft (8–32 chữ số, hoặc K26 dạng `207CT12345`). Các dòng cuối không có MSSV (dòng tổng, chữ ký) được bỏ qua và được nêu số dòng. Dòng ví dụ của tệp mẫu bị từ chối. Cùng một MSSV ở nhiều dòng: giống nhau thì nhập một lần, khác nhau thì lỗi.
- **Chỉ lưu MSSV, họ và tên, lớp và email trường** (bảng `ad_class_students`). Các cột khác (ngày sinh, giới tính, số điện thoại, địa chỉ…) không được đọc khỏi tệp. Email chỉ được lưu khi là hộp thư sinh viên `@vanlanguni.vn`, không ghi MSSV khác và không thuộc sinh viên khác; nếu không, dòng vẫn được nhập và phần xem trước nói rõ email không được lưu. Tên viết hoa toàn bộ được viết lại thành dạng tên riêng.
- **Xem trước** từng sinh viên: Thêm mới, Cập nhật (đổi họ tên, thêm hoặc đổi email, chuyển lớp: "Chuyển từ lớp 71K29CNTT08 (cố vấn …) sang lớp 71K29CNTT99"), Không đổi, Lỗi (nêu dòng và cột). Sinh viên đã đăng nhập và đã ở đúng lớp là Không đổi, không lưu gì thêm. Bảng xem trước sắp xếp được: Dòng, Sinh viên, Khóa, Lớp, Trạng thái, Ghi chú.
- **Import lại:** chọn lại tệp đã sửa thì xem trước lại; dòng không đổi được giữ nguyên, dòng đổi được cập nhật; email đã lưu không bị xóa khi tệp để trống. Sinh viên không có trong tệp vẫn ở lớp của mình (import không xóa ai).
- **Xóa khỏi danh sách lớp** (người dùng 14/11/2026: "Có, làm luôn"): menu ba chấm của dòng sinh viên chưa đăng nhập, hộp xác nhận "Xác nhận xóa" ("Đang xóa…" khi đang xóa). Cùng quyền với import (CVHT với lớp mình, máy chủ kiểm tra; quản trị viên và Ban chủ nhiệm khoa mọi lớp). Sinh viên đã đăng nhập (có tài khoản mang MSSV đó) không xóa được theo cách này (`listed_student_signed_in`). Nhật ký ghi "Xóa sinh viên khỏi danh sách lớp" với MSSV và lớp, không ghi họ tên.
- **Đăng nhập lần đầu:** không đổi gì ở phần đăng nhập. Tài khoản vẫn được tạo khi sinh viên đăng nhập Microsoft lần đầu, MSSV đọc từ tên Microsoft vào `student_profiles.student_code`; dòng của danh sách lớp được ghép theo MSSV nên sinh viên chỉ có một dòng, và lớp của danh sách là lớp của sinh viên ở cổng quản trị (`CLASS_OF` đọc `ad_class_students` trước hồ sơ). Trang của sinh viên vẫn ghi lớp theo hồ sơ.
- **Sinh viên chưa đăng nhập** không có tài khoản, nên không có bảng điểm, AI, làm thay hay thông báo cho đến khi tự đăng nhập. Ở bảng sinh viên của Quản lý sinh viên: nhãn đỏ "Chưa đăng nhập", email của danh sách nếu có, một dòng "Chưa có hồ sơ" thay cho các bước, không có nút Xem chi tiết ("Chưa có trang"); bộ lọc Tình trạng có "Chưa đăng nhập EduPath AI". Bảng lớp: Sinh viên đếm cả lớp, cột mới "Đã đăng nhập" (x/y); các cột bước tính trên cả lớp. Danh sách cố vấn học tập (cột Sinh viên, chi tiết lớp phụ trách) cũng đếm cả lớp.
- **Không đổi:** trang Sinh viên, Thống kê (tổng số), thông báo, hàng đợi AI chỉ đọc tài khoản, nên không thấy sinh viên chưa đăng nhập. Sinh viên được danh sách chuyển lớp thì thuộc lớp mới ở mọi trang quản trị, cả quyền mở trang của CVHT và Thống kê theo lớp phụ trách.
- **Nhật ký:** "Import danh sách sinh viên của lớp" (loại Tài khoản) ghi các lớp, tên tệp và số sinh viên thêm, cập nhật, không đổi, bỏ qua, không ghi tên sinh viên; xem trước không ghi.
- **Chính sách bảo mật** sửa thẳng bản 2026-11-10 (người dùng 14/11/2026: "Sửa thẳng bản 2026-11-10"), không hỏi đồng ý lại: mục "Thông tin từ danh sách lớp của Khoa" sau "Thông tin từ tài khoản trường", một câu trong mục Bản cập nhật ngày 10/11/2026; FAQ "Vì sao hồ sơ đã có sẵn…" và hướng dẫn `co-van-va-can-bo-khoa` của Trợ lý AI có thêm một câu.
- **API:** `GET /api/admin/advisor-portal/roster/template?class=`, `POST …/roster/import/preview?class=` và `POST …/roster/import?class=` (tệp .xlsx thô, tên tệp ở header `x-filename`); `DELETE …/roster/students/:mssv`.
- **Kiểm thử:** `scripts/verify-class-rosters.mjs` chạy mọi migration trong schema tạm của PostgreSQL local và kiểm tra quyền theo lớp, đăng nhập lần đầu (một tài khoản, một dòng, lớp của danh sách), import lại, xóa khỏi danh sách lớp, trang Sinh viên.

## Trang Quản lý sinh viên (AD-AST-01…09)
- **Đường dẫn:** `/quantri/quan-ly-sinh-vien`, trong nhóm "Cố vấn học tập" của thanh bên, sau trang Danh sách (tiêu đề "Danh sách cố vấn học tập", 14/11/2026; trước đó tên rút gọn "Cố vấn", người dùng: "Không dùng tên rút gọn “Cố vấn” gây mơ hồ"). Hai đường dẫn cũ `/quantri/lop-phu-trach` và `/quantri/quyen-co-van` mở trang này (`adminPathAliases`).
- **Ai thấy trang:** quản trị viên và Ban chủ nhiệm khoa (`canManageAdvisors`) luôn thấy, với mọi lớp và mọi sinh viên (`GET /me` trả `scope: "all"`). Vai trò `advisor` luôn thấy, với lớp mình phụ trách, và trang này là trang mở đầu của CVHT. Vai trò khác chỉ thấy khi `GET /me` báo có lớp phụ trách (`scope: "own"`).
- **Nội dung, theo thứ tự** (`apps/web/src/admin/advisors/AdvisorPortal.tsx`):
  1. Một câu nói trang liệt kê sinh viên nào: mọi sinh viên của Khoa, hoặc sinh viên các lớp mình phụ trách.
  2. Bảng lớp (AD-AST-01). Khi xem mọi lớp, bảng có thêm cột "Cố vấn học tập" (tên CVHT, "Chưa phân công" khi lớp chưa có CVHT). Cột Thao tác là menu ba chấm (góp ý của GVHD 14/11/2026, người dùng: "Cô đề xuất dùng menu ba chấm để nhóm các thao tác “Xem danh sách sinh viên” và “Import danh sách sinh viên”, giúp giao diện gọn hơn"); "Xem danh sách sinh viên" lọc bảng sinh viên theo lớp, dòng của lớp đang chọn được tô màu.
  3. Bảng sinh viên (AD-AST-02…04): tìm theo MSSV hoặc họ tên, lọc theo lớp và tình trạng, sắp xếp, phân trang. Nút "Xem chi tiết" (AD-AST-05, 06) mở trang của sinh viên ở thẻ mới.
  4. Mục "Quyền khi làm việc với trang sinh viên" (AD-AST-09), gập sẵn: ba danh sách và phần ghi chú từ `GET /permissions`.

## Vai trò và quyền
- **Vai trò `advisor` (Cố vấn học tập), migration 058.** Vào được cổng quản trị và chỉ xem. `advisorReadOnly` (`apps/api/src/advisors/access.ts`) chặn mọi thao tác ghi, trừ `POST /api/admin/advisor-portal/students/:id/open`, import danh sách lớp của lớp mình (`POST …/roster/import/preview`, `…/roster/import`) và xóa khỏi danh sách đó sinh viên chưa đăng nhập (`DELETE …/roster/students/:mssv`), hai việc sau từ 14/11/2026. CVHT không đọc được Tài khoản và Thông báo. Từ 7/11/2026, CVHT xem được Thống kê, chỉ tính sinh viên các lớp mình phụ trách, và Nhật ký gồm thao tác của chính mình cùng các thao tác liên quan đến sinh viên lớp mình (xem `docs/admin-reports.md`).
- **Ai quản lý danh sách CVHT** (thêm, sửa, xóa, import): quản trị viên và Ban chủ nhiệm khoa (`canManageAdvisors`). Mọi vai trò của cổng quản trị đều xem được danh sách.
- **Chức năng của CVHT** (Quản lý sinh viên, Xem chi tiết, làm thay) dùng được với mọi tài khoản cổng quản trị có lớp trong `ad_advisor_classes`. Quản trị viên và Ban chủ nhiệm khoa dùng được với mọi sinh viên, dù không phụ trách lớp nào. Vì vậy quản trị viên, Ban chủ nhiệm khoa hay Trưởng bộ môn được gán lớp vẫn giữ vai trò của mình. Riêng tài khoản Giảng viên được thêm làm CVHT thì chuyển sang vai trò `advisor` và bị đăng xuất.
- **Trang Sinh viên** (AD-PROF): CVHT chỉ thấy sinh viên thuộc lớp mình.

## Dữ liệu (migration `058_academic_advisors.sql`)
- `ad_advisors`: họ tên, mã giảng viên, đơn vị. Tài khoản nằm ở `users`; tài khoản chưa đăng nhập được tạo sẵn như tài khoản quản trị (migration 017) và gắn vào lần đăng nhập Microsoft đầu tiên.
- `ad_advisor_classes`: mỗi lớp một CVHT, tên lớp viết hoa, không khoảng trắng (khớp `student_profiles.class_name`).
- `stu_chat_threads.created_by`: cuộc trò chuyện do CVHT tạo.
- Loại thông báo mới `advisor_action` (nhóm "Từ Khoa") và loại nhật ký mới `advisor`.

## API
Hợp đồng dữ liệu: `apps/web/src/shared/advisor-types.ts`.
- **`/api/admin/advisors`** (`router.ts`, `repository.ts`, `import.ts` cùng `import-workbook.ts`, `import-sheets.ts`):
  - `GET /`, `GET /:id`;
  - `POST /` (AD-ADV-02), `PUT /:id`, `DELETE /:id` (xóa CVHT và lớp, giữ tài khoản);
  - `POST /import/preview` (AD-ADV-03) và `POST /import` (AD-ADV-01), nhận tệp .xlsx thô kèm header `x-filename`;
  - `GET /import/template`.
- **Import** (đọc thẳng file phân công của Khoa "CVHT _Phan cong 2026_2027", commit 89c2e35):
  - Hàng tiêu đề nằm dưới các dòng tên trường, khoa, năm học; nhận dạng không phân biệt dấu, hoa thường: MGV hoặc Mã giảng viên, CVHT hoặc Họ và tên, EMAIL, MÃ LỚP hoặc Lớp phụ trách, Đơn vị (Bộ môn, Khoa). Các cột STT, KHÓA, SLSV, GHI CHÚ, CVHT NỘP KẾ HOẠCH… được bỏ qua.
  - MGV dạng số được đọc thành chữ. Ô lớp tách theo `,`, `;`, `/`, khoảng trắng và xuống dòng; số đứng một mình nối tiếp lớp đứng trước ("71K27CNTT01, 02, 03" là ba lớp). Cùng một email trên nhiều dòng thì gộp thành một CVHT.
  - Mọi trang tính đang hiện có dòng tiêu đề đều được đọc và gộp theo email; trang ẩn không bao giờ được đọc. Một lớp có hai CVHT, hoặc một email ghi hai họ tên hay hai MGV, là lỗi ở các dòng đó. Phần xem trước nói rõ đã đọc những trang nào và các trang có khớp nhau không.
  - Email phải là email của trường: miền cán bộ (`STAFF_EMAIL_DOMAINS`, mặc định vlu.edu.vn) hoặc miền sinh viên vanlanguni.vn
    (từ 2026-11-07). Tài khoản đang là sinh viên phải được đổi vai trò ở trang Tài khoản trước. `STAFF_EMAIL_DOMAINS` không đổi:
    nó còn quyết định tài khoản nào không bao giờ vào cổng sinh viên. Lớp chưa có sinh viên chỉ là cảnh báo.
  - File năm học 2026–2027: hai trang đang hiện (GUI PDT 30 dòng, theo lớp 120 dòng) ghi cùng một phân công, 30 CVHT và 120 lớp. "Tải file mẫu" theo đúng bố cục này.
  - Tệp là nguồn chuẩn cho những CVHT có trong tệp; lớp ghi cho người khác thì được chuyển sang (có dòng "Lớp … chuyển từ …"). CVHT không có trong tệp giữ nguyên.
  - Thêm hoặc sửa tay thì báo `class_taken` khi lớp đã có người phụ trách.
- **`/api/admin/advisor-portal`** (`portal-router.ts`):
  - `GET /me`, `/classes` (AD-AST-01);
  - `/students` (AD-AST-02…04): tìm, lọc theo lớp và tình trạng, sắp xếp, phân trang;
  - `POST /students/:id/open` (AD-AST-05, ghi nhật ký);
  - `/permissions` (AD-AST-09, nội dung ở `permissions.ts`);
  - `/roster/…`: import danh sách lớp (mục Danh sách lớp ở trên).

## Mở trang sinh viên (AD-AST-05…08)
- **Mở trang:** "Xem chi tiết" mở `/dashboard?sv=<id>#overview` ở một thẻ mới.
  - Thẻ đó giữ mã sinh viên trong `sessionStorage`, nên mỗi thẻ chỉ một sinh viên (`apps/web/src/student/common/advisor-view.ts`).
  - Mọi request `/api/student…` của thẻ mang header `X-Advisor-Student`.
- **Kiểm tra ở API:** `advisorActing` kiểm tra ở từng request rằng tài khoản vẫn phụ trách lớp của sinh viên, hoặc là quản trị viên, Ban chủ nhiệm khoa (khi đó mọi sinh viên đều được). Các router sinh viên đọc sinh viên qua `studentUser(req)`.
- **Việc được làm thay** (`ACTING_ACTIONS`):
  - Import bảng điểm, hủy lần import đang chạy;
  - Chuyên ngành và vị trí nghề nghiệp mục tiêu (từ 10/11/2026): `PATCH /profile` với đúng trường `specialty`, `careerPositionId` hoặc cả hai (`fields` của quy tắc); thân yêu cầu có trường khác hay không có trường nào đều bị từ chối. Router kiểm tra như khi sinh viên tự đổi (chuyên ngành thuộc ngành và khóa, vị trí còn trong danh mục). Nhật ký ghi "Đổi chuyên ngành thay sinh viên", "Đổi vị trí nghề nghiệp mục tiêu thay sinh viên" hoặc "Đổi chuyên ngành và vị trí nghề nghiệp mục tiêu thay sinh viên"; thông báo "… đã đổi chuyên ngành thay bạn" (khóa `specialty`, `career`, `goals`) kết thúc bằng câu sinh viên vẫn tự đổi lại được. Kết quả đánh giá đã có giữ nguyên; trang Đánh giá năng lực nhắc Đánh giá lại như khi sinh viên tự đổi;
  - Kế hoạch học kỳ (từ 10/11/2026): `PUT /study-plan`, như khi sinh viên tự sửa (thêm, bỏ, chuyển học phần, thêm học kỳ, Áp dụng hay Bỏ qua đề xuất, Ẩn thông báo). Trang tự lưu sau mỗi thay đổi, nên nhật ký ghi "Cập nhật Kế hoạch học kỳ thay sinh viên" tối đa một dòng cho mỗi tài khoản, sinh viên và nửa giờ (`logWindow`); thông báo "… đã cập nhật Kế hoạch học kỳ thay bạn" (khóa `plan`, mở Lộ trình học tập). `DELETE /study-plan` vẫn bị từ chối;
  - Khảo sát định hướng (từ 10/11/2026): `PUT /survey`, cùng kiểm tra câu trả lời như khi sinh viên tự lưu. Không ghi đồng ý thay sinh viên (header `X-Consent-Policy-Version` bị bỏ qua); khảo sát ghi người lưu (`saved_by`, `saved_by_role` là `advisor` hoặc `admin`, migration 062). Sinh viên đã bấm Xóa câu trả lời (rút đồng ý) thì không làm thay được (409 `survey_withdrawn`; `GET /survey` trả `withdrawn`). Nhật ký ghi "Làm Khảo sát định hướng thay sinh viên"; thông báo "… đã làm Khảo sát định hướng thay bạn" (khóa `survey`). `DELETE /survey` vẫn bị từ chối;
  - Đánh giá năng lực và tạo lại nhận xét AI;
  - Lộ trình AI;
  - Lời khuyên xét tốt nghiệp: `ensure` do trang tự gọi, không ghi nhật ký; `retry`;
  - Trợ lý AI: hỏi, hỏi lại, đánh giá câu trả lời.
- **Việc bị từ chối** (403 `advisor_action_not_allowed`): mọi thao tác ghi khác. CVHT cũng không đọc được thông báo của sinh viên.
- **Đồng ý:**
  - Import và đánh giá do CVHT làm không cần và không ghi đồng ý của sinh viên.
  - Nếu sinh viên đã tự xóa kết quả đánh giá (rút đồng ý), CVHT không chạy lại được (409 `assessment_withdrawn`).
  - Khảo sát định hướng do cán bộ làm thay được các chức năng AI dùng (Lộ trình AI, Trợ lý AI, Định hướng nghề nghiệp, thanh Hồ sơ và cổng đỏ ở Tổng quan) như khảo sát sinh viên tự làm và đồng ý, trừ khi sinh viên đã rút đồng ý (`surveyUsable` ở `student/survey.ts`, `SURVEY_COMPLETE_SQL` ở `admin/student-profiles.ts`). Khi sinh viên tự lưu lại, sinh viên đánh dấu ô đồng ý như thường và khảo sát thành của sinh viên (`saved_by` về NULL).
- **Trợ lý AI:** người mở trang chỉ thấy cuộc trò chuyện mình tạo. Sinh viên thấy tất cả: cuộc trò chuyện của CVHT có thẻ "Cố vấn học tập tạo", của quản trị viên hay Ban chủ nhiệm khoa có thẻ "Cán bộ Khoa tạo" (`createdByRole`).
- **Ghi lại và thông báo:** mỗi việc làm thay ghi một dòng nhật ký (loại `advisor`, hiện là "Làm thay sinh viên" ở trang Nhật ký; tên sinh viên, không có dữ liệu) và gửi thông báo cho sinh viên, tối đa một thông báo cho mỗi người, mỗi việc, mỗi ngày.
- **Mở trang sinh viên (QA 7/11/2026):** mọi lần đọc dữ liệu sinh viên qua `X-Advisor-Student` đều ghi một dòng "Mở trang sinh viên" vào nhật ký. Mỗi tài khoản với mỗi sinh viên chỉ ghi một lần trong 30 phút (`studentViews` trong `advisors/access.ts`), nên mở thẳng `/dashboard?sv=…` hay gọi API cũng đều được ghi. Khi làm thay sinh viên, nút Đánh giá năng lực, Đánh giá lại và Tạo lộ trình hỏi xác nhận trước (`acting-confirm.tsx`); từ 10/11/2026 cả Lưu thay đổi ở Mục tiêu học tập và Chọn làm vị trí nghề nghiệp mục tiêu ở Định hướng nghề nghiệp (`goalsConfirm`), Sửa kế hoạch ở Kế hoạch học kỳ (một lần cho mỗi lần mở trang, `planConfirm`) và Lưu khảo sát ở Khảo sát định hướng (`surveyConfirm`). Thanh thông báo hiện mã lớp chuẩn (`classCode`).
- **Giao diện của thẻ:** có dải "Bạn đang xem trang của … với tư cách cố vấn học tập" (hoặc "quản trị viên", "Ban chủ nhiệm khoa", theo vai trò của tài khoản) kèm nút "Đóng trang sinh viên", nút này quay về Quản lý sinh viên. Chuông và nút đăng xuất bị ẩn, cùng các nút không được dùng khi làm thay: xóa khảo sát, xóa dữ liệu, hỏi đồng ý. Từ 10/11/2026, Chỉnh sửa thông tin ở Mục tiêu học tập (cả Khám phá vị trí nghề nghiệp trong đó) và Chọn làm vị trí nghề nghiệp mục tiêu dùng được như ở trang của sinh viên. Kế hoạch học kỳ hiện như cũ, chỉ xem, cho đến khi bấm Sửa kế hoạch và xác nhận; sau đó sửa được như sinh viên. Khảo sát định hướng có Chỉnh sửa khảo sát (Làm khảo sát thay sinh viên khi chưa có); biểu mẫu không có ô đồng ý mà có dòng "Bạn làm khảo sát thay sinh viên; sinh viên sẽ nhận thông báo và có thể sửa lại.", không có Xóa câu trả lời. Dòng "Cập nhật lúc" của khảo sát do cán bộ làm thay ghi thêm "do cố vấn học tập làm thay" (hoặc "do cán bộ Khoa làm thay"), ở trang của sinh viên lẫn khi làm thay. Thanh Hồ sơ của sinh viên lấy mục còn thiếu đầu tiên làm bước tiếp theo, cả khảo sát. Các dòng ghi chú của thẻ nói với người đang xem ("bạn chỉ xem").

## Kiểm thử (03/11/2026)
- **Tự động:** API 1620 test, web 604 test.
- **Trên schema local `e2e_k26k31`** (tài khoản giả "Cố vấn Thử nghiệm" phụ trách 71K29CNTT99 và 71K31CNTT99):
  - 32 bước API: quyền, phạm vi, làm thay, thông báo, nhật ký, import và chuyển lớp;
  - Trợ lý AI và import bảng điểm làm thay;
  - 15 bước giao diện trên Chrome headless.
- **Script:** thư mục scratchpad `advisors/` (prep, api-check, assistant-check, upload-check, ui-check).

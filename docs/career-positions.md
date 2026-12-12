# Vị trí nghề nghiệp — AD-CAREER-01..07

Danh mục ban đầu gồm 20 vị trí. Tên và kỹ năng là dữ liệu khởi tạo có thể chỉnh sửa, chưa phải bộ tiêu chí đánh giá năng lực hay yêu cầu tuyển dụng.

| Tiếng Việt | English |
| --- | --- |
| Lập trình viên giao diện web | Frontend Developer |
| Lập trình viên phía máy chủ | Backend Developer |
| Lập trình viên toàn diện | Full-stack Developer |
| Lập trình viên ứng dụng di động | Mobile Developer |
| Lập trình viên trò chơi | Game Developer |
| Kỹ sư phần mềm | Software Engineer |
| Kỹ sư dữ liệu | Data Engineer |
| Chuyên viên phân tích dữ liệu | Data Analyst |
| Nhà khoa học dữ liệu | Data Scientist |
| Kỹ sư học máy | Machine Learning Engineer |
| Kỹ sư trí tuệ nhân tạo | AI Engineer |
| Chuyên viên phân tích an toàn thông tin | Cybersecurity Analyst |
| Chuyên viên kiểm thử xâm nhập | Penetration Tester |
| Kỹ sư DevOps | DevOps Engineer |
| Kỹ sư điện toán đám mây | Cloud Engineer |
| Kỹ sư mạng | Network Engineer |
| Quản trị viên hệ thống | System Administrator |
| Kỹ sư kiểm thử phần mềm | QA/Test Engineer |
| Chuyên viên phân tích nghiệp vụ CNTT | IT Business Analyst |
| Nhà thiết kế trải nghiệm và giao diện | UX/UI Designer |

Quản trị viên, Ban chủ nhiệm khoa, trưởng/phó bộ môn và giảng viên đều được thêm/sửa/xóa và import dữ liệu nghề nghiệp. Chỉ Quản trị viên được phân quyền tài khoản. Xóa là ngừng hiển thị trong danh sách chọn mới, giữ liên kết với hồ sơ đã chọn. Sinh viên chọn một vị trí hoặc bỏ chọn; vị trí đã chọn là mục tiêu nghề nghiệp, không còn ô mục tiêu nhập tay. Lớp học chỉ xem, không cho sinh viên chỉnh sửa. Không tự ánh xạ văn bản cũ sang vị trí để tránh đoán sai.

Migration `014_career_positions.sql` tạo danh mục và thêm liên kết từ hồ sơ; 20 vị trí chỉ khởi tạo một lần, không tự phục hồi vị trí đã xóa khi khởi động.

## Thay đổi danh mục trên production

- 23/10/2026 (sáng): khi dọn kỹ năng theo CTĐT, đã xóa ba nghề vì kỹ năng cốt lõi của chúng không có môn nào dạy: NN005 Kỹ sư DevOps, NN016 Lập trình viên trò chơi, NN020 Quản trị viên hệ thống (xem `docs/competency-management.md`). Sau lần dọn này còn 18 nghề trong 7 lĩnh vực.
- 23/10/2026 (tối): theo yêu cầu "Kiểm tra coi Vị trí nghề nghiệp vậy đủ chưa nếu chưa đủ thì thêm vài nghề nữa dựa vào các kỹ năng tôi đã liên kết ở cấu hình môn học", script `output/career-add-2026-10-23/add-careers.mjs` thêm 8 nghề. Script có hai chế độ: `dry` chạy thử rồi hoàn tác, `apply` mới ghi và lưu bản sao lưu vào `output/supabase-backup-2026-10-23-career-add.json`.
  - Mỗi nghề dựa trên các kỹ năng đã có môn dạy (cấu hình môn học đang áp dụng, trọng số lớn hơn 0) nhưng trước đó chưa nghề nào dùng.
  - Kỹ năng gắn dấu * là Bắt buộc, còn lại là Ưu tiên. Mã nghề do hệ thống tự cấp. Người dùng đã chạy `apply` cùng ngày, các nghề nhận mã NN031–NN038. Các số NN023–NN030 đã bị lần chạy thử dùng mất, vì bộ đếm mã (sequence) không quay lại khi giao dịch hoàn tác; mã nghề không sửa hay dùng lại được, nên để nguyên.

| Nghề | English | Lĩnh vực | Kỹ năng (* bắt buộc) |
| --- | --- | --- | --- |
| Quản trị viên cơ sở dữ liệu | Database Administrator | Dữ liệu & Trí tuệ nhân tạo | Thiết kế cơ sở dữ liệu*, SQL*, Quản trị cơ sở dữ liệu SQL Server*, Lập trình với cơ sở dữ liệu, Bảo mật hệ thống thông tin |
| Kỹ sư thị giác máy tính | Computer Vision Engineer | Dữ liệu & Trí tuệ nhân tạo | Xử lý ảnh và thị giác máy tính*, Deep learning*, Python*, Machine learning, Đánh giá mô hình, Thực nghiệm |
| Kỹ sư IoT và hệ thống nhúng | IoT and Embedded Systems Engineer | Hạ tầng & Điện toán đám mây | Lập trình hệ thống nhúng và IoT (ESP32)*, Mạng máy tính*, TCP/IP, Linux, Python |
| Quản lý dự án phần mềm | Software Project Manager | Nghiệp vụ & Thiết kế | Quản lý dự án phần mềm*, Vận dụng quy trình phát triển phần mềm*, Phân tích yêu cầu, Giao tiếp, Làm việc nhóm |
| Chuyên viên thương mại điện tử và SEO | E-commerce and SEO Specialist | Nghiệp vụ & Thiết kế | Vận dụng thương mại điện tử*, Tối ưu hóa công cụ tìm kiếm (SEO)*, Phân tích dữ liệu, User research, Trực quan hóa dữ liệu |
| Chuyên viên hệ thống thông tin quản lý | Management Information Systems Specialist | Nghiệp vụ & Thiết kế | Quản trị dữ liệu và thông tin số*, Thiết kế hệ hỗ trợ quyết định*, Phân tích yêu cầu, Thiết kế cơ sở dữ liệu, Phân tích dữ liệu |
| Lập trình viên Java | Java Developer | Phát triển phần mềm | Lập trình Java*, Phát triển ứng dụng với Spring Boot*, Lập trình hướng đối tượng*, SQL, Lập trình với cơ sở dữ liệu, Git |
| Kỹ sư bảo mật dữ liệu | Data Security Engineer | An toàn thông tin | Mã hóa và bảo mật dữ liệu*, Bảo mật hệ thống thông tin*, IAM, Vận dụng công nghệ chuỗi khối |

  - Script cũng bổ sung cho hai nghề có sẵn chính kỹ năng mà tên nghề nói tới: NN001 Chuyên viên kiểm thử xâm nhập thêm **Kiểm thử xâm nhập** (bắt buộc, 9 môn dạy), NN003 Chuyên viên phân tích dữ liệu thêm **Phân tích dữ liệu** (ưu tiên, 14 môn dạy).
  - Kết quả trên production: từ 18 lên 26 nghề, mọi kỹ năng nghề yêu cầu đều có môn dạy.
  - Không thêm lại nghề lập trình trò chơi (kỹ năng Phát triển trò chơi chỉ có 1 môn tự chọn của K26), nghề DevOps và nghề quản trị hệ thống (Linux chỉ có ở CTĐT K26–K28).

- 28/10/2026: **nghề cho ngành HTTT và MMT&TTDL**. Yêu cầu: "thêm nghề nghiệp mới phù hợp với ngành mới và những kĩ năng mình mới thêm nữa đi hạn chế rơi vào kỹ năng mà không môn nào dùng".
  - Script: `output/career-add-2026-10-28/add-careers.mjs`. Bản chạy thử chỉ đọc, không chèn dòng nào, nên không tốn mã NN. Người dùng đồng ý rồi mới chạy `apply`. Bản sao lưu: `output/supabase-backup-2026-10-28-career-add.json`.
  - Kết quả trên production: từ 26 lên 33 nghề, mã NN039–NN045. Không sửa nghề nào có sẵn.
  - Mọi kỹ năng nghề yêu cầu đều có môn dạy. Lần này môn dạy được tính cả bản nháp của Cấu hình môn học, vì 15 kỹ năng mới của hai ngành (thêm ngày 27/10) chỉ có trong 53 bản nháp lưu ngày 28/10. 13 kỹ năng chỉ có môn dạy ở bản nháp. Chúng chỉ được tính vào điểm năng lực sau khi quản trị viên bấm Áp dụng bản nháp.
  - Mỗi nghề có tối đa 3 kỹ năng bắt buộc (*), vì kỹ năng bắt buộc có ngưỡng 85 với sinh viên.

| Mã | Nghề | Tiếng Anh | Lĩnh vực | Kỹ năng (* bắt buộc) |
| --- | --- | --- | --- | --- |
| NN039 | Chuyên viên hệ thống thông tin địa lý (GIS) | GIS Specialist | Dữ liệu & Trí tuệ nhân tạo | Hệ thống thông tin địa lý (GIS)*, Xử lý dữ liệu địa không gian*, Trực quan hóa dữ liệu, Thiết kế cơ sở dữ liệu, Phân tích dữ liệu |
| NN040 | Chuyên viên tư vấn triển khai ERP | ERP Consultant | Nghiệp vụ & Thiết kế | Hoạch định nguồn lực doanh nghiệp (ERP)*, Quản lý quy trình nghiệp vụ*, Phân tích yêu cầu*, Vận dụng nguyên lý kế toán, SQL, Giao tiếp |
| NN041 | Chuyên viên chuyển đổi số | Digital Transformation Specialist | Nghiệp vụ & Thiết kế | Hoạch định chuyển đổi số*, Quản lý quy trình nghiệp vụ*, Quản trị dữ liệu và thông tin số, Phân tích yêu cầu, Quản lý dự án phần mềm |
| NN042 | Quản trị viên hệ thống | System Administrator | Hạ tầng & Điện toán đám mây | Nguyên lý hệ điều hành*, Ảo hóa hệ thống*, Linux*, Mạng máy tính, Network monitoring, Quản lý dịch vụ CNTT |
| NN043 | Chuyên viên điều tra số và phân tích mã độc | Digital Forensics and Malware Analyst | An ninh mạng | Điều tra số*, Phân tích mã độc*, Ứng phó sự cố*, SIEM, TCP/IP |
| NN044 | Chuyên viên quản trị và tuân thủ an toàn thông tin | Information Security Governance and Compliance Specialist | An toàn thông tin | Quản trị và tuân thủ an toàn thông tin*, Bảo mật hệ thống thông tin*, IAM, Ứng phó sự cố, Viết tài liệu |
| NN045 | Lập trình viên ứng dụng mạng | Network Application Developer | Phát triển phần mềm | Lập trình ứng dụng mạng*, TCP/IP*, Mạng máy tính, Lập trình hệ thống nhúng và IoT (ESP32), Lập trình hướng đối tượng |

  - Nghề quản trị hệ thống (NN020) đã bị xóa ngày 23/10 vì khi đó không môn nào dạy kỹ năng của nó. Nay các môn MMT&TTDL dạy Nguyên lý hệ điều hành, Ảo hóa hệ thống và Linux, nên nghề được thêm lại với mã mới NN042.
  - Không gắn vào nghề nào hai kỹ năng nền tảng mới: Kiến trúc máy tính và hợp ngữ, Kỹ thuật truyền số liệu.

## Sử dụng

Ba trang **Lĩnh vực**, **Kỹ năng** và **Nghề nghiệp** nằm trong nhóm **Quản lý nghề nghiệp** trên thanh bên, theo thứ tự thiết lập: lĩnh vực để phân nhóm vị trí, kỹ năng là danh mục dùng chung, rồi nghề nghiệp dùng cả hai. Liên kết kỹ năng được quản lý tại **Nghề nghiệp → Thao tác → Tạo liên kết kỹ năng**. Khung gợi ý cũ trên ba trang đã bỏ ngày 17/10/2026. Mọi mục trong menu **Thao tác** ghi động từ + danh từ (17/10/2026).

- Admin: **Nghề nghiệp** tại `/quantri/vi-tri-nghe-nghiep`. Tìm bằng tên Việt/Anh, mã hoặc kỹ năng; tìm không dấu được hỗ trợ. Bộ lọc **Kỹ năng liên kết** gồm Tất cả, Đã liên kết, Chưa liên kết; áp dụng cùng tìm kiếm và lĩnh vực trước khi phân trang. Chỉ tính liên kết kỹ năng đang sử dụng, không tính yêu cầu văn bản hoặc liên kết đã xóa. Chọn bộ lọc áp dụng ngay và trở về trang 1; **Xóa bộ lọc** đặt lại tất cả lựa chọn.
- Admin: **Lĩnh vực** là mục riêng trong menu trái tại `/quantri/linh-vuc-nghe-nghiep`. Trang này có danh sách, tìm kiếm, thêm, sửa và xóa lĩnh vực; không nằm trong hộp thoại của trang Nghề nghiệp.
- Sinh viên: **Hồ sơ & bảng điểm → Thông tin cá nhân → Chọn nghề mục tiêu**. Chọn một vị trí trong danh sách rồi bấm **Lưu mục tiêu** để lưu ngay, hoặc mở yêu cầu/kỹ năng trước khi chọn mục tiêu. Có thể bỏ chọn trong form hồ sơ. Văn bản mục tiêu cũ được giữ trong cơ sở dữ liệu nhưng không hiển thị và không tính vào trạng thái hoàn tất hồ sơ.
- Form tạo vị trí chỉ nhập tên Việt/Anh, lĩnh vực và mô tả; mã được hệ thống tự cấp dạng **NN001, NN002…** và hiển thị trong cột **Mã vị trí** của danh sách. Form chỉnh sửa chỉ xem mã, không được đổi mã. Lưu thành công trở về danh sách. Nút đỏ **Thêm vị trí nghề nghiệp** nằm ở góc phải đầu khung danh sách (17/10/2026: đưa ra khỏi menu **Thao tác**). Mục **Tạo liên kết kỹ năng** trong menu **Thao tác** của từng dòng mở khu vực riêng với vị trí của dòng đã được chọn sẵn, rồi dùng **Tạo liên kết kỹ năng (Thủ công)** để quản lý nội dung, mức yêu cầu và tính chất. Không có nút tạo yêu cầu riêng; các yêu cầu đã có vẫn xem, cập nhật và xóa được.
- Từ 20/10/2026, mô tả lĩnh vực và mô tả kỹ năng tối đa 200 từ; mô tả công việc và mô tả yêu cầu tối đa 400 từ. Ô bắt buộc bị bỏ trống hiện thông báo tiếng Việt ngay dưới ô. Xem `docs/admin-form-checks.md`.

API admin nằm tại `/api/admin/careers`, danh mục cho sinh viên tại `/api/student/careers`. Trường hồ sơ `careerPositionId` lưu UUID của vị trí; bỏ trường này trong yêu cầu cập nhật sẽ giữ nguyên lựa chọn cũ, gửi `null` sẽ bỏ chọn. Không chấp nhận lựa chọn mới trỏ đến vị trí đã xóa. Các thao tác sửa/xóa vị trí kiểm tra phiên bản để tránh ghi đè cập nhật đồng thời.

Migration `021_career_position_codes.sql` đổi các mã vị trí cũ, kể cả vị trí đã ngừng sử dụng, thành NN001… trong cùng transaction. UUID và liên kết hồ sơ/kỹ năng giữ nguyên; phiên bản được đổi để chặn form cũ ghi đè. Sequence cấp mã duy nhất khi tạo đồng thời, không tái sử dụng mã đã xóa; có thể có khoảng trống khi thao tác bị hủy. Từ 1000 trở đi hiển thị NN1000… không cắt bớt chữ số. Database bỏ qua mã do client cũ gửi và giữ nguyên mã khi cập nhật. Tìm kiếm hỗ trợ mã mới. Script tạo dữ liệu demo tra tên tiếng Anh thay vì mã cũ.

Khi deploy với `DATABASE_AUTO_MIGRATE=true`, backend áp dụng migration và khởi tạo danh mục. Không cần tải file hay chạy import cho 20 vị trí ban đầu. Nếu áp dụng migration bằng SQL Editor, ghi phiên bản và checksum chuẩn hóa xuống `schema_migrations` trong cùng transaction để lần deploy sau không chạy lại.

## Lĩnh vực — AD-FIELD-01..04

Mục **Lĩnh vực** trong menu trái mở trang danh sách và tìm kiếm với cột **STT** được cấp tự động. Cột **Thao tác** dùng nút ba chấm dọc; bấm để mở menu **Xem chi tiết**, **Chỉnh sửa lĩnh vực** và **Xóa lĩnh vực**. Nút đỏ **Thêm lĩnh vực** nằm ở góc phải đầu khung danh sách, giống trang Tài khoản (17/10/2026: đưa ra khỏi menu **Thao tác**). Hộp thoại chi tiết hiển thị số thứ tự, tên và mô tả lĩnh vực. Quản trị viên và các vai trò khoa, bộ môn, giảng viên đều có thể thêm, chỉnh sửa tên/mô tả và xóa lĩnh vực. Form chỉ nhập tên và mô tả; hủy hoặc lưu sẽ đóng hộp thoại và giữ danh sách, bộ lọc đang xem.

Migration `015_career_fields.sql` chuyển 6 lĩnh vực hiện có thành danh mục trong database và giữ liên kết với các vị trí đã có. Hai trang quản lý dùng chung dữ liệu lĩnh vực; lưu thay đổi tải lại danh mục, và khi chuyển sang trang Nghề nghiệp, trang này lấy danh mục mới nhất cho bộ lọc, form và nhãn lĩnh vực của các vị trí đã liên kết. Tên lĩnh vực cập nhật cũng xuất hiện trong danh sách chọn nghề nghiệp của sinh viên.

Migration `020_career_field_numbers.sql` đổi mã lĩnh vực cũ thành số `1, 2, 3…` và chuyển các vị trí nghề nghiệp tương ứng trong cùng transaction, kể cả dữ liệu đã ngừng sử dụng. Giữ UUID, tên, mô tả và các liên kết; đổi phiên bản để form đã mở trước migration không ghi đè dữ liệu. Danh sách sắp theo số tăng dần. Database cấp số mới bằng sequence, kể cả khi nhiều người tạo đồng thời; không nhập mã thủ công. Số đã cấp giữ nguyên khi đổi tên hoặc xóa, không cấp lại số đã sử dụng; lưu bị hủy/lỗi cũng có thể để lại khoảng trống giữa các số. Client cũ có gửi mã vẫn tạo được, nhưng mã đó được bỏ qua. Không chấp nhận tên trùng trong các lĩnh vực đang hoạt động. Muốn xóa một lĩnh vực, cần chuyển hoặc xóa các vị trí đang liên kết trước. Xóa lĩnh vực là ngừng sử dụng, giữ dữ liệu lịch sử.

API quản lý gồm `GET/POST /api/admin/careers/fields` và `PATCH/DELETE /api/admin/careers/fields/:id`. Sửa/xóa yêu cầu `x-version`; xóa yêu cầu xác nhận. API kiểm tra vai trò quản lý đang hoạt động, nguồn yêu cầu và liên kết còn sử dụng trước khi thay đổi. Database khóa bản ghi lĩnh vực khi tạo/sửa vị trí và khi xóa lĩnh vực để tránh tạo liên kết đồng thời với thao tác xóa.

## Kỹ năng

Mục **Kỹ năng** tại `/quantri/ky-nang` quản lý danh mục kỹ năng dùng chung trong database: tìm theo tên/mô tả; menu ba chấm dọc ở cột **Thao tác** có **Xem chi tiết**, **Chỉnh sửa kỹ năng** và **Xóa kỹ năng**; nút đỏ **Thêm kỹ năng** nằm ở góc phải đầu khung danh sách. Quản trị viên và các vai trò khoa, bộ môn, giảng viên đều được quản lý. Hủy/Đóng ở trái, Lưu/Xóa ở phải.

Migration `019_career_skill_management.sql` bổ sung mô tả, phiên bản và trạng thái ngừng sử dụng cho kỹ năng hiện có; giữ nguyên danh sách và các liên kết. Đổi tên cập nhật tên kỹ năng ở yêu cầu nghề nghiệp, cache kỹ năng và tìm kiếm của nghề, cùng danh mục sinh viên. Chỉ đổi tiêu đề yêu cầu nếu tiêu đề đang trùng tên kỹ năng cũ; giữ các tiêu đề tùy chỉnh, mô tả, mức yêu cầu và tính chất. Kỹ năng còn liên kết với vị trí đang hoạt động bị chặn xóa; cần vào **Nghề nghiệp**, mở **Thao tác → Tạo liên kết kỹ năng** của vị trí và xóa liên kết trước. Xóa giữ dữ liệu lịch sử và loại kỹ năng khỏi dropdown, không cho liên kết mới bằng ID đã xóa.

API: `GET/POST /api/admin/careers/skills`, `PATCH/DELETE /api/admin/careers/skills/:id`. Tên kỹ năng đang hoạt động không trùng khi bỏ qua chữ hoa/thường. Sửa/xóa kiểm tra `x-version`; xóa yêu cầu xác nhận. Các thao tác ghi kiểm tra lại quyền trong transaction, và dùng chung khóa transaction với thao tác liên kết/đồng bộ kỹ năng để tránh xóa/đổi tên đồng thời gây sai liên kết hoặc cache.

## Yêu cầu nghề nghiệp — AD-REQ-01..08

Trang quản trị có danh sách **Vị trí nghề nghiệp** với menu ba chấm dọc **Xem chi tiết**, **Chỉnh sửa vị trí nghề nghiệp**, **Tạo liên kết kỹ năng** và **Xóa vị trí nghề nghiệp** theo quyền quản lý; nút đỏ **Thêm vị trí nghề nghiệp** nằm ở góc phải đầu khung danh sách. **Xem chi tiết** chỉ xem thông tin nghề và các yêu cầu/kỹ năng; không có nút thêm, chỉnh sửa hay xóa tại đây. **Tạo liên kết kỹ năng** mở khu vực quản lý riêng với vị trí của dòng đã chọn sẵn; ô chọn vị trí vẫn đổi được, lấy từ toàn bộ danh mục, độc lập bộ lọc danh sách. Quản trị viên và các vai trò khoa, bộ môn, giảng viên có thể tạo, chỉnh sửa, xóa liên kết kỹ năng (nút **Tạo liên kết kỹ năng (Thủ công)** và **Tạo liên kết kỹ năng (AI)**) và chỉnh sửa, xóa yêu cầu đã có ở khu vực này. Người có quyền xem vẫn có thể mở chi tiết yêu cầu, tìm kiếm không dấu và lọc theo kỹ năng, mức yêu cầu, loại và tính chất. Chuyển vị trí xóa bộ lọc/phân trang yêu cầu, còn lưu thay đổi giữ vị trí và bộ lọc đang xem. Nút **Trở về danh sách** giữ nguyên bộ lọc/trang của danh sách. Hủy ở trái, lưu/xóa ở phải trong hộp thoại.

Yêu cầu gồm nghề, nội dung, mô tả, mức yêu cầu (chưa xác định/cơ bản/trung cấp/nâng cao) và tính chất bắt buộc/ưu tiên. Khi tạo liên kết, chọn kỹ năng có sẵn (từ 12/12/2026 chỉ chọn được kỹ năng đã có học phần; kỹ năng chưa có môn nào ghi **— Chưa có học phần** và bị khóa, mục **Thêm kỹ năng mới…** đã bỏ vì kỹ năng mới chưa có môn nào). Hộp thoại hiển thị đầy đủ **Kỹ năng đã liên kết** của nghề đang chọn, độc lập bộ lọc/phân trang phía ngoài; danh sách trống ghi **Chưa có kỹ năng nào**. Dropdown đánh dấu kỹ năng đã liên kết; chọn trùng kỹ năng đã liên kết báo **Kỹ năng đã tồn tại** và chặn lưu. Khi chỉnh sửa, giữ kỹ năng của chính liên kết hiện tại vẫn được phép. Backend tiếp tục chặn trùng trong database, kể cả thao tác đồng thời. Một kỹ năng có thể liên kết nhiều nghề với mức yêu cầu khác nhau; mỗi nghề chỉ có một liên kết hoạt động với cùng kỹ năng. Form tự gắn với nghề đang mở; chỉnh sửa cho phép đổi kỹ năng liên kết. Xóa liên kết không xóa kỹ năng dùng chung hoặc các liên kết ở nghề khác.

Từ 12/12/2026 vị trí nghề nghiệp chỉ nhận kỹ năng đã có ít nhất một học phần trong Cấu hình kỹ năng môn học (cấu hình đang áp dụng, trọng số trên 0%, môn của CTĐT hiện hành). Thêm hoặc chuyển một kỹ năng chưa có môn nào, kể cả tên kỹ năng mới gửi qua API, bị từ chối với `skill_not_taught` (409, kèm tên kỹ năng); lưu gợi ý AI cũng vậy, và hộp gợi ý AI khóa các dòng đó với nhãn **Chưa có học phần**. Phía môn học không bỏ được học phần cuối cùng của kỹ năng nghề nghiệp (xem docs/competency-management.md, "Kỹ năng của vị trí nghề nghiệp luôn có học phần").

Migration `016_career_requirements.sql` tạo danh mục kỹ năng và yêu cầu, chuyển kỹ năng tham khảo hiện có thành liên kết với mức chưa xác định và không bắt buộc. Không tự suy đoán trình độ hay yêu cầu tuyển dụng. Các liên kết đồng bộ với danh sách kỹ năng và tìm kiếm ở vị trí nghề nghiệp, gồm danh mục sinh viên. Khi cập nhật nghề qua API cũ có gửi `skills`, các liên kết giữ lại vẫn giữ nguyên mô tả/mức yêu cầu; kỹ năng bỏ khỏi mảng sẽ ngừng liên kết. Nếu không gửi `skills` khi chỉnh sửa nghề, giữ nguyên các liên kết hiện có. Form chỉnh sửa nghề giữ nguyên liên kết; quản lý kỹ năng qua mục **Liên kết kỹ năng** trong menu Thao tác của danh sách.

API: `GET/POST /api/admin/careers/requirements`, `GET/PATCH/DELETE /api/admin/careers/requirements/:id`, và `GET /api/admin/careers/requirements/skills`. Sửa/xóa kiểm tra `x-version`, xóa cần xác nhận. Các thao tác ghi kiểm tra vai trò quản lý đang hoạt động trong transaction và khóa nghề liên quan trước khi đổi dữ liệu. Thay đổi yêu cầu cũng đổi phiên bản nghề để ngăn form cũ ghi đè kỹ năng. Nghề đã xóa không hiện yêu cầu và không cho thêm/sửa/xóa yêu cầu qua danh mục hoạt động.

`career_requirements` cùng liên kết đến `career_skills` là nguồn dữ liệu chuẩn cho yêu cầu của nghề, gồm nội dung, trình độ và tính chất. `career_positions.skills` là mảng tương thích/cache phục vụ tìm kiếm và hiển thị nhanh; không chỉnh sửa trực tiếp trên giao diện. Form tạo và sửa nghề đều không gửi `skills`. API cũ vẫn nhận `skills` để tương thích và đồng bộ các liên kết, không thay đổi metadata của liên kết được giữ lại. Khi xây dựng AI/skill-gap sau này, đọc yêu cầu có cấu trúc từ `career_requirements`, không suy luận yêu cầu/trình độ từ mảng cache.

## Nghề nghiệp trong hồ sơ sinh viên — STU-CAREER-01..04

**Khám phá nghề nghiệp** mở hộp thoại xem danh sách lĩnh vực (tên và mô tả), danh sách vị trí có tìm kiếm/lọc theo lĩnh vực và phân trang. Chọn **Xem yêu cầu** để đọc mô tả công việc cùng nội dung yêu cầu, kỹ năng/công nghệ, mức yêu cầu và tính chất bắt buộc/ưu tiên. **Xem yêu cầu nghề đã chọn** mở trực tiếp nghề mục tiêu hiện có. Nội dung dùng chung dữ liệu đang hoạt động do quản trị viên quản lý, lấy từ `career_requirements`/`career_skills`.

**Chọn nghề mục tiêu** lưu ngay qua API hồ sơ, chỉ gửi `careerPositionId`; không cần bấm thêm **Lưu thay đổi**. Nút hiện trạng thái đang lưu và chặn thao tác lặp. Khi thành công, hộp thoại đóng, hồ sơ cập nhật và hiện thông báo đã lưu mục tiêu. Nếu thất bại, hộp thoại giữ mở, hiển thị lỗi và cho thử lại. Sở thích đã lưu và bản nháp sở thích đang nhập đều được giữ nguyên. Hủy form sau đó chỉ bỏ các chỉnh sửa chưa lưu, không hoàn tác mục tiêu đã lưu. **Bỏ chọn** trong form vẫn lưu qua **Lưu thay đổi**. Nghề đã ngừng sử dụng vẫn được giữ/hiển thị trong hồ sơ cũ, nhưng không có trong danh sách lựa chọn mới và không mở yêu cầu của nghề đã ngừng sử dụng.

`PATCH /api/student/profile` hỗ trợ cập nhật riêng mục tiêu: bỏ `interests` sẽ giữ nguyên sở thích trong cơ sở dữ liệu; gửi chuỗi hoặc `null` vẫn cập nhật/xóa sở thích như trước. Kiểm tra nghề đang hoạt động và giao dịch giữ nguyên để không ghi thay đổi khi nghề không khả dụng.

API đọc: `GET /api/student/careers/fields`, `GET /api/student/careers?q=...&category=...`, `GET /api/student/careers/:id`. Chi tiết chỉ trả thông tin nghề và các yêu cầu hoạt động, không trả phiên bản quản trị hay số sinh viên. API kiểm tra đăng nhập/tài khoản hoạt động, loại bỏ nghề/lĩnh vực đã xóa và từ chối mọi thao tác ghi vào danh mục qua tuyến sinh viên.

## Kiểm tra

Test API nằm trong `apps/api/src/careers/router.test.ts`, `apps/api/src/careers/requirements.test.ts`, `apps/api/src/careers/skills.test.ts` và `apps/api/src/student/career-profile.test.ts`. Sau khi build, chạy `node scripts/verify-careers.mjs` để kiểm tra migration, CRUD, tìm kiếm, quyền truy cập, đồng bộ yêu cầu/kỹ năng, thao tác kỹ năng đồng thời và lựa chọn hồ sơ trên PostgreSQL localhost. Script chỉ ghi vào schema thử nghiệm riêng và dọn schema khi kết thúc; từ chối URL database từ xa. Thêm `--ui` để giữ fixture giao diện, kết thúc bằng Ctrl+C để dọn dữ liệu thử nghiệm.

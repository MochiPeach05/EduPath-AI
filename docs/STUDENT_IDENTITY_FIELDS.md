# Thông tin sinh viên từ tên Microsoft

Mẫu `2374802010078 - Nguyễn Bảo Duy - 71K29CNTT08` được tách thành MSSV `2374802010078`, họ tên `Nguyễn Bảo Duy`, khóa `K29`, lớp `CNTT08`, năm nhập học `2023`.

Migration 005 thêm `full_name`, `cohort_code`, `class_name` vào `student_profiles`; dùng lại `student_code` và `cohort_year`. Năm nhập học = số khóa + 1994, áp dụng từ K27. Tiền tố `71` không thuộc tên lớp. Không suy ra học kỳ hiện tại.

Migration bổ sung hồ sơ từ tên của tài khoản hiện có và tạo trigger cho những lần tạo/cập nhật tên Microsoft tiếp theo. Chỉ các tên khớp đầy đủ mẫu được xử lý (từ migration 076, tên chưa có lớp cũng được đọc, xem mục cuối); dữ liệu hồ sơ đã có không bị ghi đè. Tên gốc trong `users.display_name` được giữ lại. Hồ sơ mới vẫn chưa hoàn tất onboarding.

Nếu MSSV đã thuộc danh tính khác, không gộp tài khoản và không gán lại MSSV đó; các thông tin còn lại vẫn được bổ sung. Migration 006 thu hồi quyền gọi các hàm đồng bộ từ các vai trò Data API của Supabase nếu tồn tại.

API hồ sơ trả tên đã tách, khóa và lớp. Danh sách và hộp thoại chi tiết cùng hiển thị các trường này; tìm kiếm hỗ trợ khóa/lớp và bộ lọc năm nhập học dùng dữ liệu đã lưu.

Đã áp dụng migration trên PostgreSQL local. Không chạy build hoặc test theo yêu cầu. Supabase cần áp dụng migration khi Render triển khai với `DATABASE_AUTO_MIGRATE=true`.

## Tên tài khoản K26 (từ 23/10/2026, migration 044)

Theo yêu cầu "Sửa lại cái cách tách tên từ tên sinh viên lấy khóa với lớp của riêng k26 nó đang dùng cách khác", hàm `edupath_fill_student_identity` đọc thêm dạng tên của K26: `207CT12345 - Họ Tên - K26T-IT11`. Mã sinh viên có chữ (`207CT…`, `207LH…`). Lớp bắt đầu bằng khóa và có gạch nối, ví dụ `K26T-IT11`, `K26D-LH07`, `K26DB-IT1`.

- Tên dạng này cho MSSV `207CT12345`, khóa `K26`, lớp là phần **sau dấu gạch** (`IT11`, `LH07`, `IT1`), năm nhập học 2020 (khóa + 1994 như trước). Chữ trước dấu gạch (T, D, DB trong `K26T`, `K26D`, `K26DB`) thuộc phần khóa, không thuộc lớp. Khóa vẫn lưu `K26` vì CTĐT, kế hoạch và tiêu chuẩn tốt nghiệp đều tra theo `K26`, giống như `71K29CNTT08` cho khóa `K29`. Migration 044 lúc đầu ghi lớp cả phần chữ khóa (`T-IT11`). Migration 045 (yêu cầu "trước dấu - là chữ T như K26T thì nó vẫn là khóa học chỉ sau dấu - mới là lớp học") sửa hàm và đổi các lớp đã lỡ ghi như vậy.
- Dạng của K27 trở đi giữ nguyên. Mức khóa nhỏ nhất hạ từ K27 xuống K20.
- Quy tắc điền giữ như migration 005: chỉ điền ô còn trống, không gán MSSV đang thuộc tài khoản khác. Migration chạy lại cho mọi tài khoản đã có, nên sinh viên K26 đã đăng nhập trước đó được điền khóa và lớp ngay khi triển khai.
- Kiểm tra: `node scripts/verify-student-identity.mjs` chạy toàn bộ migration trong schema tạm của PostgreSQL local. Script dùng tên và mã giả, kiểm tra dạng K29, ba dạng K26, tên sai dạng, việc giữ ô đã có và MSSV trùng.

## Ngành của sinh viên (từ 27/10/2026, migration 052)

Khoa có ba ngành riêng, không phải chuyên ngành của CNTT (người dùng 26/10/2026: "CNTT, HTTT và MMT & TTDT là 3 ngành khác nhau"). Ngành lấy từ mã ngành nằm trong MSSV (người dùng 27/10/2026: "Điền ngành đúng nè").

- `student_profiles.major_code` là mã ngành 7 chữ số: chữ số thứ 3–9 của MSSV 12–14 chữ số. Ví dụ `2374802010145` → `7480201`. Các mã đã biết: `7480201` Công nghệ thông tin, `7480104` Hệ thống thông tin, `7480102` Mạng máy tính và truyền thông dữ liệu (`apps/api/src/curricula/majors.ts`, web `majors.ts`).
- MSSV K26 dạng `207CT…` là Công nghệ thông tin. Dạng khác (`207LH…`) chưa biết ngành nên để trống.
- Migration điền ngành cho hồ sơ đã có. Trigger `student_profiles_fill_major` điền khi hồ sơ chưa có ngành hoặc khi MSSV đổi. Ngành đã có không bị ghi đè trong trường hợp khác.
- Hồ sơ sinh viên (Thông tin học tập, dải thông tin ở Tổng quan) và chi tiết sinh viên của quản trị viên hiển thị **Ngành**.
- CTĐT, KHĐT và tiêu chuẩn xét tốt nghiệp của sinh viên được chọn theo khóa và ngành (xem `docs/curriculum-guide.md`).
- Kiểm tra: `node scripts/verify-student-identity.mjs` có thêm các ca: ba ngành, `207CT…`, `207LH…`, hồ sơ có trước migration và đổi MSSV.

## MSSV 14 ký tự của sinh viên quốc tế (từ 16/12/2026, migration 074)

Danh sách lớp của trường có sinh viên mang MSSV 14 ký tự: 9 chữ số, 2 chữ cái (`IS`), 3 chữ số, ví dụ dạng `237480201IS999`. Người dùng xác nhận: "Có nó cũng là một sinh viên và mã đó có tồn tại á".

- `edupath_fill_student_identity` đọc tên `237480201IS999 - Họ Tên - 71K27CNTT01` như dạng K27 trở đi: MSSV (ghi chữ hoa), họ tên, khóa `K27`, lớp `CNTT01`, năm nhập học 2021.
- `edupath_major_of`: ngành là chữ số thứ 3–9 của MSSV này, giống MSSV 13 chữ số (`237480201IS999` → `7480201`). Hai MSSV 14 ký tự trong 8 danh sách thật đều có mã ngành ở đúng vị trí này (chỉ đếm, không ghi mã).
- `ad_class_students` (danh sách lớp, migration 065) nhận dạng MSSV này; bộ đọc danh sách lớp (`apps/api/src/advisors/roster.ts`, `STUDENT_CODE`) cũng vậy, kể cả khi tệp ghi chữ thường.
- Migration chạy lại cho các tài khoản đã đăng nhập có tên dạng này (chỉ điền ô còn trống như 005, 044), rồi điền ngành.
- Kiểm tra: `node scripts/verify-student-identity.mjs` (tài khoản có trước 074, hai tên mới, chữ thường, sai dạng 8 + 2 + 3 và 9 + 2 + 4 ký tự, ngành) và `node scripts/verify-class-rosters.mjs` (import rồi đăng nhập lần đầu: hồ sơ có MSSV, khóa, lớp, ngành và được ghép với dòng của danh sách lớp).

## Tên chưa có lớp (từ 29/12/2026, migration 076)

Tân sinh viên K32 đăng nhập với tên Microsoft chỉ có `MSSV - Họ tên`, chưa có lớp. Hàm cũ đòi đủ ba phần nên không điền gì: danh sách sinh viên hiện "Chưa cập nhật", "—" và "Chưa có hồ sơ". Người dùng: "sao không lấy được các thông tin cơ bản đi khác ngành nhưng thông tin cơ bản phải lấy được chứ". Nguyên nhân là tên thiếu lớp, không phải khác ngành.

- `edupath_fill_student_identity` đọc thêm tên không có lớp, và tên có lớp viết theo dạng lạ. Ví dụ `2673201049999 - Họ Tên` cho MSSV `2673201049999`, họ tên, khóa `K32`, năm nhập học 2026 và ngành `7320104`. Lớp để trống.
- Năm nhập học là hai chữ số đầu của MSSV. Khóa là hai số đó cộng 6 (21 → K27, 26 → K32; `207CT…` → K26). Nếu lớp viết theo dạng lạ nhưng có số khóa (`71K32-ABC`) thì lấy khóa ở lớp.
- Chỉ nhận MSSV thuộc ba dạng của trường, có chữ số thứ ba là 7 (mã ngành đại học) và khóa đã nhập học. Số khác ở đầu tên (số điện thoại, mã phòng) không được coi là MSSV.
- Khi trường thêm lớp vào tên Microsoft, lần đăng nhập kế tiếp điền lớp, đồng thời lấy khóa và năm nhập học theo lớp đó (sinh viên chuyển khóa giữ MSSV cũ).
- Lần đăng nhập không mang thông tin mới không ghi lại hồ sơ, nên "Cập nhật hồ sơ gần nhất" không đổi.
- Migration điền ngay cho các tài khoản đã đăng nhập còn thiếu thông tin. Các hồ sơ đủ thông tin không bị đụng tới.
- Kiểm tra: `node scripts/verify-student-identity.mjs` (tài khoản có trước 076, tên không có lớp của ba dạng MSSV, lớp dạng lạ, tên sai dạng, đăng nhập lại, có lớp sau, chuyển khóa, MSSV trùng, ngành).

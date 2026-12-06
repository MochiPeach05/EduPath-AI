# Thông báo (STU-PROG-04…09) và thông báo của Khoa (AD-NOTI-01…06)

Người dùng (30/10/2026): thông báo gồm "AI đã chạy xong ở mục này…, thông báo trễ so với kế hoạch… và nhiều thông báo khác nữa"; Khoa gửi được thông báo, "tương lai sẽ làm thêm chức năng gửi về mail thật của sinh viên luôn nữa cơ mà không phải hiện tại"; bỏ chức năng tìm kiếm thông báo, gộp vào lọc; thông báo chỉ ở chuông.

## Dữ liệu (migration 056)
- `stu_notifications`: một dòng mỗi thông báo của một sinh viên: `type` (ai, warn, khoa, sys), `kind`, tiêu đề, nội dung, trang liên quan (`#page`) và nhãn nút, `source_key` (duy nhất theo sinh viên: mỗi sự kiện chỉ báo một lần), `announcement_id`, `read_at`, `deleted_at`.
- `ad_announcements`: thông báo Khoa gửi: tiêu đề, nội dung, trang liên quan, đối tượng `{cohorts, majors}` (mã chương trình), số người nhận, người gửi, `withdrawn_at`.
- Migration 066 (23/11/2026, email và cài đặt): `ad_announcements` thêm `email_requested`, `email_sender_id`, `email_from`; `ad_mail_senders` (quyền gửi thư của từng cán bộ, token cache của MSAL đã mã hóa AES-256-GCM bằng khóa suy ra từ `SESSION_SECRET`, `last_error`); `ad_announcement_emails` (mỗi sinh viên nhận một dòng: địa chỉ, trạng thái `pending`/`sending`/`sent`/`failed`/`cancelled`/`no_address`, số lần thử, mã lỗi); `ad_notification_settings` (loại thông báo tự động bị tắt).
- Migration 067 (23/11/2026, email của thông báo tự động): `ad_notification_settings.email_enabled` và khóa `advisor_action` (chuông luôn bật, chỉ đổi email); `ad_notification_mail` (một dòng: hộp thư của ai gửi email tự động); `stu_notification_emails` (mỗi thông báo tự động được gửi email một dòng: loại, người gửi, địa chỉ, trạng thái, số lần thử, mã lỗi).
- Migration chạy tự động khi Render khởi động (`DATABASE_AUTO_MIGRATE`).

## Ai tạo thông báo (`apps/api/src/notifications/notify.ts`)
| Kind | Khi nào | Mở trang |
| --- | --- | --- |
| transcript_ready / transcript_failed | Bảng điểm PDF đọc xong hoặc lỗi (worker OCR, quá hạn) | Hồ sơ và bảng điểm |
| assessment_comment | Nhận xét AI của Đánh giá năng lực xong | Đánh giá năng lực |
| roadmap_ready / roadmap_failed | Lộ trình AI soạn xong hoặc lỗi | Lộ trình học tập |
| graduation_advice | Lời khuyên xét tốt nghiệp xong | Điều kiện xét tốt nghiệp |
| warning | Một mục mới của "Cảnh báo chậm tiến độ" (`docs/student-overview.md`) | theo mục |
| catalog_updated | Khoa đổi bản hiện hành của CTĐT, KHĐT hoặc tiêu chuẩn xét tốt nghiệp của khóa và ngành sinh viên (nhắc Đánh giá lại) | Đánh giá năng lực |
| announcement | Khoa gửi (AD-NOTI-01) | trang Khoa chọn |
| advisor_action | Cố vấn học tập hoặc cán bộ Khoa làm thay sinh viên | trang liên quan |

Cài đặt thông báo (AD-NOTI-06, 23/11/2026, `apps/api/src/notifications/settings.ts`; email theo từng loại thêm cùng tối, xem mục "Email của thông báo tự động"): quản trị viên tắt được 6 loại thông báo tự động (Đọc bảng điểm, Nhận xét năng lực của AI, Lộ trình AI, Nhận xét xét tốt nghiệp của AI, Cảnh báo chậm tiến độ, Khoa cập nhật dữ liệu học tập). `notify()` và `notifyMany()` bỏ qua loại đang tắt ngay trong câu INSERT; tắt chỉ dừng thông báo mới, thông báo đã có vẫn giữ. Thông báo của Khoa và thông báo việc làm thay luôn được ghi (chính sách hứa báo cho sinh viên mỗi khi có người làm thay).

Thông báo được ghi trong cùng giao dịch với công việc khi có thể; lỗi ghi thông báo chỉ được ghi log, không làm hỏng công việc. Câu trả lời của Trợ lý AI không tạo thông báo.

## API sinh viên `/api/student/notifications`
Hợp đồng: `apps/web/src/shared/notification-types.ts`. Danh sách (lọc: tất cả, chưa đọc, Kết quả AI, Cảnh báo, Từ Khoa, Hệ thống), số chưa đọc (chuông đọc lại mỗi 60 giây và khi quay lại tab), đánh dấu đã đọc, chưa đọc, tất cả đã đọc, xóa (xóa mềm) và hoàn tác trong 10 phút.

Mỗi chủ đề chỉ hiện một thông báo, bản mới nhất (`NOTIFICATION_TOPIC` trong `model.ts`, sửa 30/10 sau khi người dùng thấy chuông báo 5 chưa đọc mà danh sách có 2 cặp trùng): mỗi lần đọc bảng điểm, nhận xét năng lực, Lộ trình AI hay tư vấn tốt nghiệp mới thay bản trước; cập nhật danh mục thay bản trước của cùng danh mục và khóa; cảnh báo và thông báo của Khoa chỉ gộp khi trùng cả tiêu đề lẫn nội dung. Số chưa đọc đếm đúng các dòng đó, và khung chuông đưa thông báo chưa đọc lên đầu (`order=unread`), nên số trên chuông luôn bằng số mục chưa đọc. Cảnh báo mới mang tên môn hoặc nhóm trong tiêu đề ("Môn bắt buộc chưa đạt: …").

## Lưu trữ
- Thông báo tự xóa sau 90 ngày; thông báo đã xóa bị xóa hẳn sau 1 ngày, riêng cảnh báo đã xóa được giữ ẩn tới hết 90 ngày để không báo lại.
- Dọn dẹp chạy tối đa mỗi giờ một lần, khi chuông đọc số chưa đọc.
- Chính sách bảo mật chưa nhắc thông báo và thời gian lưu 90 ngày: cần người dùng duyệt nội dung bổ sung.
- Dòng email của thông báo (địa chỉ nhận và kết quả gửi) bị xóa sau 90 ngày, cùng lúc dọn thông báo; chính sách 2026-11-23 có ghi thời gian này.
- Danh sách sinh viên được chọn của một thông báo (`target.students`) cũng chỉ giữ 90 ngày như thông báo trong chuông; sau đó chỉ còn số lượng (`target.picked`), nhãn vẫn là "N sinh viên được chọn" và chi tiết ở trang Đã gửi ghi danh sách đã xóa (rà soát 25/11/2026).

## Khoa gửi thông báo `/api/admin/announcements`
- Chọn đối tượng theo khóa và ngành (danh sách từ hồ sơ sinh viên), xem trước số người nhận, tiêu đề tối đa 120 ký tự, nội dung tối đa 1000 ký tự, trang liên quan.
- Gửi: một giao dịch ghi thông báo của Khoa và thông báo cho từng sinh viên nhận (tài khoản sinh viên đang hoạt động, trừ hộp thư cán bộ).
- Danh sách đã gửi có số đã đọc trên số nhận, sắp xếp theo cột; Thu hồi gỡ thông báo khỏi chuông của mọi sinh viên.
- Kênh email (AD-NOTI-04/05, 23/11/2026): xem mục "Email của thông báo" bên dưới.

## Gửi thông báo: giao diện mới và chọn từng sinh viên (25/11/2026)
Người dùng: "Sửa lại giao diện gửi thông báo đẹp hơn và thêm tính năng có thể gửi tới từng bạn sinh viên mình chọn nữa".
- Trang Gửi thông báo chia 3 bước có số (1 Người nhận, 2 Nội dung, 3 Kênh gửi); cột phải bám theo trang gồm khung Tóm tắt (người nhận, số sinh viên, kênh, email, tiêu đề) với nút Gửi thông báo và Xóa nội dung, và khung Sinh viên sẽ thấy có hai thẻ Chuông và Email (email xem trước đúng như máy chủ viết: tiêu đề "[EduPath AI] …", lời chào, đoạn văn, nút trang liên quan, chân thư). Kênh gửi là hai thẻ: Trong EduPath AI (luôn bật) và Email trường (công tắc). Điện thoại: một cột, Tóm tắt và xem trước nằm sau biểu mẫu.
- Người nhận có hai cách: Theo khóa, ngành (như trước) hoặc Chọn từng sinh viên: ô tìm theo họ tên, MSSV, lớp hoặc địa chỉ (bỏ dấu, không phân biệt hoa thường, đủ mọi từ gõ vào; `GET /api/admin/announcements/students?q=&limit=20`, `apps/api/src/admin/fold-sql.ts`), danh sách đánh dấu (ghi "Chưa có email" khi tài khoản không có địa chỉ), và danh sách đã chọn có nút bỏ từng người hoặc bỏ tất cả; tối đa 200 sinh viên. Chỉ tìm thấy tài khoản sinh viên đang hoạt động, không phải hộp thư cán bộ.
- Gửi: `POST /` nhận `students` (mã tài khoản), không đi cùng khóa hoặc ngành; máy chủ kiểm lại ai còn nhận được và lưu đúng những sinh viên đã nhận trong `target.students` của thông báo; nhãn "3 sinh viên được chọn". Chi tiết thông báo ở trang Đã gửi liệt kê các sinh viên này (`GET /:id/recipients`: họ tên, MSSV, lớp). Nhật ký thao tác ghi "cho 3 sinh viên được chọn", không ghi tên.

## Người gửi: Khoa hoặc EduPath AI (25/11/2026)
Người dùng, khi nhờ gửi nhắc đăng ký học phần HK262: "hãy biến tấu lại nhưng không có xưng là khoa nha là EduPath AI được rồi".
- Bước Nội dung của trang Gửi thông báo có lựa chọn Người gửi: Khoa Công nghệ Thông tin (mặc định) hoặc EduPath AI. Gửi dưới tên EduPath AI thì thông báo trong chuông của sinh viên có loại `sys` ("Hệ thống", biểu tượng i) thay vì `khoa` ("Từ Khoa"), email kết thúc bằng dòng "Thông báo do EduPath AI gửi…" thay vì dòng của Khoa, xem trước và Tóm tắt hiện đúng người gửi, trang Đã gửi gắn nhãn "EduPath AI" và chi tiết ghi Người gửi. Migration 068: cột `ad_announcements.sender` ('khoa' | 'edupath', mặc định 'khoa'). `POST /` nhận `sender`; nhật ký thao tác ghi "… dưới tên EduPath AI".

## Lịch đăng ký học tập: đã gỡ (28/11/2026)
Trang Lịch đăng ký (nhắc sinh viên đăng ký kế hoạch học tập và đăng ký học phần theo từng đợt, commit e5fab1c ngày 25/11) đã gỡ theo yêu cầu người dùng: "Xóa cái lịch đăng ký này đi nó không liên quan gì hết á". Migration 070 xóa bảng `ad_registration_windows`, kind `registration_reminder` và cài đặt `registration`; migration 069 vẫn nằm trong lịch sử. Thông báo nhắc đăng ký HK2 2026–2027 gửi tay lúc 22:40 ngày 25/11/2026 (dưới tên EduPath AI, chỉ trong chuông, 81 sinh viên) là một thông báo thường ở trang Đã gửi, không thuộc tính năng này.

## Email: lịch sử
- 23/11/2026: email gửi qua Microsoft Graph (`Mail.Send` dạng Delegated, xin lúc chạy) từ hộp thư trường của người bấm Gửi; thử thật trên production thành công (trang Microsoft có nút Chấp nhận). Render gói free chặn cổng SMTP (25, 465, 587) từ 26/9/2025 nên mọi cách gửi đều đi qua HTTPS.
- 29/11/2026: chuyển sang Gmail API (người dùng: "tôi muốn chuyển qua dùng gmail"), rồi gỡ hẳn phần gửi qua Microsoft cùng ngày (người dùng: "Xóa phần gửi Microsoft luôn đi xóa hẳn luôn"): bỏ `/api/auth/microsoft/mail-consent` và nhánh email của `/api/auth/microsoft/callback`, `mail-consent-client.ts`, `graph-mail.ts`, `grants.ts`, các route `DELETE /mail-sender` và `POST /settings/mail-sender`, nút "Cho phép gửi từ hộp thư của tôi", "Thu hồi quyền", "Dùng hộp thư của tôi"; migration 072 xóa bảng `ad_mail_senders` (token của Microsoft đã mã hóa). Đăng nhập bằng Microsoft không đổi. Quyền Mail.Send ai đã cấp vẫn ghi trong mục ứng dụng của tài khoản Microsoft đó; gỡ ở đó nếu muốn.

## Email qua Gmail (29/11/2026)
Không dùng mật khẩu Gmail hay mật khẩu ứng dụng: Render gói free chặn SMTP, và mật khẩu cho toàn quyền hộp thư. EduPath AI gọi Gmail API qua OAuth với đúng một quyền `https://www.googleapis.com/auth/gmail.send` (chỉ gửi thư, không đọc được hộp thư) của một hộp thư Gmail riêng của nhóm.
- Google Cloud: dự án riêng, bật Gmail API, Google Auth Platform loại External đã Publish (bản Testing làm refresh token hết hạn sau 7 ngày), OAuth client loại Web với redirect `https://edupath-ai-q28n.onrender.com/api/auth/google/callback`. Render có `GOOGLE_MAIL_CLIENT_ID` và `GOOGLE_MAIL_CLIENT_SECRET` (`apps/api/src/config.ts`); thiếu một trong hai thì máy chủ không gửi email (chỉ chuông; gửi kèm email trả 503 `mail_unavailable`).
- Kết nối một lần ở trang Cài đặt thông báo, khung "Hộp thư gửi email (Gmail)": "Kết nối Gmail" gọi `POST /api/admin/announcements/gmail/connect` (state và PKCE lưu trong `session.gmailConnect`, dùng được 10 phút) rồi mở trang Google. Google trả về `GET /api/auth/google/callback` (`apps/api/src/auth/router.ts`): đổi mã, kiểm tra id_token (email đã xác minh) và quyền gmail.send, lưu refresh token mã hóa AES-256-GCM vào `ad_mail_gmail` (migration 071, một dòng; `apps/api/src/mail/gmail-store.ts`, `grant-crypto.ts`). Kết quả về `/quantri/cai-dat-thong-bao?gmail=connected|denied|expired|signed_out|failed&code=…`. "Ngắt kết nối" (`DELETE /gmail`, có hộp xác nhận) xóa dòng này. Nhật ký thao tác ghi "Kết nối Gmail gửi email" và "Ngắt kết nối Gmail gửi email".
- Gửi (`apps/api/src/mail/gmail.ts`): `POST https://gmail.googleapis.com/gmail/v1/users/me/messages/send`, thư RFC 2822 dạng HTML UTF-8, From "EduPath AI" <địa chỉ Gmail>. Gmail giữ bản sao thư đã gửi trong mục Đã gửi; thư trả lời về hộp thư Gmail. Gmail cá nhân gửi được khoảng 500 người nhận mỗi ngày.
- Google từ chối refresh token (`invalid_grant`: gỡ quyền ở tài khoản Google, đổi mật khẩu…) thì `last_error = grant_required`, thư đến hạn chuyển `failed` và trang hiện "Kết nối lại"; kết nối lại xong bấm "Gửi lại email lỗi".
- Chính sách 2026-11-29 (không hỏi lại, như 2026-11-08): Google (Gmail) thay Microsoft trong mục Đối tác cung cấp dịch vụ cho việc gửi email.

## Khung email (29/11/2026)
Người dùng gửi ảnh một email mẫu ("Tôi muốn giao diện khi người dùng nhận mail phải đẹp như thế này … các bộ khung xung quanh như vậy là mặc định luôn á"), xem bản đầu rồi đổi ý: chỉ giống, không chép, kèm hai email chính thức của trường làm mẫu ("Giao diện tương tự thôi chứ không người ta bảo copy … phần trên thì để logo ở góc thôi không có dấu gạch ngang nữa"). Mọi email (thông báo của Khoa, thông báo tự động, thư thử) dùng chung một khung (`apps/api/src/mail/email-layout.ts`):
- Nền xám, thẻ trắng rộng 600 px bo góc; trên cùng chỉ có logo EduPath AI ở góc trái (không dòng mô tả, không vạch ngang).
- Dòng chữ in hoa nhỏ có màu trên tiêu đề cho biết đây là gì ("THÔNG BÁO CỦA KHOA", "LỘ TRÌNH AI"…; đỏ: thông báo của Khoa hay EduPath AI, xanh lá: đã xong, cam: chưa xong hay cần chú ý, xanh dương: thông tin); tiêu đề; dòng xám người gửi · thời gian ("Khoa Công nghệ Thông tin · 08:30 29/11/2026", "Thông báo tự động · …"); "Xin chào **họ tên**,"; nội dung; nút đỏ canh trái; dòng xám nhỏ.
- Ký tên như email của các phòng ban trong trường: "Thân mến,", tên đơn vị gửi in đỏ đậm (KHOA CÔNG NGHỆ THÔNG TIN, hay EDUPATH AI cho thông báo dưới tên EduPath AI, thông báo tự động và thư thử), email hỗ trợ, "TRƯỜNG ĐẠI HỌC VĂN LANG" và ba cơ sở như chân trang web; dưới cùng dải xanh navy #010433 có logo Văn Lang trắng và "AI ĐỒNG HÀNH · HỌC TẬP BỨT PHÁ".
- Khung không ghi tên Khoa: thông báo gửi dưới tên EduPath AI không được xưng là Khoa (25/11/2026); chỉ dòng chữ trên tiêu đề, dòng người gửi và chữ ký của từng thư ghi người gửi.
- Chỉ dùng bảng và style viết thẳng vào thẻ để Gmail và Outlook hiện giống nhau; ở màn hình điện thoại thẻ co theo chiều rộng.
- Hai logo nằm ngay trong thư (multipart/related, `Content-ID`; `apps/web/public/email-edupath-logo.png`, `email-vlu-logo-white.png`, xem `ASSETS.md`) nên vẫn hiện khi Render đang ngủ và không cần bấm "tải hình ảnh"; kèm bản chữ thuần (multipart/alternative). Đọc không được tệp logo thì thư ghi chữ thay ảnh.
- Thời gian: lúc gửi thông báo (`ad_announcements.created_at`) hay lúc ghi thông báo tự động (`stu_notifications.created_at`); dòng trên tiêu đề theo loại thông báo (`stu_notification_emails.kind`).
- Trang Gửi thông báo, thẻ xem trước Email, vẽ đúng khung này.

## Email của thông báo (AD-NOTI-04, 05; 23/11/2026)
Người dùng duyệt: "Làm cả 04, 05, 06", "Chỉ sinh viên đã có tài khoản", "Cập nhật, không hỏi lại" (chính sách 2026-11-23 thêm dòng email, không hỏi lại sự đồng ý), "Dùng mặc định".
- Trang Gửi thông báo, mục Kênh gửi: ô "Email trường của sinh viên" (dùng được khi Gmail đã kết nối và Google chưa thu hồi; chưa kết nối thì có nút "Mở Cài đặt thông báo"), nút "Gửi email thử cho chính tôi" (`POST /mail-sender/test`: từ Gmail đến địa chỉ của tài khoản đang đăng nhập; gửi bản đang soạn nếu đã có tiêu đề và nội dung).
- Gửi: `POST /api/admin/announcements` với `email: true` (chỉ khi Gmail gửi được, nếu không trả 409 `gmail_required`); cùng giao dịch ghi thông báo, đánh dấu `email_requested` (người gửi, địa chỉ Gmail) và xếp một dòng `ad_announcement_emails` cho mỗi sinh viên nhận (`apps/api/src/mail/outbox.ts`). Địa chỉ là email của tài khoản, không có thì UPN nếu là địa chỉ; tài khoản không có địa chỉ ghi `no_address`.
- Worker (`apps/api/src/mail/worker.ts`) chạy trong tiến trình API mỗi 15 giây: khi có thư đến hạn thì mở Gmail một lần, gửi tối đa 6 thư một lượt cho cả hai hàng đợi và mọi người gửi (khoảng 24 thư mỗi phút), mỗi sinh viên một thư riêng (`apps/api/src/mail/messages.ts`: tiêu đề "[EduPath AI] …", lời chào theo tên, nội dung, nút mở trang liên quan).
- Lỗi tạm (mạng, 401, 408, 429 và các lý do giới hạn của Google, 5xx) thử lại sau 1, 5 rồi 15 phút, tối đa 4 lần; lỗi khác ghi `failed` kèm mã của Gmail. Chưa kết nối Gmail hoặc Google thu hồi quyền (`grant_required`) thì mọi thư đến hạn chuyển `failed`. Thư kẹt ở `sending` quá 10 phút (máy chủ tắt giữa chừng) quay lại hàng đợi; thông báo mà tài khoản người gửi không còn thì thư chuyển `failed` (`sender_missing`).
- Hàng đợi nằm trong cơ sở dữ liệu: Render gói free ngủ sau 15 phút không có truy cập, thư còn lại được gửi tiếp khi máy chủ thức (trang Thông báo đã gửi tự đọc lại mỗi 30 giây nên giữ máy chủ thức khi đang mở).
- Thông báo đã gửi (AD-NOTI-05): cột Email (đã gửi trên số có địa chỉ, đang gửi, lỗi, chưa có email, đã hủy), chi tiết liệt kê thư không đi được và lý do (`GET /:id/emails`), "Gửi lại thư lỗi" xếp lại thư lỗi, gửi từ Gmail (`POST /:id/emails/retry`). Thu hồi thông báo hủy các thư chưa gửi; thư đã gửi không thu hồi được.
- Nhật ký thao tác ghi: gửi thông báo "(kèm email)", gửi email thử, kết nối và ngắt kết nối Gmail, gửi lại email lỗi, cập nhật cài đặt thông báo.
- Không thử với sinh viên thật: kiểm tra bằng "Gửi email thử cho chính tôi".

## Email của thông báo tự động (Cài đặt thông báo, tối 23/11/2026)
Người dùng: "Phần cài đặt thông báo thêm 1 chức năng nữa ngoài có thể cập nhật thông báo cho thông báo ở trang sinh viên thì có thể gửi tới email những thông báo này nữa".
- Trang Cài đặt thông báo có hai cột công tắc: Trong EduPath AI (chuông) và Email, cho 6 loại thông báo tự động và "Việc làm thay sinh viên" (chuông luôn bật, chỉ bật/tắt email). "Thông báo của Khoa" ghi "Chọn khi gửi" vì email chọn ở trang Gửi thông báo. Email mặc định tắt; bật email có hộp xác nhận và cần Gmail đã kết nối; tắt chuông thì email cũng tắt; tắt email hủy các thư chưa gửi của loại đó.
- Tài khoản xếp hàng: hàng đợi email tự động cần một tài khoản đứng tên (`ad_notification_mail`, `nameQueueOwner` trong `apps/api/src/notifications/settings.ts`): quản trị viên đầu tiên kết nối Gmail, bật email hay gửi lại email lỗi; tài khoản đã có thì giữ. Thư vẫn đi từ Gmail.
- Xếp thư: `notify()` và `notifyMany()` sau khi ghi thông báo mới chạy thêm một câu INSERT vào `stu_notification_emails` cho những dòng vừa ghi, chỉ khi loại đó bật email và đã có tài khoản đứng tên (`apps/api/src/mail/notification-outbox.ts`); thông báo trùng source_key không ghi lại nên không gửi email lần hai; thông báo của Khoa không đi đường này.
- Worker dùng chung với email thông báo của Khoa (thông báo của Khoa trước), thử lại và báo lỗi như trên; dọn hàng đợi mỗi phút: thông báo sinh viên đã xóa thì hủy thư, không còn tài khoản đứng tên thì `sender_missing`.
- Thư tự động (`notificationMailMessage`): tiêu đề "[EduPath AI] <tiêu đề thông báo>", lời chào, nội dung, nút như trong chuông ("Mở Lộ trình học tập trên EduPath AI"), dòng cuối ghi thư do EduPath AI gửi tự động.
- Kết quả (AD-NOTI-05): mỗi loại ghi số email 30 ngày qua (đã gửi, đang gửi, lỗi, chưa có email); khung Gmail có tổng và nút "Gửi lại email lỗi (N)" (`POST /settings/retry-emails`). Dòng email bị xóa sau 90 ngày cùng lúc dọn thông báo.

## Giao diện
- Sinh viên: chuông trên thanh đầu trang (`StudentNotifications.tsx`): số chưa đọc, 5 thông báo mới nhất, "Xem tất cả" mở danh sách đầy đủ có lọc, chi tiết, đánh dấu, xóa và hoàn tác.
- Quản trị: nhóm Cấu hình thông báo của menu quản trị (`AnnouncementsManagement.tsx`; tên nhóm trước 25/11/2026 là Quản lý thông báo): Gửi thông báo, Thông báo đã gửi (tên trước 28/11/2026 là Đã gửi), Cài đặt thông báo (`/quantri/cai-dat-thong-bao`: khung Email thông báo tự động, công tắc Trong EduPath AI và Email cho từng loại; chuông của Việc làm thay sinh viên và Thông báo của Khoa hiện "Luôn bật").

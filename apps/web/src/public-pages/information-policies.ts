// The text of "Chính sách bảo mật" and "Điều khoản sử dụng" as the public information page renders it.
import { competencyPolicyCategoryId, supportEmail, surveyPolicyCategoryId } from "./public-links";

// A string renders as a paragraph; a string array renders as a bullet list.
type InformationSection = { title: string; paragraphs: (string | string[])[] };
type InformationCategory = { id: string; label: string; sections: InformationSection[] };
export type PolicyKind = "privacy" | "terms";

export const informationPolicies: Record<PolicyKind, { title: string; categories: InformationCategory[] }> = {
  privacy: {
    title: "Chính sách bảo mật",
    categories: [
      {
        id: "tong-quan",
        label: "Giới thiệu chung",
        sections: [
          {
            title: "Chính sách này dành cho ai?",
            paragraphs: [
              "Chính sách bảo mật này dành cho sinh viên sử dụng EduPath AI, công cụ hỗ trợ học tập và định hướng nghề nghiệp do Khoa Công nghệ Thông tin, Trường Đại học Văn Lang (gọi tắt là Khoa) vận hành.",
              "Chính sách cho bạn biết EduPath AI thu thập những thông tin nào, dùng vào việc gì, ai được xem, lưu trữ trong bao lâu và bạn có những quyền gì đối với dữ liệu của mình."
            ]
          },
          {
            title: "Những điểm chính",
            paragraphs: [[
              "Bạn đăng nhập bằng tài khoản Microsoft của trường. EduPath AI không biết và không lưu mật khẩu của bạn.",
              "Bạn xem được bảng điểm, điểm từng môn và kết quả đánh giá năng lực của mình. Quản trị viên của Khoa Công nghệ Thông tin xem được điểm và kết quả từng môn trong bảng điểm (không gồm tệp PDF) và, từ ngày 31/10/2026, kết quả đánh giá năng lực của bạn (điểm kỹ năng, kỹ năng còn thiếu, nghề mục tiêu và mức phù hợp) trong các báo cáo của Khoa.",
              "Cố vấn học tập được Khoa phân công cho lớp của bạn xem được toàn bộ trang EduPath AI của bạn, trừ thông báo trong chuông và các cuộc trò chuyện Trợ lý AI do bạn tạo, và có thể làm thay bạn một số việc: import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa Kế hoạch học kỳ, làm Khảo sát nhanh, đánh giá năng lực, tạo Lộ trình AI, lời khuyên xét tốt nghiệp và hỏi Trợ lý AI. Khảo sát họ làm thay được dùng cho các chức năng AI của bạn như khảo sát bạn tự làm, cho đến khi bạn sửa lại hoặc rút đồng ý. Quản trị viên của Khoa và Ban chủ nhiệm khoa cũng xem và làm thay được như vậy, với mọi sinh viên. Mỗi việc làm thay đều được ghi lại và bạn nhận thông báo.",
              "Chuyên ngành, vị trí nghề nghiệp mục tiêu, Khảo sát nhanh và bảng điểm do bạn tự cung cấp, và bạn có thể sửa hoặc xóa bất cứ lúc nào. Chỉ chuyên ngành và bảng điểm là cần để bắt đầu; vị trí nghề nghiệp mục tiêu và khảo sát là tùy chọn.",
              "Đánh giá năng lực chỉ chạy khi bạn yêu cầu và đồng ý. Điểm và mức năng lực do hệ thống tính; AI chỉ viết nhận xét để bạn tham khảo.",
              "Lộ trình học tập cho học kỳ tới do AI soạn dùng kết quả đánh giá năng lực và, nếu bạn đã làm và đồng ý, câu trả lời Khảo sát nhanh, khi bạn yêu cầu.",
              "Trợ lý AI chỉ xử lý dữ liệu của bạn khi bạn gửi câu hỏi: trợ lý dùng điểm trong bảng điểm (điểm từng học phần khi bạn hỏi về điểm), kết quả đánh giá năng lực, lộ trình, Khảo sát nhanh (khi bạn đã đồng ý cho khảo sát) và dữ liệu chung của Khoa để trả lời. Câu hỏi và câu trả lời được lưu trong tài khoản của bạn; bạn xóa được bất cứ lúc nào.",
              "Mô hình AI chạy trên Cloudflare Workers AI, không nhận họ tên, mã số sinh viên, email, lớp hay tệp PDF bảng điểm của bạn; Cloudflare không lưu dữ liệu sau khi xử lý xong và không dùng dữ liệu để huấn luyện mô hình AI.",
              "EduPath AI không bán dữ liệu, không hiển thị quảng cáo và không theo dõi bạn trên các trang web khác.",
              "Dữ liệu được lưu trên dịch vụ lưu trữ đám mây, máy chủ có thể đặt ngoài Việt Nam."
            ]]
          },
          {
            title: "Căn cứ pháp lý",
            paragraphs: [
              "Chính sách được xây dựng theo Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định số 356/2025/NĐ-CP quy định chi tiết luật này, cùng có hiệu lực từ ngày 01/01/2026.",
              "Chính sách chỉ áp dụng cho EduPath AI. Tài khoản Microsoft của trường và các hệ thống khác của nhà trường, như cổng đào tạo, thực hiện theo quy định riêng của từng hệ thống."
            ]
          }
        ]
      },
      {
        id: "thong-tin",
        label: "Thông tin được thu thập",
        sections: [
          {
            title: "Thông tin từ tài khoản trường",
            paragraphs: ["Khi bạn đăng nhập, EduPath AI nhận từ tài khoản Microsoft do trường cấp các thông tin: họ tên, email trường, mã số sinh viên, khóa, lớp và năm nhập học. Những thông tin này được điền sẵn vào hồ sơ để bạn không phải nhập lại."]
          },
          {
            // 2026-11-14 (góp ý của GVHD; người dùng: "Sửa thẳng bản 2026-11-10"): the class lists imported ahead of the first
            // sign-in (migration 065, apps/api/src/advisors/roster*.ts). 2026-12-16 (người dùng: "CVHT hay Quản trị viên vẫn có
            // quyền thao tác như các bạn sinh viên khác dù sinh viên đã đăng nhập hay chưa"): they act for the student before
            // that too (migration 075, advisors/repository.ts openListed); amended in place, as on 14/11, without asking again.
            title: "Thông tin từ danh sách lớp của Khoa",
            paragraphs: ["Trước khi bạn đăng nhập lần đầu, cố vấn học tập của lớp bạn, quản trị viên của Khoa hoặc Ban chủ nhiệm khoa có thể nhập danh sách lớp gồm mã số sinh viên, họ và tên, lớp và email trường (nếu có) để theo dõi cả sinh viên chưa dùng EduPath AI. Các thông tin khác trong tệp (ngày sinh, số điện thoại, địa chỉ…) không được lưu. Khi bạn chưa đăng nhập, họ vẫn mở được trang EduPath AI của bạn và làm thay bạn những việc như với sinh viên đã đăng nhập (import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, đánh giá năng lực, tạo Lộ trình AI…): lần đầu mở trang, EduPath AI tạo hồ sơ của bạn từ dòng của bạn trong danh sách lớp. Mỗi việc được ghi vào nhật ký thao tác và báo vào chuông thông báo, bạn xem khi đăng nhập; EduPath AI không gửi email cho bạn trước khi bạn đăng nhập lần đầu. Họ có thể xóa tên bạn khỏi danh sách; khi đó hồ sơ đã tạo cho bạn và mọi việc đã làm thay cũng bị xóa. Khi bạn đăng nhập lần đầu, tài khoản được ghép với dòng này và hồ sơ đó theo mã số sinh viên, mọi việc đã làm thay là của bạn, và lớp trong danh sách là lớp của bạn ở trang quản trị."]
          },
          {
            title: "Thông tin bạn tự cung cấp",
            paragraphs: [
              [
                "Chuyên ngành bạn chọn khi import bảng điểm (hoặc đổi trên thanh bảng điểm) và vị trí nghề nghiệp mục tiêu bạn chọn ở Định hướng nghề nghiệp. Sở thích bạn đã ghi hoặc chọn trong hồ sơ trước ngày 25/10/2026 được dùng để điền sẵn khảo sát và bị xóa khi bạn lưu khảo sát.",
                "Câu trả lời Khảo sát nhanh (trước đây là Khảo sát định hướng), nếu bạn làm: lĩnh vực quan tâm nhất, mục tiêu sau tốt nghiệp, thời gian tự học mỗi tuần, tiếng Anh chuyên ngành (chọn trong các câu trả lời có sẵn) và thế mạnh của bạn (chọn từ 1 đến 5 công nghệ bạn thành thạo). Từ ngày 14/11/2026, khảo sát không còn hỏi môi trường làm việc, loại hình công ty, việc làm thêm, dẫn dắt nhóm, dự án ngoài môn học, thực tập, sở trường và thành tích; câu trả lời cũ của các câu này không còn được dùng và bị xóa khi bạn lưu lại khảo sát.",
                "Bảng điểm PDF bạn tải lên, cùng các thông tin đọc được từ đó: môn học, số tín chỉ, điểm, kết quả và học kỳ.",
                "Kế hoạch học kỳ bạn lập trên trang Lộ trình học tập."
              ],
              "Bạn quyết định có cung cấp các thông tin này hay không. Xét tốt nghiệp và Đánh giá năng lực cần bảng điểm và chuyên ngành; Khoảng trống kỹ năng cần thêm vị trí nghề nghiệp mục tiêu. Khảo sát nhanh không bắt buộc: không làm, bạn vẫn tạo được Lộ trình AI. Các chức năng tra cứu khác vẫn dùng được."
            ]
          },
          {
            title: "Thông tin được tạo khi bạn đánh giá năng lực",
            paragraphs: ["Mỗi lần bạn đánh giá năng lực, EduPath AI tạo và lưu một kết quả đánh giá từ bảng điểm và hồ sơ của bạn, gồm điểm và mức của từng kỹ năng, nhóm năng lực, mức phù hợp với nghề mục tiêu (nếu bạn đã chọn), các khoảng trống kỹ năng, học phần nên ưu tiên, tiến độ so với kế hoạch đào tạo và điều kiện xét tốt nghiệp, cùng nhận xét do AI viết nếu có."]
          },
          {
            title: "Thông tin được tạo khi bạn lập lộ trình học tập",
            paragraphs: ["Mỗi lần bạn tạo Lộ trình AI, EduPath AI lưu một lộ trình cho học kỳ tới (theo lịch học kỳ dự kiến của trường) gồm học phần nên học, học phần cần cải thiện, kỹ năng nên tự học, kế hoạch theo tháng và lời khuyên do AI viết. Các học phần AI đề xuất được thêm vào Kế hoạch học kỳ của bạn để bạn điều chỉnh."]
          },
          {
            title: "Thông tin được tạo khi bạn dùng Trợ lý AI",
            paragraphs: ["Khi bạn hỏi Trợ lý AI, EduPath AI lưu cuộc trò chuyện của bạn: câu hỏi, câu trả lời, các nguồn được dẫn trong câu trả lời và đánh giá hữu ích hay chưa hữu ích nếu bạn bấm."]
          },
          {
            title: "Thông tin ghi nhận khi bạn sử dụng",
            paragraphs: [[
              "Thời điểm và kết quả các lần đăng nhập, để bảo vệ tài khoản và hỗ trợ bạn khi gặp sự cố đăng nhập.",
              "Thời điểm bạn đồng ý hoặc rút lại sự đồng ý cho việc xử lý bảng điểm, cho việc đánh giá năng lực và cho việc dùng Khảo sát nhanh, cùng phiên bản chính sách bạn đã đồng ý.",
              "Những lần cố vấn học tập của lớp bạn, quản trị viên của Khoa hay Ban chủ nhiệm khoa mở trang của bạn và những việc họ làm thay bạn (tên người làm, việc đã làm và thời điểm)."
            ]]
          },
          {
            title: "Thông tin không thu thập",
            paragraphs: [
              "EduPath AI không yêu cầu bạn cung cấp:",
              [
                "Mật khẩu tài khoản trường.",
                "Số căn cước, số điện thoại, địa chỉ nhà hay thông tin tài khoản ngân hàng.",
                "Thông tin sức khỏe, tôn giáo, quan điểm chính trị hay vị trí địa lý của bạn."
              ]
            ]
          }
        ]
      },
      {
        id: "muc-dich",
        label: "Mục đích sử dụng",
        sections: [
          {
            title: "Thông tin của bạn được dùng để làm gì?",
            paragraphs: [[
              "Đăng nhập và hiển thị hồ sơ của bạn.",
              "Hiển thị bảng điểm và đánh dấu các môn đã đạt, chưa đạt trong chương trình và kế hoạch đào tạo.",
              "Giúp bạn tự kiểm tra tiến độ so với điều kiện xét tốt nghiệp.",
              "Giúp bạn tìm hiểu các vị trí nghề nghiệp và lưu mục tiêu của mình.",
              "Đánh giá năng lực và phân tích khoảng trống kỹ năng so với nghề mục tiêu, khi bạn yêu cầu.",
              "Tạo nhận xét học tập bằng AI cho kết quả đánh giá năng lực của bạn.",
              "Soạn lộ trình học tập cho học kỳ tới bằng AI và đề xuất học phần cho Kế hoạch học kỳ, dựa trên kết quả đánh giá năng lực và Khảo sát nhanh (nếu bạn đã làm), khi bạn yêu cầu.",
              "Trả lời câu hỏi của bạn trong Trợ lý AI, kể cả tra cứu điểm trong bảng điểm, khi bạn gửi câu hỏi.",
              "Giúp Khoa hỗ trợ, tư vấn học tập và quản lý đào tạo.",
              "Gửi thông báo đến chuông thông báo trên EduPath AI và, khi Khoa chọn, đến email trường của bạn: thông báo của Khoa và những loại thông báo tự động Khoa bật gửi email.",
              "Giúp cố vấn học tập của lớp bạn, quản trị viên của Khoa và Ban chủ nhiệm khoa theo dõi và tư vấn học tập cho bạn, kể cả làm thay bạn các việc nêu ở mục Chia sẻ thông tin.",
              "Bảo vệ tài khoản và xử lý khi có sự cố."
            ]]
          },
          {
            title: "Sự đồng ý của bạn",
            paragraphs: [
              "Thông tin từ tài khoản trường là cần thiết để bạn đăng nhập và sử dụng EduPath AI. Chuyên ngành, mục tiêu nghề nghiệp, Khảo sát nhanh và bảng điểm chỉ được xử lý khi chính bạn nhập hoặc tải lên.",
              "Trước khi tải bảng điểm lên, bạn cần tích ô xác nhận đây là bảng điểm của mình và đồng ý để EduPath AI xử lý bảng điểm theo chính sách này. Ô này không được chọn sẵn; nếu bạn không tích, bảng điểm sẽ không được tải lên.",
              "Đánh giá năng lực cần một sự đồng ý riêng. Lần đầu bạn bấm Đánh giá năng lực, EduPath AI sẽ hỏi bạn có đồng ý cho việc đánh giá năng lực và tạo nhận xét bằng AI theo chính sách này hay không; nếu bạn không đồng ý, việc đánh giá sẽ không được thực hiện. Chi tiết xem mục Đánh giá năng lực và AI.",
              "Khảo sát nhanh cũng cần một sự đồng ý riêng: khi lưu khảo sát, bạn tích ô đồng ý để EduPath AI dùng câu trả lời của bạn cho việc tư vấn lộ trình học tập bằng AI. Ô này không được chọn sẵn; nếu bạn không tích, khảo sát sẽ không được lưu. Chi tiết xem mục Khảo sát và lộ trình AI.",
              "Cố vấn học tập của lớp bạn, quản trị viên của Khoa và Ban chủ nhiệm khoa có thể import bảng điểm, làm Khảo sát nhanh, chạy đánh giá năng lực và tạo Lộ trình AI thay bạn để hỗ trợ tư vấn học tập, kể cả khi bạn chưa đồng ý cho các việc này. Việc làm thay không được ghi là bạn đã đồng ý: lần đầu tự tải bảng điểm, tự đánh giá năng lực hay lưu khảo sát, bạn vẫn được hỏi ý kiến như trên. Khảo sát họ làm thay được dùng cho các chức năng AI của bạn như khảo sát bạn tự làm, cho đến khi bạn sửa lại hoặc rút đồng ý. Nếu bạn đã bấm Xóa kết quả đánh giá hoặc Xóa câu trả lời để rút lại sự đồng ý, họ không chạy lại đánh giá hay làm lại khảo sát thay bạn. Bạn vẫn xóa được mọi kết quả họ tạo, như với kết quả của chính bạn.",
              "EduPath AI lưu lại thời điểm bạn đồng ý và phiên bản chính sách bạn đã đồng ý, để làm bằng chứng theo quy định của pháp luật. Khi chính sách được cập nhật, bạn sẽ được đề nghị đồng ý lại ở lần tải bảng điểm, lần đánh giá năng lực hoặc lần lưu khảo sát tiếp theo.",
              "Bạn có thể rút lại sự đồng ý bất cứ lúc nào bằng cách xóa bảng điểm hoặc xóa thông tin đã nhập. Với đánh giá năng lực, bạn bấm Xóa kết quả đánh giá trên trang Đánh giá năng lực, và toàn bộ kết quả đánh giá sẽ bị xóa. Với Khảo sát nhanh, bạn bấm Xóa câu trả lời ở trang Định hướng nghề nghiệp; câu trả lời và các lộ trình AI đã tạo sẽ bị xóa. Thời điểm rút lại cũng được ghi nhận. Việc rút lại không ảnh hưởng đến tính hợp pháp của việc xử lý đã diễn ra trước đó."
            ]
          },
          {
            title: "Những điều EduPath AI không làm",
            paragraphs: [[
              "Không bán, cho thuê hay trao đổi dữ liệu cá nhân của bạn.",
              "Không dùng dữ liệu của bạn để quảng cáo.",
              "Chỉ gửi tới Cloudflare Workers AI phần dữ liệu cần cho từng chức năng AI (và với bản scan, ảnh phần bảng điểm để đọc chữ); không gửi tệp PDF bảng điểm hay dữ liệu học tập của bạn tới dịch vụ AI hay đơn vị nào khác.",
              "Không đưa họ tên, mã số sinh viên, email, lớp hay tệp PDF bảng điểm của bạn vào dữ liệu gửi cho mô hình AI.",
              "Không dùng dữ liệu của bạn cho mục đích khác khi chưa thông báo cho bạn."
            ]]
          }
        ]
      },
      {
        id: "bang-diem",
        label: "Bảng điểm của bạn",
        sections: [
          {
            title: "Bảng điểm được đọc như thế nào?",
            paragraphs: [
              "Sau khi bạn tải lên, EduPath AI tự động đọc tệp PDF để lấy danh sách môn học, số tín chỉ, điểm và kết quả theo từng học kỳ. Tệp chỉ được dùng để tạo bảng điểm trong tài khoản của bạn. Với bản scan hoặc ảnh chụp, ảnh phần bảng điểm (đã cắt bỏ mọi phần bên ngoài bảng) được gửi tới Gemma 4 trên Cloudflare Workers AI để đọc chữ; tệp PDF không được gửi đi.",
              "Việc đọc tự động có thể nhầm, nhất là với ảnh chụp hoặc bản scan. Hãy đối chiếu kết quả với bảng điểm gốc sau mỗi lần tải lên."
            ]
          },
          {
            title: "Ai xem được bảng điểm của bạn?",
            paragraphs: ["Bạn xem được tệp bảng điểm, điểm và kết quả từng môn khi đăng nhập bằng tài khoản của mình. Sinh viên khác không xem được bảng điểm của bạn.", "Quản trị viên của Khoa Công nghệ Thông tin (cán bộ được cấp quyền quản trị EduPath AI) xem được điểm và kết quả từng môn trong bảng điểm của bạn để hỗ trợ học tập và tư vấn. Quản trị viên không sửa được bảng điểm của bạn và chỉ xem được tệp PDF khi mở trang của bạn như cố vấn học tập (xem bên dưới).", "Từ ngày 31/10/2026, tiến độ học tập và điểm trung bình của bạn có trong các báo cáo thống kê của Khoa (kèm họ tên và mã số sinh viên); quản trị viên có thể xuất các báo cáo này ra tệp Excel. Mỗi lần quản trị viên xem bảng điểm của bạn hoặc xuất báo cáo có tên sinh viên đều được ghi vào nhật ký thao tác.", "Cố vấn học tập được Khoa phân công cho lớp của bạn xem được bảng điểm của bạn, kể cả tệp PDF, và có thể tải bảng điểm lên thay bạn; quản trị viên của Khoa và Ban chủ nhiệm khoa cũng làm được như vậy khi mở trang của bạn. Họ không xóa được bảng điểm của bạn."]
          },
          {
            title: "Lưu, thay thế và xóa bảng điểm",
            paragraphs: [
              [
                "Mỗi tài khoản chỉ lưu một bảng điểm. Khi bản mới bạn tải lên được đọc thành công, bản cũ được thay thế.",
                "Bảng điểm được giữ đến khi bạn xóa, thay bằng bản mới hoặc khi tài khoản được xóa.",
                "Khi bạn bấm Xóa bảng điểm, tệp PDF và toàn bộ điểm đã đọc bị xóa; thông tin hồ sơ vẫn được giữ.",
                "Khi bảng điểm bị xóa hoặc được thay bằng bản mới, mọi kết quả đánh giá năng lực tính từ bảng điểm cũ cũng bị xóa."
              ],
              "Bảng điểm đã xóa không khôi phục được, vì vậy hãy luôn tự giữ bản PDF gốc."
            ]
          }
        ]
      },
      {
        id: competencyPolicyCategoryId,
        label: "Đánh giá năng lực và AI",
        sections: [
          {
            title: "Đánh giá năng lực dùng những dữ liệu nào?",
            paragraphs: [
              "Khi bạn bấm Đánh giá năng lực, EduPath AI dùng các thông tin sau để tính kết quả:",
              [
                "Điểm và kết quả các học phần trong bảng điểm bạn đã tải lên.",
                "Khóa và chuyên ngành của bạn, cùng vị trí nghề nghiệp mục tiêu nếu bạn đã chọn.",
                "Chương trình đào tạo, kế hoạch đào tạo và tiêu chuẩn xét tốt nghiệp của khóa bạn, cùng yêu cầu kỹ năng của nghề mục tiêu (nếu có).",
                "Trọng số học phần do Khoa cấu hình, cho biết mỗi học phần rèn luyện từng kỹ năng ở mức nào."
              ],
              "Việc đánh giá chỉ chạy khi bạn yêu cầu; tải bảng điểm lên không tự động tạo kết quả đánh giá."
            ]
          },
          {
            title: "Kết quả được tính như thế nào?",
            paragraphs: [
              "Điểm kỹ năng, mức năng lực, khoảng trống kỹ năng và mức phù hợp với nghề mục tiêu đều do hệ thống tính theo trọng số học phần do Khoa cấu hình. AI không tính và không thay đổi các con số này. Cách tính và các ngưỡng được giải thích ngay trên trang Đánh giá năng lực.",
              "Nếu chương trình đào tạo chưa có học phần nào đo một kỹ năng mà nghề mục tiêu yêu cầu, kỹ năng đó được ghi là Chưa đủ dữ liệu. Điều này không có nghĩa là bạn yếu kỹ năng đó."
            ]
          },
          {
            title: "Về các tính năng AI",
            paragraphs: [
              "Sau khi hệ thống tính xong, EduPath AI tạo thêm một nhận xét học tập bằng mô hình ngôn ngữ Gemma 4 26B trên Cloudflare Workers AI. Nhận xét giúp bạn hiểu kết quả của mình: điểm mạnh nằm ở đâu, khoảng trống nào cần ưu tiên so với nghề mục tiêu (nếu bạn đã chọn), nên chọn học phần nào trong danh sách do hệ thống đưa ra và nên tự học thêm những gì.",
              "Mô hình chạy trên Cloudflare Workers AI và nhận yêu cầu từ máy chủ EduPath AI qua kết nối có xác thực. Cloudflare chỉ xử lý dữ liệu trong lúc tạo kết quả, không lưu lại và không dùng dữ liệu để huấn luyện mô hình AI.",
              "Nhận xét chỉ mang tính tham khảo và có thể chưa chính xác. Quyết định học tập vẫn thuộc về bạn, cùng với giảng viên và cố vấn học tập; hãy đối chiếu với số liệu trên trang trước khi quyết định.",
              "Khi máy chạy mô hình chưa sẵn sàng, bạn vẫn xem được đầy đủ kết quả do hệ thống tính, chỉ chưa có phần nhận xét."
            ]
          },
          {
            title: "Mô hình AI nhận những dữ liệu nào?",
            paragraphs: [
              "Để viết nhận xét, mô hình chỉ nhận:",
              [
                "Mã và tên học phần theo chương trình đào tạo, cùng điểm của bạn ở các học phần đó.",
                "Khóa, chuyên ngành và nghề mục tiêu (nếu có) của bạn.",
                "Các kết quả hệ thống đã tính, như điểm và mức kỹ năng, khoảng trống, học phần gợi ý, tiến độ học tập và cảnh báo dữ liệu."
              ],
              "Mô hình không nhận họ tên, mã số sinh viên, email, lớp hay tệp PDF bảng điểm của bạn; nhận xét học tập cũng không dùng Khảo sát nhanh. Lộ trình AI nhận thêm câu trả lời Khảo sát nhanh nếu bạn đã làm, xem mục Khảo sát và lộ trình AI. Trợ lý AI dùng các kết quả này khi bạn đặt câu hỏi, xem mục Trợ lý AI."
            ]
          },
          {
            title: "Khi nào bạn được hỏi ý kiến?",
            paragraphs: [
              "Đánh giá năng lực cần sự đồng ý riêng, tách biệt với sự đồng ý khi tải bảng điểm. Lần đầu bạn bấm Đánh giá năng lực, EduPath AI sẽ hỏi ý kiến của bạn; bạn cần tích ô đồng ý cho việc đánh giá năng lực và tạo nhận xét bằng AI theo chính sách này. Nếu bạn không đồng ý, việc đánh giá sẽ không được thực hiện.",
              "Khi chính sách được cập nhật, bạn sẽ được hỏi lại ở lần đánh giá tiếp theo. Thời điểm bạn đồng ý hoặc rút lại sự đồng ý, cùng phiên bản chính sách bạn đã đồng ý, đều được ghi nhận."
            ]
          },
          {
            title: "Lưu và xóa kết quả đánh giá",
            paragraphs: [
              [
                "Bạn và cố vấn học tập của lớp bạn xem được kết quả đánh giá và nhận xét AI của bạn; quản trị viên của Khoa xem được kết quả đánh giá trong các báo cáo, và cùng Ban chủ nhiệm khoa xem được cả nhận xét AI khi mở trang của bạn, xem mục Chia sẻ thông tin.",
                "Kết quả được lưu đến khi bạn xóa bảng điểm, thay bằng bảng điểm mới, rút lại sự đồng ý cho đánh giá năng lực hoặc khi tài khoản được xóa.",
                "Mỗi tài khoản giữ tối đa 20 lần đánh giá gần nhất; khi có lần đánh giá mới, lần cũ nhất vượt quá giới hạn này bị xóa.",
                "Dữ liệu gửi cho mô hình AI được xóa sau khi xử lý xong, kể cả khi việc tạo nhận xét bị lỗi hoặc bị hủy; nhận xét được lưu cùng kết quả đánh giá."
              ],
              "Bạn có thể rút lại sự đồng ý bất cứ lúc nào trên trang Đánh giá năng lực. Khi đó, toàn bộ kết quả đánh giá và nhận xét AI của bạn bị xóa và không khôi phục được; hồ sơ và bảng điểm vẫn được giữ."
            ]
          }
        ]
      },
      {
        id: surveyPolicyCategoryId,
        label: "Khảo sát và lộ trình AI",
        sections: [
          {
            title: "Khảo sát nhanh dùng để làm gì?",
            paragraphs: [
              "Khảo sát nhanh ở trang Định hướng nghề nghiệp (trước đây là Khảo sát định hướng trong Hồ sơ và bảng điểm) gồm 5 câu có đáp án cho sẵn: lĩnh vực quan tâm nhất, thế mạnh của bạn (chọn từ 1 đến 5 công nghệ bạn thành thạo), mục tiêu sau tốt nghiệp, thời gian tự học mỗi tuần và tiếng Anh chuyên ngành. EduPath AI dùng các câu trả lời này để gợi ý thêm vị trí nghề nghiệp hợp với sở thích và thế mạnh của bạn, và để lộ trình học tập do AI soạn sát với mục tiêu của bạn, ví dụ chọn bài tập, dự án tự học dựa trên thế mạnh của bạn.",
              "Khảo sát không bắt buộc: không làm, bạn vẫn dùng được mọi trang và vẫn tạo được Lộ trình AI."
            ]
          },
          {
            title: "Lộ trình AI dùng những dữ liệu nào?",
            paragraphs: [
              "Khi bạn bấm Tạo lộ trình, mô hình Gemma 4 26B trên Cloudflare Workers AI soạn lộ trình cho học kỳ tới từ:",
              [
                "Kết quả đánh giá năng lực mới nhất của bạn: mã và tên học phần, điểm, học phần cần học, cần cải thiện, kỹ năng nghề còn thiếu, tiến độ học tập và xét tốt nghiệp.",
                "Khóa, chuyên ngành và nghề mục tiêu (nếu có) của bạn.",
                "Câu trả lời Khảo sát nhanh, nếu bạn đã làm và đồng ý."
              ],
              "Danh sách học phần và kỹ năng do hệ thống tính; AI chọn ưu tiên và viết lời khuyên. Mô hình không nhận họ tên, mã số sinh viên, email, lớp hay tệp PDF bảng điểm của bạn. Lộ trình chỉ để tham khảo; hãy trao đổi với cố vấn học tập và xem lịch đăng ký học phần của trường trước khi đăng ký."
            ]
          },
          {
            title: "Lưu và xóa",
            paragraphs: [[
              "Bạn và cố vấn học tập của lớp bạn xem được câu trả lời khảo sát, kế hoạch học kỳ và lộ trình của bạn; quản trị viên của Khoa và Ban chủ nhiệm khoa cũng xem được khi mở trang của bạn. Họ làm hoặc sửa được khảo sát và kế hoạch học kỳ thay bạn, nhưng không xóa được chúng. Các cán bộ quản lý khác chỉ thấy hồ sơ của bạn đã đầy đủ hay chưa.",
              "Câu trả lời khảo sát được giữ đến khi bạn xóa hoặc khi tài khoản được xóa. Bấm Xóa câu trả lời ở Định hướng nghề nghiệp để xóa chúng; các lộ trình AI đã tạo cũng bị xóa.",
              "Mỗi tài khoản giữ tối đa 5 lộ trình AI gần nhất. Lộ trình đi cùng kết quả đánh giá năng lực tạo ra nó và bị xóa khi kết quả đó bị xóa.",
              "Dữ liệu gửi cho mô hình AI được xóa sau khi soạn xong, kể cả khi việc soạn bị lỗi hoặc bị hủy.",
              "Kế hoạch học kỳ được giữ đến khi bạn xóa hoặc khi tài khoản được xóa."
            ]]
          }
        ]
      },
      {
        id: "tro-ly-ai",
        label: "Trợ lý AI",
        sections: [
          {
            title: "Trợ lý AI dùng những dữ liệu nào?",
            paragraphs: [
              "Khi bạn gửi một câu hỏi, EduPath AI chọn những phần dữ liệu liên quan để mô hình Gemma 4 26B trên Cloudflare Workers AI trả lời:",
              [
                "Câu hỏi của bạn và vài lượt trò chuyện gần nhất trong cùng cuộc trò chuyện.",
                "Kết quả đánh giá năng lực mới nhất của bạn: khóa, chuyên ngành, nghề mục tiêu, mức các kỹ năng, kỹ năng nghề còn thiếu, học phần đang học, cần học, cần cải thiện, tiến độ học tập và xét tốt nghiệp.",
                "Bảng điểm bạn đã tải lên: điểm trung bình và số tín chỉ tích lũy, học phần đang học và học phần chưa đạt; khi câu hỏi nói về điểm, bảng điểm, một học phần hay một học kỳ, thêm điểm của các học phần liên quan (hoặc cả bảng điểm) và các dòng tổng kết in trên bảng điểm.",
                "Lộ trình AI mới nhất của bạn, khi câu hỏi nói về lộ trình hoặc lý do học phần được đề xuất.",
                "Câu trả lời Khảo sát nhanh, chỉ khi bạn đã đồng ý cho việc dùng khảo sát và câu hỏi nói về lộ trình hoặc tự học.",
                "Dữ liệu chung của Khoa: chương trình đào tạo, kế hoạch đào tạo, danh mục kỹ năng và nghề nghiệp, tiêu chuẩn xét tốt nghiệp, hướng dẫn sử dụng EduPath AI và danh sách tài nguyên tự học đã được kiểm tra."
              ],
              "Để tìm phần dữ liệu chung liên quan, câu hỏi được chuyển thành một dãy số bằng mô hình BGE-M3, cũng trên Cloudflare Workers AI. Mô hình không nhận họ tên, mã số sinh viên, email, lớp hay tệp PDF bảng điểm của bạn. Câu trả lời chỉ để tham khảo và có thể chưa chính xác; hãy đối chiếu với số liệu trên trang và trao đổi với cố vấn học tập trước khi quyết định."
            ]
          },
          {
            title: "Lưu và xóa",
            paragraphs: [[
              "Chỉ bạn xem được các cuộc trò chuyện do bạn tạo. Cố vấn học tập của lớp bạn, quản trị viên của Khoa và Ban chủ nhiệm khoa có thể hỏi Trợ lý AI trong tài khoản của bạn; các cuộc trò chuyện đó được ghi là do cố vấn học tập hay cán bộ Khoa tạo và bạn xem được, còn mỗi người chỉ xem được các cuộc trò chuyện mình tạo.",
              "Bạn có thể xóa từng cuộc trò chuyện bất cứ lúc nào; cuộc trò chuyện không có tin nhắn mới trong 90 ngày được tự động xóa, và mọi cuộc trò chuyện bị xóa khi tài khoản được xóa.",
              "Dữ liệu gửi cho mô hình AI được xóa sau khi trả lời xong, kể cả khi việc trả lời bị lỗi; chỉ câu trả lời và các nguồn được dẫn được lưu lại."
            ]]
          }
        ]
      },
      {
        id: "chia-se",
        label: "Chia sẻ thông tin",
        sections: [
          {
            title: "Ai có thể xem thông tin của bạn?",
            paragraphs: [
              "Bạn xem được toàn bộ thông tin của mình. Sinh viên khác không xem được hồ sơ, bảng điểm, kết quả đánh giá năng lực, Khảo sát nhanh hay lộ trình của bạn.",
              "Trong nhà trường, chỉ cán bộ, giảng viên có nhiệm vụ liên quan mới được xem những thông tin hồ sơ cần thiết để hỗ trợ học tập và quản lý đào tạo. Quản trị viên của Khoa Công nghệ Thông tin còn xem được điểm và kết quả từng môn trong bảng điểm của bạn ở trang quản trị (không gồm tệp PDF). Từ ngày 31/10/2026, quản trị viên của Khoa còn xem được tiến độ học tập, kết quả đánh giá năng lực (điểm kỹ năng, kỹ năng còn thiếu, nghề mục tiêu và mức phù hợp) và các môn Lộ trình AI đề xuất cho bạn trong các báo cáo của Khoa, để hỗ trợ học tập. Các báo cáo này không có câu trả lời khảo sát của bạn, và không cán bộ nào được chia sẻ thông tin của bạn ra ngoài. Mỗi lần quản trị viên xem bảng điểm của bạn hoặc xuất báo cáo có tên sinh viên đều được ghi vào nhật ký thao tác.",
              "Cố vấn học tập được Khoa phân công cho lớp của bạn xem được toàn bộ trang EduPath AI của bạn: hồ sơ, bảng điểm (kể cả tệp PDF), Khảo sát nhanh, kết quả đánh giá năng lực, khoảng trống kỹ năng, định hướng nghề nghiệp, lộ trình, kế hoạch học kỳ và xét tốt nghiệp; cố vấn không xem thông báo trong chuông và các cuộc trò chuyện Trợ lý AI do bạn tạo. Cố vấn có thể làm thay bạn: import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa kế hoạch học kỳ, làm Khảo sát nhanh, chạy đánh giá năng lực và tạo lại nhận xét AI, tạo Lộ trình AI, tạo lại lời khuyên xét tốt nghiệp và hỏi Trợ lý AI. Khảo sát cố vấn làm thay được dùng cho các chức năng AI của bạn như khảo sát bạn tự làm, cho đến khi bạn sửa lại hoặc rút đồng ý. Cố vấn không đồng ý hay rút đồng ý và không xóa dữ liệu thay bạn. Mỗi lần cố vấn mở trang của bạn và mỗi việc làm thay đều được ghi vào nhật ký thao tác, và bạn nhận một thông báo trong chuông khi cố vấn làm thay bạn. Cố vấn làm được như vậy cả trước khi bạn đăng nhập lần đầu, khi bạn có trong danh sách lớp của Khoa (mục Thông tin từ danh sách lớp của Khoa). Khi Khoa đổi phân công lớp, cố vấn cũ không còn xem được trang của bạn.",
              "Quản trị viên của Khoa và Ban chủ nhiệm khoa mở được trang EduPath AI của mọi sinh viên theo cách này: xem và làm thay được đúng những việc như cố vấn học tập, với cùng giới hạn. Mỗi lần họ mở trang của bạn và mỗi việc làm thay cũng được ghi vào nhật ký thao tác, và bạn nhận thông báo trong chuông như khi cố vấn làm thay bạn."
            ]
          },
          {
            title: "Đối tác cung cấp dịch vụ",
            paragraphs: [
              "Để EduPath AI hoạt động, nhà trường sử dụng dịch vụ của:",
              [
                "Microsoft: dịch vụ đăng nhập bằng tài khoản trường.",
                "Google (Gmail, từ ngày 29/11/2026): gửi email thông báo đến email trường của bạn từ hộp thư Gmail của EduPath AI; EduPath AI chỉ có quyền gửi thư, không đọc hộp thư này.",
                "Nhà cung cấp dịch vụ lưu trữ đám mây: nơi vận hành EduPath AI và lưu trữ dữ liệu.",
                "Cloudflare (Workers AI, từ ngày 08/11/2026): chạy các mô hình AI và đọc chữ trên bảng điểm dạng scan; chỉ xử lý dữ liệu trong lúc tạo kết quả, không lưu lại và không dùng để huấn luyện mô hình AI."
              ],
              "Các đối tác này chỉ được xử lý dữ liệu trong phạm vi cần thiết để cung cấp dịch vụ cho nhà trường."
            ]
          },
          {
            title: "Nơi chạy mô hình AI",
            paragraphs: ["Từ ngày 08/11/2026, nhận xét, lộ trình AI, lời khuyên xét tốt nghiệp và câu trả lời của Trợ lý AI được tạo bằng mô hình chạy trên Cloudflare Workers AI. Máy chủ EduPath AI chỉ gửi phần dữ liệu nêu ở mục Đánh giá năng lực và AI và mục Khảo sát và lộ trình AI, không gửi họ tên, mã số sinh viên, email hay lớp của bạn; Cloudflare chỉ xử lý dữ liệu trong lúc tạo kết quả, không lưu lại và không dùng để huấn luyện mô hình AI."]
          },
          {
            title: "Khi pháp luật yêu cầu",
            paragraphs: ["Ngoài các trường hợp trên, thông tin của bạn chỉ được cung cấp cho cơ quan nhà nước có thẩm quyền khi pháp luật quy định, hoặc cho bên khác khi có sự đồng ý của bạn."]
          }
        ]
      },
      {
        id: "luu-tru",
        label: "Lưu trữ và bảo mật",
        sections: [
          {
            title: "Dữ liệu được lưu ở đâu?",
            paragraphs: [
              "Dữ liệu của bạn được lưu trên dịch vụ lưu trữ đám mây, và máy chủ có thể đặt ngoài lãnh thổ Việt Nam. Dù dữ liệu được lưu ở đâu, các cam kết và quyền của bạn trong chính sách này vẫn được giữ nguyên.",
              "Riêng phần dữ liệu dùng để tạo nhận xét, lộ trình AI và câu trả lời của Trợ lý AI được xử lý trên Cloudflare Workers AI và không được lưu lại sau khi xử lý xong."
            ]
          },
          {
            title: "Dữ liệu được giữ trong bao lâu?",
            paragraphs: [
              [
                "Thông tin hồ sơ: trong thời gian tài khoản EduPath AI của bạn còn tồn tại.",
                "Bảng điểm: đến khi bạn xóa, thay bằng bản mới hoặc khi tài khoản được xóa.",
                "Kết quả đánh giá năng lực và nhận xét AI: đến khi bạn xóa hoặc thay bảng điểm, rút lại sự đồng ý cho đánh giá năng lực hoặc khi tài khoản được xóa; mỗi tài khoản giữ tối đa 20 lần đánh giá gần nhất.",
                "Câu trả lời Khảo sát nhanh: đến khi bạn xóa hoặc khi tài khoản được xóa.",
                "Lộ trình AI: tối đa 5 lộ trình gần nhất, bị xóa cùng kết quả đánh giá năng lực tạo ra nó hoặc khi bạn xóa câu trả lời khảo sát; kế hoạch học kỳ: đến khi bạn xóa hoặc khi tài khoản được xóa.",
                "Cuộc trò chuyện với Trợ lý AI: đến khi bạn xóa, 90 ngày sau tin nhắn cuối cùng hoặc khi tài khoản được xóa.",
                "Dữ liệu gửi cho mô hình AI: được xóa sau khi xử lý xong.",
                "Lịch sử đăng nhập và lịch sử đồng ý: trong thời gian tài khoản còn tồn tại.",
                "Nhật ký thao tác của cán bộ (xem bảng điểm, xuất báo cáo, mở trang của bạn và việc làm thay bạn): một năm.",
                "Email thông báo: EduPath AI giữ địa chỉ nhận và kết quả gửi 90 ngày; email đã gửi nằm trong hộp thư trường của bạn, có bản sao ở mục Đã gửi của hộp thư Gmail gửi đi, và không thu hồi được."
              ],
              `Khi không còn sử dụng EduPath AI, chẳng hạn sau khi tốt nghiệp, bạn có thể tự xóa bảng điểm và gửi email đến ${supportEmail} để đề nghị xóa tài khoản.`
            ]
          },
          {
            title: "Dữ liệu được bảo vệ thế nào?",
            paragraphs: [
              [
                "Chỉ tài khoản Microsoft của Trường Đại học Văn Lang mới đăng nhập được.",
                "Kết nối giữa trình duyệt và EduPath AI được mã hóa.",
                "Mỗi người chỉ được xem những thông tin phù hợp với nhiệm vụ của mình.",
                "Máy chạy mô hình AI phải xác thực mới nhận được yêu cầu từ EduPath AI.",
                "Phiên đăng nhập tự kết thúc sau một thời gian không sử dụng.",
                "EduPath AI chỉ dùng cookie cần thiết để giữ đăng nhập, không dùng cookie quảng cáo hay công cụ theo dõi."
              ],
              "Không hệ thống nào an toàn tuyệt đối. Nếu xảy ra sự cố làm lộ hoặc mất dữ liệu, nhà trường sẽ khắc phục và thông báo theo quy định của pháp luật."
            ]
          }
        ]
      },
      {
        id: "quyen-cua-ban",
        label: "Quyền của bạn",
        sections: [
          {
            title: "Bạn có những quyền gì?",
            paragraphs: [
              "Theo Luật Bảo vệ dữ liệu cá nhân, bạn có quyền:",
              [
                "Được biết dữ liệu của mình được xử lý như thế nào.",
                "Đồng ý, không đồng ý hoặc rút lại sự đồng ý.",
                "Xem và chỉnh sửa dữ liệu của mình, hoặc yêu cầu chỉnh sửa.",
                "Yêu cầu cung cấp, xóa hoặc hạn chế xử lý dữ liệu, và phản đối việc xử lý.",
                "Khiếu nại, tố cáo, khởi kiện và yêu cầu bồi thường theo quy định của pháp luật.",
                "Yêu cầu áp dụng các biện pháp bảo vệ dữ liệu của mình."
              ]
            ]
          },
          {
            title: "Bạn tự thực hiện trên EduPath AI",
            paragraphs: [[
              "Xem hồ sơ và bảng điểm tại Hồ sơ và bảng điểm.",
              "Chọn hoặc đổi chuyên ngành trên thanh bảng điểm ở Hồ sơ và bảng điểm; chọn hoặc đổi vị trí nghề nghiệp mục tiêu ở Định hướng nghề nghiệp.",
              "Sửa hoặc xóa câu trả lời Khảo sát nhanh ở Định hướng nghề nghiệp.",
              "Thay bảng điểm bằng bản mới hoặc bấm Xóa bảng điểm.",
              "Xem kết quả đánh giá năng lực, hoặc rút lại sự đồng ý để xóa toàn bộ kết quả đánh giá, tại trang Đánh giá năng lực.",
              "Bấm Đăng xuất để kết thúc phiên đăng nhập trên thiết bị."
            ]]
          },
          {
            title: "Gửi yêu cầu qua email",
            paragraphs: [
              `Với những việc bạn chưa tự làm được trên EduPath AI, bạn gửi email đến ${supportEmail}, ví dụ:`,
              [
                "Sửa họ tên, mã số sinh viên, khóa hoặc lớp bị sai.",
                "Nhận bản sao dữ liệu EduPath AI đang lưu về bạn.",
                "Xóa tài khoản cùng toàn bộ hồ sơ, bảng điểm, kết quả đánh giá năng lực, khảo sát, lộ trình và lịch sử liên quan.",
                "Hạn chế hoặc phản đối việc xử lý dữ liệu."
              ],
              "Hãy gửi từ email trường và ghi rõ họ tên, mã số sinh viên cùng nội dung yêu cầu. Yêu cầu của bạn được xử lý trong thời hạn pháp luật quy định; nếu chưa thể thực hiện, nhà trường sẽ cho bạn biết lý do."
            ]
          },
          {
            title: "Trách nhiệm của bạn",
            paragraphs: [[
              "Giữ bí mật mật khẩu và không cho người khác dùng tài khoản của mình.",
              "Cung cấp thông tin chính xác và chỉ tải lên bảng điểm của chính bạn.",
              "Tôn trọng dữ liệu của người khác: không tải lên, không ghi lại và không chia sẻ thông tin của sinh viên khác."
            ]]
          }
        ]
      },
      {
        id: "lien-he",
        label: "Liên hệ và cập nhật",
        sections: [
          {
            title: "Liên hệ và khiếu nại",
            paragraphs: [
              `Nếu có câu hỏi về dữ liệu cá nhân hoặc cho rằng quyền của mình chưa được bảo đảm, hãy gửi email đến ${supportEmail} để được giải đáp.`,
              "Bạn cũng có quyền khiếu nại, tố cáo đến cơ quan nhà nước có thẩm quyền theo quy định của pháp luật."
            ]
          },
          {
            title: "Cập nhật chính sách",
            paragraphs: [
              "Chính sách có thể được cập nhật khi EduPath AI thay đổi chức năng hoặc khi quy định pháp luật thay đổi. Nội dung mới được đăng tại trang này cùng ngày cập nhật.",
              "Nếu thay đổi ảnh hưởng đến cách dữ liệu của bạn được sử dụng, chẳng hạn khi có tính năng AI mới, bạn sẽ được hỏi ý kiến trước khi dữ liệu của mình được xử lý theo cách mới.",
              "Bản cập nhật ngày 11/10/2026 bổ sung tính năng Đánh giá năng lực, nhận xét học tập bằng AI và thông tin chuyên ngành trong hồ sơ.",
              "Bản cập nhật ngày 24/10/2026 bổ sung trang Lộ trình học tập (kế hoạch học kỳ và lộ trình 3 tháng do AI soạn), khảo sát định hướng và thành tích trong hồ sơ, và việc mô hình AI dùng các câu trả lời này để tư vấn lộ trình.",
              "Bản cập nhật ngày 25/10/2026 đưa Thế mạnh của bạn (công nghệ bạn thành thạo, kèm phần tự mô tả) và Sở trường vào Khảo sát định hướng (thay mục Sở thích trong Thông tin cá nhân) và cho Lộ trình AI dùng các phần này; bạn được đề nghị đồng ý lại khi lưu khảo sát.",
              "Bản cập nhật ngày 26/10/2026 cho phép quản trị viên của Khoa Công nghệ Thông tin xem điểm và kết quả từng môn trong bảng điểm (không gồm tệp PDF) của sinh viên, kể cả bảng điểm đã tải lên trước ngày này, để hỗ trợ học tập và tư vấn, và ghi Lộ trình AI theo học kỳ tới của lịch trường thay cho 3 tháng. Sự đồng ý bạn đã đưa ra theo bản ngày 25/10/2026 vẫn còn hiệu lực.",
              "Bản cập nhật ngày 28/10/2026 bổ sung Trợ lý AI: trợ lý trả lời câu hỏi của bạn từ kết quả đánh giá năng lực, lộ trình, khảo sát định hướng (khi bạn đã đồng ý cho khảo sát) và dữ liệu chung của Khoa, và EduPath AI lưu cuộc trò chuyện cho đến khi bạn xóa hoặc 90 ngày sau tin nhắn cuối cùng. Trợ lý chỉ xử lý dữ liệu của bạn khi bạn gửi câu hỏi; sự đồng ý bạn đã đưa ra theo bản ngày 25/10/2026 vẫn còn hiệu lực.",
              "Bản cập nhật ngày 29/10/2026 cho Trợ lý AI dùng điểm trong bảng điểm bạn đã tải lên (không gồm tệp PDF), để bạn tra cứu điểm ngay trong cuộc trò chuyện: với mọi câu hỏi, trợ lý dùng điểm trung bình và số tín chỉ tích lũy, học phần đang học và học phần chưa đạt; khi câu hỏi nói về điểm, trợ lý dùng thêm điểm của các học phần liên quan hoặc cả bảng điểm. Điểm được chép đúng như in trên bảng điểm, không tính lại. Sự đồng ý bạn đã đưa ra theo bản ngày 25/10/2026 vẫn còn hiệu lực.",
              "Bản cập nhật ngày 31/10/2026 cho phép quản trị viên của Khoa Công nghệ Thông tin xem tiến độ học tập, điểm trung bình, kết quả đánh giá năng lực (điểm kỹ năng, kỹ năng còn thiếu, nghề mục tiêu và mức phù hợp) và các môn Lộ trình AI đề xuất cho sinh viên trong các báo cáo thống kê của Khoa (kèm họ tên và mã số sinh viên, xuất được ra tệp Excel), để hỗ trợ học tập. Câu trả lời khảo sát và thành tích không có trong báo cáo. Mỗi lần quản trị viên xem bảng điểm hoặc xuất báo cáo có tên sinh viên đều được ghi vào nhật ký thao tác. Bản này cũng bỏ phần tự mô tả thế mạnh khỏi Khảo sát định hướng: mô tả đã lưu không còn được hiển thị hay dùng cho AI, và được xóa khi bạn lưu lại khảo sát. Sự đồng ý bạn đã đưa ra theo bản ngày 25/10/2026 vẫn còn hiệu lực.",
              "Bản cập nhật ngày 03/11/2026 bổ sung cố vấn học tập: cố vấn được Khoa phân công cho lớp của bạn xem được trang EduPath AI của bạn (trừ thông báo trong chuông và các cuộc trò chuyện Trợ lý AI do bạn tạo) và có thể làm thay bạn việc import bảng điểm, đánh giá năng lực, tạo Lộ trình AI, lời khuyên xét tốt nghiệp và hỏi Trợ lý AI, kể cả khi bạn chưa đồng ý cho các việc này. Quản trị viên của Khoa và Ban chủ nhiệm khoa cũng làm được như vậy với trang của mọi sinh viên. Mỗi việc làm thay được ghi vào nhật ký thao tác và báo cho bạn qua chuông thông báo; bạn vẫn xóa được kết quả. Sự đồng ý bạn đã đưa ra theo bản ngày 25/10/2026 vẫn còn hiệu lực.",
              "Bản cập nhật ngày 10/11/2026 cho phép cố vấn học tập của lớp bạn, quản trị viên của Khoa và Ban chủ nhiệm khoa chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa Kế hoạch học kỳ và làm Khảo sát định hướng thay bạn, có ghi vào nhật ký thao tác và báo cho bạn qua chuông thông báo như các việc làm thay khác. Khảo sát họ làm thay được dùng cho các chức năng AI của bạn như khảo sát bạn tự làm, cho đến khi bạn sửa lại hoặc rút đồng ý. Ngày 14/11/2026, bản này được sửa nội dung mà không cần bạn đồng ý lại, vì EduPath AI thu thập ít hơn và bớt yêu cầu: Khảo sát định hướng thành Khảo sát nhanh ở trang Định hướng nghề nghiệp, còn 5 câu và không bắt buộc; sở trường, thành tích và các câu bỏ đi không còn được hỏi hay gửi cho AI; Lộ trình AI tạo được khi chưa làm khảo sát; Đánh giá năng lực không còn cần vị trí nghề nghiệp mục tiêu. Cũng ngày 14/11/2026, bản này bổ sung mục Thông tin từ danh sách lớp của Khoa: trước khi bạn đăng nhập lần đầu, cố vấn học tập và cán bộ Khoa có thể nhập trước danh sách lớp gồm mã số sinh viên, họ và tên, lớp và email trường của bạn.",
              "Bản cập nhật ngày 23/11/2026 cho phép Khoa gửi thông báo đến email trường của bạn, ngoài chuông thông báo trên EduPath AI: thông báo của Khoa và những loại thông báo tự động Khoa bật gửi email (như đọc xong bảng điểm, Lộ trình AI, cảnh báo chậm tiến độ hay việc cố vấn học tập làm thay bạn). Email được gửi qua Microsoft từ hộp thư trường của cán bộ Khoa, không lưu trong mục Thư đã gửi của họ, và chỉ đến sinh viên đã có tài khoản EduPath AI; thư bạn trả lời sẽ đến hộp thư đó. EduPath AI giữ địa chỉ nhận và kết quả gửi 90 ngày. Bạn không cần đồng ý lại.",
              "Bản cập nhật ngày 29/11/2026 chuyển email thông báo sang hộp thư Gmail của EduPath AI, gửi qua Google, thay cho hộp thư trường của cán bộ Khoa qua Microsoft. EduPath AI chỉ có quyền gửi thư từ hộp thư này, không đọc được thư trong đó; Gmail giữ bản sao thư đã gửi ở mục Đã gửi và thư bạn trả lời sẽ đến hộp thư này. Người nhận, nội dung email và thời gian EduPath AI giữ kết quả gửi (90 ngày) không đổi. Bạn không cần đồng ý lại. Ngày 16/12/2026, bản này được sửa mục Thông tin từ danh sách lớp của Khoa: cố vấn học tập của lớp bạn, quản trị viên của Khoa và Ban chủ nhiệm khoa làm thay được bạn những việc trên cả khi bạn chưa đăng nhập lần đầu, với cùng nhật ký thao tác và thông báo trong chuông, và không gửi email cho bạn trước khi bạn đăng nhập. Bạn không cần đồng ý lại."
            ]
          }
        ]
      }
    ]
  },
  terms: {
    title: "Điều khoản sử dụng",
    categories: [
      {
        id: "gioi-thieu",
        label: "Giới thiệu chung",
        sections: [
          {
            title: "EduPath AI là gì?",
            paragraphs: [
              "EduPath AI là công cụ hỗ trợ học tập do Khoa Công nghệ Thông tin, Trường Đại học Văn Lang vận hành cho sinh viên ngành Công nghệ Thông tin. Bạn có thể theo dõi kết quả học tập, đối chiếu chương trình và kế hoạch đào tạo, tự kiểm tra điều kiện xét tốt nghiệp, tìm hiểu các vị trí nghề nghiệp và đánh giá năng lực của mình so với nghề mục tiêu.",
              "EduPath AI giúp bạn chủ động hơn trong việc học, nhưng không thay thế cổng đào tạo, cố vấn học tập hay các thông báo chính thức của nhà trường."
            ]
          },
          {
            title: "Ai được sử dụng?",
            paragraphs: ["Sinh viên Trường Đại học Văn Lang đăng nhập bằng tài khoản Microsoft do trường cấp (email @vanlanguni.vn). Trang giới thiệu, Câu hỏi thường gặp và trang Chính sách & Điều khoản được xem mà không cần đăng nhập."]
          },
          {
            title: "Chấp nhận điều khoản",
            paragraphs: [
              "Khi đăng nhập và sử dụng EduPath AI, bạn đồng ý tuân theo các điều khoản này, cùng với quy chế của nhà trường và quy định của pháp luật.",
              "Cách EduPath AI thu thập và bảo vệ dữ liệu của bạn được trình bày trong Chính sách bảo mật."
            ]
          }
        ]
      },
      {
        id: "tai-khoan",
        label: "Tài khoản của bạn",
        sections: [
          {
            title: "Đăng nhập bằng tài khoản trường",
            paragraphs: ["Bạn không cần đăng ký hay tạo mật khẩu riêng. Hồ sơ EduPath AI được tạo tự động ở lần đăng nhập đầu tiên. Việc đổi hoặc khôi phục mật khẩu thực hiện qua Microsoft và bộ phận hỗ trợ tài khoản của trường."]
          },
          {
            title: "Giữ an toàn tài khoản",
            paragraphs: [
              [
                "Giữ bí mật mật khẩu và mã xác thực; không đưa cho người khác, kể cả khi nhờ tải bảng điểm giúp.",
                "Không dùng tài khoản của người khác và không cho người khác dùng tài khoản của bạn.",
                "Đăng xuất sau khi dùng máy tính chung ở phòng thực hành hay thư viện.",
                `Báo ngay qua email ${supportEmail} nếu nghi ngờ tài khoản của mình bị người khác sử dụng.`
              ],
              "Nếu bạn để người khác dùng tài khoản của mình, bạn chịu trách nhiệm về những gì họ làm bằng tài khoản đó."
            ]
          },
          {
            title: "Thông tin trong hồ sơ",
            paragraphs: [`Họ tên, mã số sinh viên, khóa và lớp được lấy từ tài khoản trường nên bạn không sửa trực tiếp được. Nếu thông tin bị sai hoặc thiếu, hãy gửi email đến ${supportEmail} để được kiểm tra.`]
          }
        ]
      },
      {
        id: "bang-diem",
        label: "Bảng điểm bạn tải lên",
        sections: [
          {
            title: "Yêu cầu đối với bảng điểm",
            paragraphs: [[
              "Là bảng điểm của chính bạn.",
              "Được xuất từ cổng đào tạo của trường và giữ nguyên nội dung.",
              "Là tệp PDF, tối đa 5 MB, không quá 20 trang và không đặt mật khẩu."
            ]]
          },
          {
            title: "Cam kết của bạn",
            paragraphs: ["Khi tích ô xác nhận trước lúc tải lên, bạn cam kết bảng điểm là của mình và chưa bị chỉnh sửa. Tải lên bảng điểm của người khác là xâm phạm dữ liệu cá nhân của họ; làm giả hoặc sửa bảng điểm có thể bị xử lý theo quy chế của nhà trường và pháp luật."]
          },
          {
            title: "Bảng điểm trên EduPath AI",
            paragraphs: [
              "Bảng điểm do bạn tự tải lên và chưa được nhà trường xác minh. Bảng điểm này chỉ dùng để bạn tự theo dõi việc học, không thay thế bảng điểm chính thức và không dùng làm minh chứng với nhà trường hay đơn vị khác.",
              "Bảng điểm và thông tin bạn cung cấp vẫn thuộc về bạn; bạn có thể thay thế hoặc xóa bất cứ lúc nào."
            ]
          }
        ]
      },
      {
        id: "quy-tac",
        label: "Quy tắc sử dụng",
        sections: [
          {
            title: "Những việc không được làm",
            paragraphs: [[
              "Tìm cách đăng nhập bằng tài khoản của người khác hoặc xem dữ liệu không thuộc về bạn.",
              "Tấn công, dò tìm lỗ hổng, làm quá tải hoặc làm gián đoạn EduPath AI.",
              "Dùng công cụ tự động để thu thập dữ liệu hàng loạt.",
              "Tải lên tệp chứa mã độc, tệp giả mạo hoặc bảng điểm đã bị chỉnh sửa.",
              "Mạo danh sinh viên, giảng viên hay nhà trường.",
              "Ghi vào hồ sơ thông tin của người khác hoặc nội dung xúc phạm, sai sự thật.",
              "Dùng kết quả trên EduPath AI như văn bản xác nhận chính thức của nhà trường."
            ]]
          },
          {
            title: "Khi phát hiện lỗi",
            paragraphs: [`Nếu phát hiện lỗi, nhất là lỗi có thể làm lộ thông tin của người khác, hãy dừng lại, không khai thác hay chia sẻ và báo ngay qua email ${supportEmail}. Mọi hoạt động kiểm thử bảo mật cần được Khoa cho phép trước bằng văn bản.`]
          }
        ]
      },
      {
        id: "ket-qua",
        label: "Giá trị của kết quả",
        sections: [
          {
            title: "Kết quả chỉ để tham khảo",
            paragraphs: [
              "Dấu đạt, chưa đạt trong chương trình và kế hoạch đào tạo, kết quả tự kiểm tra điều kiện xét tốt nghiệp, kết quả đánh giá năng lực và thông tin nghề nghiệp giúp bạn tự theo dõi và định hướng. Đây không phải kết quả chính thức của nhà trường.",
              "Kết quả có thể chưa chính xác nếu bảng điểm thiếu học kỳ, bị đọc sai, hoặc bạn chọn chưa đúng chương trình của khóa và ngành hay chuyên ngành của mình. Kết quả xét tốt nghiệp chính thức do nhà trường công bố.",
              "Kết quả đánh giá năng lực còn phụ thuộc vào trọng số học phần do Khoa cấu hình. Kỹ năng mà chương trình đào tạo chưa có học phần nào đo thì được ghi là Chưa đủ dữ liệu, không có nghĩa là bạn yếu kỹ năng đó."
            ]
          },
          {
            title: "Trước những quyết định quan trọng",
            paragraphs: ["Trước khi đăng ký học phần, thay đổi kế hoạch học tập hay nộp hồ sơ xét tốt nghiệp, hãy đối chiếu với thông báo chính thức của trường và trao đổi với giảng viên hoặc cố vấn học tập. Khi thông tin trên EduPath AI khác với văn bản chính thức, văn bản chính thức được áp dụng."]
          },
          {
            title: "Nhận xét từ AI",
            paragraphs: ["Nhận xét do AI viết trong Đánh giá năng lực, Lộ trình AI và câu trả lời của Trợ lý AI chỉ mang tính tham khảo và có thể chưa chính xác. Chúng không thay thế quyết định của bạn, của giảng viên hay của nhà trường; hãy đối chiếu với số liệu trên trang trước khi làm theo."]
          }
        ]
      },
      {
        id: "dich-vu",
        label: "Dịch vụ và trách nhiệm",
        sections: [
          {
            title: "Cung cấp dịch vụ",
            paragraphs: [
              "Khoa cố gắng duy trì EduPath AI ổn định, nhưng dịch vụ có thể tạm gián đoạn để bảo trì, nâng cấp hoặc khắc phục sự cố. Một số chức năng có thể được bổ sung, thay đổi hoặc ngừng cung cấp.",
              "Nhận xét AI được tạo bằng mô hình chạy trên Cloudflare Workers AI; có lúc bạn phải chờ hoặc tạm thời chưa có nhận xét, khi đó các kết quả do hệ thống tính vẫn hiển thị đầy đủ.",
              "EduPath AI không phải nơi lưu trữ tài liệu lâu dài, vì vậy hãy tự giữ bản PDF bảng điểm gốc của bạn."
            ]
          },
          {
            title: "Quyền sở hữu nội dung",
            paragraphs: ["Giao diện và nội dung do Khoa biên soạn, như chương trình đào tạo, kế hoạch đào tạo và thông tin nghề nghiệp, thuộc Khoa Công nghệ Thông tin, Trường Đại học Văn Lang. Bạn được sử dụng cho việc học tập của bản thân, nhưng không được sao chép hàng loạt hay dùng vào mục đích thương mại."]
          },
          {
            title: "Giới hạn trách nhiệm",
            paragraphs: ["Khoa sẽ kiểm tra và sửa lỗi khi được thông báo. Khoa không chịu trách nhiệm về quyết định bạn đưa ra chỉ dựa trên kết quả tham khảo, kể cả nhận xét do AI viết, mà không đối chiếu nguồn chính thức, hoặc về hậu quả từ việc tải lên bảng điểm không phải của mình, bảng điểm đã bị chỉnh sửa hay từ việc để lộ tài khoản."]
          }
        ]
      },
      {
        id: "vi-pham",
        label: "Vi phạm và thay đổi",
        sections: [
          {
            title: "Xử lý vi phạm",
            paragraphs: [`Nếu vi phạm các điều khoản này, tài khoản của bạn có thể bị tạm khóa và hành vi vi phạm bị xử lý theo quy chế của nhà trường và pháp luật. Nếu cho rằng tài khoản bị khóa nhầm, hãy gửi email đến ${supportEmail} để được xem xét.`]
          },
          {
            title: "Thay đổi điều khoản",
            paragraphs: ["Điều khoản có thể được cập nhật khi EduPath AI thay đổi chức năng. Nội dung mới được đăng tại trang này cùng ngày cập nhật. Với thay đổi quan trọng, như khi có tính năng mới cần dùng dữ liệu của bạn, bạn sẽ được thông báo và hỏi ý kiến ngay trên EduPath AI trước khi dùng tính năng đó."]
          },
          {
            title: "Luật áp dụng và liên hệ",
            paragraphs: [
              "Các điều khoản này được điều chỉnh theo pháp luật Việt Nam. Khi có vướng mắc, hãy trao đổi với Khoa trước; nếu không giải quyết được, bạn có quyền đề nghị cơ quan nhà nước có thẩm quyền giải quyết.",
              `Nếu có câu hỏi, hãy xem Câu hỏi thường gặp hoặc gửi email đến ${supportEmail}.`
            ]
          }
        ]
      }
    ]
  }
};

// The questions and answers of "Câu hỏi thường gặp": the public FAQ page and the landing page show them.
import { supportEmail } from "./public-links";

export type FrequentlyAskedQuestion = {
  question: string;
  answer: string[];
  steps?: string[];
  note?: string;
};

export const frequentlyAskedQuestions: FrequentlyAskedQuestion[] = [
  {
    question: "EduPath AI dành cho ai?",
    answer: [
      "EduPath AI dành cho sinh viên Công nghệ Thông tin tại Trường Đại học Văn Lang muốn theo dõi việc học và chuẩn bị cho nghề nghiệp sau này. Bạn có thể xem mình đã học những môn nào, môn nào còn thiếu và các môn dự kiến trong những học kỳ tiếp theo.",
      "Nếu mới bắt đầu, bạn nên kiểm tra thông tin khóa học, lớp học trong hồ sơ rồi tải bảng điểm lên. Từ đó, khi xem chương trình đào tạo hoặc kế hoạch đào tạo, bạn sẽ thấy kết quả của các môn đã có trong bảng điểm. Bạn cũng có thể tìm hiểu các vị trí nghề nghiệp ở Định hướng nghề nghiệp, chọn một mục tiêu phù hợp với sở thích của mình, rồi xem Khoảng trống kỹ năng để biết kỹ năng hiện tại đã đáp ứng yêu cầu của vị trí đó đến đâu."
    ]
  },
  {
    question: "Tôi cần tài khoản nào để đăng nhập?",
    answer: ["Bạn dùng tài khoản Microsoft do Trường Đại học Văn Lang cấp. Với sinh viên, đây thường là email có đuôi @vanlanguni.vn mà bạn đang sử dụng cho các dịch vụ của trường."],
    steps: [
      "Bấm Đăng nhập trên EduPath AI, rồi bấm Đăng nhập bằng Microsoft.",
      "Ở trang Microsoft, chọn tài khoản của trường hoặc nhập email trường cùng mật khẩu của bạn.",
      "Hoàn thành bước xác nhận của Microsoft nếu được yêu cầu. Sau đó bạn sẽ được đưa về EduPath AI."
    ],
    note: "Nếu trình duyệt đang dùng một tài khoản Microsoft cá nhân, hãy chọn Sử dụng tài khoản khác để nhập email trường. Bạn không cần đăng ký tài khoản hay tạo thêm mật khẩu cho EduPath AI. Nếu quên mật khẩu trường, hãy dùng hướng dẫn khôi phục của Microsoft hoặc liên hệ bộ phận hỗ trợ tài khoản của trường."
  },
  {
    question: "Tôi có thể sử dụng những chức năng học tập nào?",
    answer: [
      "Bạn có thể xem và cập nhật hồ sơ, tải bảng điểm PDF lên, tra cứu chương trình đào tạo, xem kế hoạch đào tạo theo năm học và học kỳ, đối chiếu những nhóm môn cần hoàn thành để xét tốt nghiệp, đồng thời đánh giá năng lực của mình và, khi muốn, so với một vị trí nghề nghiệp mục tiêu.",
      "Sau khi có bảng điểm, cột Kết quả trong chương trình và kế hoạch đào tạo giúp bạn nhận ra môn đã đạt hoặc chưa đạt. Trong phần điều kiện xét tốt nghiệp, bạn có thể xem tiến độ của từng nhóm và số tín chỉ đã đạt. Ở Định hướng nghề nghiệp, bạn có thể xem lĩnh vực và yêu cầu kỹ năng của từng vị trí nghề nghiệp, so sánh các vị trí nghề nghiệp và chọn vị trí nghề nghiệp mục tiêu.",
      "Trong Đánh giá năng lực, bạn xem được điểm từng kỹ năng và nhóm năng lực (cùng mức phù hợp với vị trí nghề nghiệp mục tiêu nếu bạn đã chọn); kỹ năng còn thiếu và học phần nên ưu tiên nằm ở trang Khoảng trống kỹ năng, kèm nhận xét do AI viết để tham khảo."
    ],
    note: "Chỉ cần một bước để bắt đầu: chọn chuyên ngành và import bảng điểm ở Hồ sơ và bảng điểm (khi chưa có bảng điểm, bạn làm được ngay ở Tổng quan hoặc Xét tốt nghiệp). Sau đó Xét tốt nghiệp, Đánh giá năng lực, Định hướng nghề nghiệp và Lộ trình học tập dùng được ngay. Khi muốn, chọn vị trí nghề nghiệp mục tiêu và làm Khảo sát nhanh ở Định hướng nghề nghiệp để xem Khoảng trống kỹ năng và nhận Lộ trình AI sát hơn. Chương trình đào tạo và Kế hoạch đào tạo giúp bạn tra cứu thêm khi cần."
  },
  {
    question: "EduPath AI dùng AI vào việc gì?",
    answer: [
      "EduPath AI dùng mô hình ngôn ngữ Gemma 4 26B, chạy trên Cloudflare Workers AI, ở bốn trang. Trong Đánh giá năng lực, mô hình viết nhận xét học tập giúp bạn hiểu kết quả của mình: điểm mạnh nằm ở đâu, kỹ năng nào còn thiếu so với vị trí nghề nghiệp mục tiêu (nếu bạn đã chọn), nên ưu tiên học phần nào trong danh sách hệ thống gợi ý và nên tự học thêm những gì.",
      "Mô hình cũng soạn Lộ trình AI (lộ trình cho học kỳ tới) trong trang Lộ trình học tập: học phần nên học, học phần cần học lại và học cải thiện, kỹ năng nên tự học và lời khuyên theo mục tiêu của bạn, dựa trên kết quả đánh giá năng lực và, nếu bạn đã làm, Khảo sát nhanh ở Định hướng nghề nghiệp. Các học phần được đề xuất được thêm vào Kế hoạch học kỳ để bạn điều chỉnh.",
      "Trong trang Xét tốt nghiệp, mục Lời khuyên từ EduPath AI gợi ý cách hoàn thành những điều kiện còn thiếu, dựa trên kết quả đối chiếu bảng điểm của bạn với tiêu chuẩn xét tốt nghiệp của khóa và chuyên ngành.",
      "Trang Trợ lý AI trả lời câu hỏi của bạn về điểm trong bảng điểm, kỹ năng còn thiếu, lộ trình, lý do học phần được đề xuất, chương trình đào tạo, điều kiện tốt nghiệp và tài nguyên tự học. Trợ lý tìm thông tin liên quan trong bảng điểm, kết quả của bạn và trong dữ liệu chung của Khoa (bằng mô hình BGE-M3), rồi Gemma 4 26B trả lời kèm số nguồn như [1], [2]; điểm được chép đúng như in trên bảng điểm, tài nguyên tự học chỉ lấy từ danh sách đã được kiểm tra.",
      "Mọi con số như điểm kỹ năng, mức năng lực, khoảng trống kỹ năng, mức phù hợp với vị trí nghề nghiệp và kết quả đối chiếu xét tốt nghiệp đều do hệ thống tính (điểm kỹ năng theo trọng số học phần mà Khoa cấu hình), không do AI đưa ra. Từ ngày 08/11/2026, các mô hình AI chạy trên Cloudflare Workers AI; Cloudflare không lưu dữ liệu sau khi xử lý xong và không dùng dữ liệu để huấn luyện mô hình AI."
    ],
    note: "Nhận xét, lộ trình và lời khuyên do AI viết chỉ để tham khảo và có thể chưa chính xác. Hãy đối chiếu với số liệu trên trang và trao đổi với giảng viên hoặc cố vấn học tập trước khi quyết định."
  },
  {
    question: "Làm thế nào để import bảng điểm của tôi?",
    answer: ["Hãy tải bảng điểm dưới dạng PDF từ cổng đào tạo của trường. Tệp cần có dung lượng tối đa 5 MB, không quá 20 trang và không được khóa bằng mật khẩu; bản PDF xuất trực tiếp sẽ dễ đọc hơn ảnh chụp hoặc bản scan."],
    steps: [
      "Đăng nhập EduPath AI và mở Hồ sơ và bảng điểm. Khi chưa có bảng điểm, bạn cũng import được ngay ở Tổng quan hoặc Xét tốt nghiệp.",
      "Ở phần Bảng điểm của tôi, chọn chuyên ngành của bạn (sinh viên khóa 28 trở về trước chưa được chia chuyên ngành thì chọn Chưa có chuyên ngành), rồi chọn hoặc kéo thả tệp PDF bảng điểm vào vùng tải lên.",
      "Tích ô xác nhận đây là bảng điểm của bạn và đồng ý để EduPath AI xử lý bảng điểm, bấm Import bảng điểm (hoặc Cập nhật bảng điểm nếu đã có bản cũ) và theo dõi thanh tiến trình cho đến khi có thông báo đã lưu.",
      "Đối chiếu mã môn, tên môn, tín chỉ, điểm và kết quả từng học kỳ với PDF gốc."
    ],
    note: "Nếu xuất hiện thông báo không đọc được tệp, hãy xuất lại bảng điểm từ cổng đào tạo rồi thử với bản PDF đó. Khi cập nhật, bảng điểm mới sẽ thay thế toàn bộ PDF và dữ liệu cũ sau khi đọc thành công, vì vậy nên dùng bản đầy đủ tất cả học kỳ."
  },
  {
    question: "Tại sao bảng điểm đã tải lên nhưng vẫn đang chờ xử lý?",
    answer: [
      "Tải xong tệp và đọc xong bảng điểm là hai bước khác nhau. Khi hiện Đang chờ xử lý, PDF đã được nhận nhưng việc đọc bảng điểm chưa bắt đầu. Khi hiện Đang đọc bảng điểm, các trang và dòng môn học đang được xử lý để tạo bảng kết quả.",
      "Bạn có thể theo dõi thanh tiến trình hoặc quay lại Hồ sơ và bảng điểm sau. Không cần tải lại nhiều lần cùng một tệp khi lần import trước vẫn đang chạy. Chỉ khi có thông báo đã lưu và bảng môn học xuất hiện bên dưới thì việc import mới hoàn tất."
    ],
    note: "Nếu chọn nhầm tệp, dùng Hủy xử lý rồi chọn lại bảng điểm đúng. Nếu có thông báo lỗi, đọc hướng dẫn đi kèm và kiểm tra tệp PDF trước khi thử lại."
  },
  {
    question: "Dấu ✓, dấu ✗ và ô trống trong cột Kết quả có ý nghĩa gì?",
    answer: [
      "Dấu ✓ màu xanh cho biết môn đó đã đạt theo bảng điểm bạn tải lên. Dấu ✗ màu đỏ cho biết môn đã có kết quả nhưng chưa đạt. Nếu môn chưa có trong bảng điểm thì ô để trống hoặc có dấu gạch (—); điều này không có nghĩa là bạn đã học và trượt môn đó.",
      "Điểm chữ MT (miễn thi) được tính là đã đạt, kể cả khi không có điểm số hệ 10 hoặc hệ 4. Khi một môn có nhiều lần học trong bảng điểm, chỉ cần có một lần đạt hoặc được miễn thi thì môn đó được đánh dấu đạt.",
      "Nếu ô Kết quả trong bảng điểm PDF để trống, EduPath AI suy ra kết quả từ điểm chữ: từ A+ đến D là đạt, F là chưa đạt."
    ],
    note: "Nếu kết quả khác với dự kiến của bạn, hãy kiểm tra mã học phần và bảo đảm bảng điểm đã cập nhật đủ các học kỳ, bao gồm phần điểm bảo lưu."
  },
  {
    question: "Môn có dấu (*) và nhóm tự chọn được xét như thế nào?",
    answer: [
      "Trong Nhóm bắt buộc, bạn cần đạt toàn bộ các môn được liệt kê. Những môn có dấu (*) vẫn phải đạt nếu nằm trong nhóm bắt buộc, nhưng không được tính vào tín chỉ tích lũy và điểm trung bình. Ví dụ, các môn GDQP có dấu (*) vẫn là những môn cần hoàn thành.",
      "Nhóm tự chọn được xét theo số tín chỉ yêu cầu của từng nhóm. Ví dụ, nếu TC002 yêu cầu 2 tín chỉ và mỗi lựa chọn là một môn 2 tín chỉ, bạn chỉ cần đạt một môn trong nhóm. Không cần học tất cả các môn trong danh sách. Môn có dấu (*) ở nhóm tự chọn vẫn giúp hoàn thành yêu cầu của nhóm, nhưng không cộng vào tín chỉ tích lũy chung.",
      "Môn bắt buộc hoặc môn tự chọn của chuyên ngành khác mà bạn đã đạt (ví dụ học trước khi chọn chuyên ngành) được tính vào nhóm tự chọn chuyên ngành của bạn. Trang Xét tốt nghiệp và phần Theo dõi tiến độ ghi rõ môn đó trong nhóm."
    ],
    note: "Hãy đọc dòng Đã đạt và Yêu cầu ở đầu mỗi nhóm để biết mình còn thiếu bao nhiêu tín chỉ. Mỗi nhóm có thể yêu cầu số tín chỉ khác nhau, tùy tiêu chuẩn của khóa và chuyên ngành của bạn."
  },
  {
    question: "Thông báo đủ điều kiện xét tốt nghiệp có phải là kết quả chính thức không?",
    answer: [
      "Thông báo giúp bạn tự đối chiếu tiến độ học tập với các nhóm môn trong tiêu chuẩn của khóa và chuyên ngành của bạn. Nhóm bắt buộc cần đạt đủ các môn; mỗi nhóm tự chọn cần đủ số tín chỉ yêu cầu. Khi một nhóm chưa hoàn thành, bạn có thể xem danh sách môn và phần tiến độ để biết còn thiếu gì.",
      "Tiêu chuẩn được chọn tự động theo khóa trong tài khoản và chuyên ngành trong hồ sơ của bạn, vì vậy hãy kiểm tra chuyên ngành đã chọn (dòng Chuyên ngành trên thanh bảng điểm ở Hồ sơ và bảng điểm, bấm Đổi để chọn lại) và tải lên bảng điểm đầy đủ. Nếu bảng điểm thiếu học kỳ hoặc chưa có kết quả mới nhất, thông báo có thể chưa phản ánh đúng việc học của bạn."
    ],
    note: "Kết quả xét tốt nghiệp chính thức do nhà trường công bố. Bạn nên đối chiếu thêm các thông báo của trường và liên hệ cố vấn học tập nếu cần xác nhận trường hợp cụ thể."
  },
  {
    question: "Tôi chọn vị trí nghề nghiệp mục tiêu ở đâu?",
    answer: ["Ở trang Định hướng nghề nghiệp, khi bạn muốn. Việc chọn không bắt buộc: Xét tốt nghiệp và Đánh giá năng lực không cần vị trí nghề nghiệp mục tiêu, chỉ trang Khoảng trống kỹ năng cần. Trên trang này, EduPath AI tính mức phù hợp của bạn với từng vị trí nghề nghiệp trong danh mục (cùng cách với trang Khoảng trống kỹ năng, từ bảng điểm hiện tại), gợi ý các vị trí nghề nghiệp hợp với năng lực và với Khảo sát nhanh của bạn, và cho phép so sánh tối đa 3 vị trí nghề nghiệp."],
    steps: [
      "Mở Định hướng nghề nghiệp, xem Vị trí nghề nghiệp phù hợp với năng lực hiện tại (sắp xếp theo điểm phù hợp giảm dần), rồi Các lựa chọn khác: Theo bảng xếp hạng và Vị trí nghề nghiệp phù hợp với sở thích và thế mạnh.",
      "Mở Đánh giá điểm phù hợp kỹ năng với tất cả vị trí nghề nghiệp để lọc theo lĩnh vực hoặc tìm theo tên; bấm + So sánh ở 2 hoặc 3 vị trí, rồi bấm Xem so sánh trên thanh So sánh ở cuối màn hình để mở bảng so sánh từng kỹ năng.",
      "Bấm Xem chi tiết để đọc mô tả, các yêu cầu kỹ năng và mức hiện tại của bạn ở từng yêu cầu.",
      "Bấm Chọn làm vị trí nghề nghiệp mục tiêu (ở vị trí đứng đầu hoặc trong Xem chi tiết), hoặc Chọn làm mục tiêu ở từng vị trí trong danh sách tất cả vị trí. Mục tiêu được lưu ngay; nếu bạn đã đánh giá năng lực, EduPath AI tự đánh giá lại theo vị trí mới để Khoảng trống kỹ năng và Lộ trình học tập dùng được ngay."
    ],
    note: "Bạn có thể chọn một vị trí khác bất cứ lúc nào khi định hướng thay đổi, kể cả khi chưa có bảng điểm: bấm Đổi vị trí nghề nghiệp cạnh vị trí mục tiêu ở đầu trang, tìm vị trí mới trong danh sách rồi bấm Chọn làm mục tiêu. Ở trang Khoảng trống kỹ năng, nút Đổi (chưa chọn: Chọn) cạnh Vị trí nghề nghiệp mục tiêu mở hộp chọn vị trí ngay trên trang."
  },
  {
    question: "Làm thế nào để đánh giá năng lực?",
    answer: ["Đánh giá năng lực dựa trên bảng điểm bạn đã tải lên và chuyên ngành của bạn. Vị trí nghề nghiệp mục tiêu không bắt buộc; khi bạn chọn ở Định hướng nghề nghiệp, kết quả có thêm phần so với vị trí đó ở trang Khoảng trống kỹ năng."],
    steps: [
      "Ở Hồ sơ và bảng điểm, chọn chuyên ngành và import bảng điểm PDF, nếu bạn chưa có bảng điểm trên EduPath AI.",
      "Mở trang Đánh giá năng lực và bấm nút Đánh giá năng lực.",
      "Ở lần đầu, đọc phần giải thích về cách xử lý dữ liệu, tích ô đồng ý rồi xác nhận. Kết quả tính toán hiện ngay, còn nhận xét AI thường có sau khoảng 30 giây đến 1 phút."
    ],
    note: "Khi đổi chuyên ngành, hãy bấm Đánh giá lại để cập nhật kết quả. Khi bạn chọn vị trí nghề nghiệp mục tiêu khác ở Định hướng nghề nghiệp, EduPath AI tự đánh giá lại nếu bạn đã đánh giá trước đó. Khi bạn thay bảng điểm mới, kết quả cũ bị xóa và bạn cần đánh giá lại."
  },
  {
    question: "Điểm năng lực được tính như thế nào?",
    answer: [
      "Mỗi học phần rèn luyện một số kỹ năng ở những mức độ khác nhau, và Khoa cấu hình mức độ đó thành trọng số cho từng cặp học phần và kỹ năng. Điểm một kỹ năng là trung bình có trọng số của điểm các học phần liên quan mà bạn đã học, quy về thang 100: học phần càng nhiều tín chỉ và càng rèn luyện kỹ năng đó nhiều thì càng ảnh hưởng lớn đến điểm. Nếu một môn được học nhiều lần, hệ thống dùng lần đạt có điểm cao nhất; môn có điểm MT được tính là đã học nhưng không đưa vào điểm trung bình.",
      "Từ điểm kỹ năng, hệ thống xếp mức theo cùng ngưỡng xếp loại học lực trên bảng điểm (điểm hệ 4 × 25): từ 90 (3,6) trở lên là Xuất sắc, từ 80 (3,2) đến dưới 90 là Giỏi, từ 62,5 (2,5) đến dưới 80 là Khá, từ 50 (2,0) đến dưới 62,5 là Trung bình và dưới 50 là Yếu. Điểm nhóm năng lực và điểm tổng được tính theo cùng cách: điểm nhóm gộp các kỹ năng trong nhóm, điểm tổng gộp tất cả kỹ năng, nên học phần càng nhiều tín chỉ và trọng số càng lớn thì ảnh hưởng càng nhiều; Giáo dục thể chất và Giáo dục quốc phòng không tính vào hai điểm này. Với vị trí nghề nghiệp mục tiêu, mỗi kỹ năng yêu cầu, dù Bắt buộc hay Ưu tiên, được so với ngưỡng 62,5 (mức Khá); kỹ năng Bắt buộc tính gấp đôi khi tính điểm phù hợp."
    ],
    note: "Kỹ năng có học phần liên quan mà bạn đang học hoặc chưa học tới được ghi là Sắp học; kỹ năng có học phần liên quan đã học nhưng bảng điểm chưa có điểm số được ghi là Chưa có điểm; còn kỹ năng của vị trí nghề nghiệp mà chương trình đào tạo chưa có học phần nào đo thì được ghi là Chưa đủ dữ liệu. Các trường hợp này đều không có nghĩa là bạn yếu kỹ năng đó."
  },
  {
    question: "Mô hình AI nhận những dữ liệu nào của tôi?",
    answer: [
      "Để viết nhận xét, mô hình chỉ nhận mã và tên học phần theo chương trình đào tạo, điểm của bạn ở các học phần đó, khóa, chuyên ngành, vị trí nghề nghiệp mục tiêu (nếu có) và các kết quả hệ thống đã tính như điểm kỹ năng, khoảng trống và học phần gợi ý.",
      "Mô hình không nhận họ tên, mã số sinh viên, email, lớp hay tệp PDF bảng điểm của bạn. Mô hình chạy trên Cloudflare Workers AI và nhận yêu cầu từ máy chủ EduPath AI qua kết nối có xác thực; Cloudflare không lưu dữ liệu sau khi xử lý xong và không dùng dữ liệu để huấn luyện mô hình AI."
    ],
    note: "Khi soạn Lộ trình AI, mô hình nhận thêm câu trả lời Khảo sát nhanh nếu bạn đã làm (lĩnh vực quan tâm nhất, thế mạnh của bạn (chọn từ 1 đến 5 công nghệ bạn thành thạo), mục tiêu sau tốt nghiệp, thời gian tự học mỗi tuần và tiếng Anh chuyên ngành). Khi trả lời trong Trợ lý AI, mô hình nhận câu hỏi, vài lượt trò chuyện gần nhất, những phần kết quả liên quan đến câu hỏi và điểm trong bảng điểm của bạn (điểm trung bình và tín chỉ tích lũy, học phần chưa đạt; điểm từng học phần khi bạn hỏi về điểm). Dữ liệu gửi cho mô hình được xóa sau khi xử lý xong; chỉ nhận xét, lộ trình và cuộc trò chuyện được lưu lại. Chi tiết xem mục Đánh giá năng lực và AI, mục Khảo sát và lộ trình AI, mục Trợ lý AI trong Chính sách bảo mật."
  },
  {
    question: "Khảo sát nhanh dùng để làm gì? Tôi có phải làm không?",
    answer: [
      "Không bắt buộc. Khảo sát nhanh ở trang Định hướng nghề nghiệp có 5 câu: lĩnh vực quan tâm nhất, thế mạnh của bạn (chọn từ 1 đến 5 công nghệ bạn thành thạo), mục tiêu sau tốt nghiệp, thời gian tự học mỗi tuần và tiếng Anh chuyên ngành, mất khoảng 1 phút.",
      "Bảng điểm chỉ cho biết bạn đã học những gì; khảo sát cho EduPath AI biết thêm bạn muốn đi đâu. Có khảo sát, trang Định hướng nghề nghiệp gợi ý thêm các vị trí nghề nghiệp hợp với sở thích và thế mạnh của bạn, và Lộ trình AI đưa ra lời khuyên sát với bạn hơn. Không làm khảo sát, bạn vẫn dùng được mọi trang, kể cả tạo Lộ trình AI."
    ],
    note: "Bạn có thể sửa câu trả lời bất cứ lúc nào bằng Chỉnh sửa khảo sát, hoặc xóa bằng Xóa câu trả lời ở Định hướng nghề nghiệp."
  },
  {
    question: "Nhận xét từ AI có thay thế tư vấn của giảng viên không?",
    answer: [
      "Không. Kết quả đánh giá năng lực và nhận xét từ AI giúp bạn chuẩn bị phương án và có thêm thông tin để trao đổi với giảng viên hoặc cố vấn học tập. Quyết định đăng ký môn, đổi kế hoạch hay định hướng chuyên ngành vẫn nên dựa trên chương trình đào tạo và thông báo của trường.",
      "Ví dụ, nếu dự định học một môn được gợi ý vào học kỳ tới, hãy kiểm tra môn tiên quyết, môn phải học trước và việc môn đó có được mở trong đợt đăng ký hay không. Nếu đang phân vân giữa nhiều hướng nghề nghiệp, bạn có thể xem yêu cầu của từng vị trí nghề nghiệp để chuẩn bị câu hỏi cụ thể cho giảng viên."
    ]
  },
  {
    question: "Làm thế nào để xóa kết quả đánh giá năng lực?",
    answer: [
      "Trên trang Đánh giá năng lực, bạn có thể bấm Xóa kết quả đánh giá để rút lại sự đồng ý cho việc đánh giá năng lực. Khi đó, toàn bộ kết quả đánh giá và nhận xét AI của bạn bị xóa; hồ sơ và bảng điểm vẫn được giữ. Trang Định hướng nghề nghiệp cũng thôi tính mức phù hợp của bạn với từng vị trí nghề nghiệp cho đến khi bạn đánh giá lại. Nếu muốn đánh giá lại sau này, bạn cần đồng ý lại.",
      "Kết quả đánh giá cũng bị xóa khi bạn xóa bảng điểm hoặc khi bảng điểm mới thay thế bản cũ, vì kết quả được tính từ bảng điểm đó. Ngoài ra, EduPath AI chỉ giữ tối đa 20 lần đánh giá gần nhất của bạn."
    ],
    note: "Kết quả đánh giá đã xóa không khôi phục được."
  },
  {
    question: "Vì sao hồ sơ đã có sẵn họ tên, mã sinh viên, khóa và lớp?",
    answer: [
      "Khi bạn đăng nhập lần đầu, EduPath AI lấy họ tên, mã sinh viên, khóa, lớp và năm nhập học từ tài khoản Microsoft do trường cấp rồi điền sẵn vào hồ sơ, để bạn không phải nhập lại.",
      "Những thông tin này gắn với tài khoản trường nên chỉ hiển thị để bạn kiểm tra, không chỉnh sửa trực tiếp trên EduPath AI. Điều này giúp tránh việc nhập nhầm mã sinh viên hoặc dùng mã của người khác.",
      "Cố vấn học tập hoặc cán bộ Khoa có thể nhập trước danh sách lớp gồm mã sinh viên, họ và tên, lớp và email trường; khi bạn đăng nhập lần đầu, tài khoản của bạn được ghép với tên trong danh sách theo mã sinh viên."
    ],
    note: `Nếu họ tên, mã sinh viên, khóa hoặc lớp bị sai hay để trống, hãy gửi email đến ${supportEmail} để được kiểm tra.`
  },
  {
    question: "Tôi có thể chỉnh sửa hoặc xóa dữ liệu đã nhập không?",
    answer: [
      "Chuyên ngành được chọn khi import bảng điểm; để đổi, bấm Đổi ở dòng Chuyên ngành trên thanh bảng điểm (Hồ sơ và bảng điểm). Vị trí nghề nghiệp mục tiêu được chọn ở Định hướng nghề nghiệp và lưu ngay. Lớp học và các thông tin định danh lấy từ tài khoản trường chỉ để xem.",
      "Với Khảo sát nhanh ở Định hướng nghề nghiệp, bấm Chỉnh sửa khảo sát để đổi câu trả lời, hoặc Xóa câu trả lời để xóa toàn bộ câu trả lời; các lộ trình AI đã tạo cũng bị xóa theo.",
      "Để xóa bảng điểm, mở Hồ sơ và bảng điểm, bấm Xóa bảng điểm và xác nhận. Việc này xóa PDF, toàn bộ dữ liệu môn học đã import và các kết quả đánh giá năng lực; thông tin cá nhân vẫn được giữ lại. Sau đó bạn có thể tải một bảng điểm mới lên."
    ],
    note: `Sau khi xóa bảng điểm, cột Kết quả và phần xét tốt nghiệp sẽ không còn dấu đạt hoặc chưa đạt cho đến khi bạn import lại. Nếu muốn xóa toàn bộ tài khoản EduPath AI hoặc nhận bản sao dữ liệu của mình, hãy gửi email đến ${supportEmail}.`
  },
  {
    question: "Ai có thể xem bảng điểm và thông tin cá nhân của tôi?",
    answer: [
      "Bạn xem được tệp bảng điểm, điểm, kết quả từng môn và kết quả đánh giá năng lực khi đăng nhập bằng tài khoản của mình. Sinh viên khác không xem được hồ sơ hay bảng điểm của bạn.",
      "Trong nhà trường, chỉ cán bộ, giảng viên có nhiệm vụ liên quan mới được xem những thông tin hồ sơ cần thiết để hỗ trợ học tập và quản lý đào tạo. Từ ngày 26/10/2026, quản trị viên của Khoa Công nghệ Thông tin xem được thêm điểm và kết quả từng môn trong bảng điểm bạn đã tải lên (không gồm tệp PDF) để hỗ trợ học tập. Từ ngày 31/10/2026, quản trị viên của Khoa còn xem được tiến độ học tập, kết quả đánh giá năng lực (điểm kỹ năng, kỹ năng còn thiếu, vị trí nghề nghiệp mục tiêu và mức phù hợp) và các môn Lộ trình AI đề xuất cho bạn trong các báo cáo của Khoa, để hỗ trợ học tập. Câu trả lời khảo sát của bạn không có trong các báo cáo này.",
      "Từ ngày 03/11/2026, cố vấn học tập được Khoa phân công cho lớp của bạn xem được toàn bộ trang EduPath AI của bạn, trừ thông báo trong chuông và các cuộc trò chuyện Trợ lý AI do bạn tạo. Quản trị viên của Khoa và Ban chủ nhiệm khoa cũng mở được trang của mọi sinh viên theo cách này. Mỗi lần cố vấn hay cán bộ Khoa mở trang của bạn đều được ghi vào nhật ký thao tác."
    ],
    note: "EduPath AI không bán dữ liệu, không dùng thông tin của bạn để quảng cáo và không cung cấp cho bên ngoài nhà trường vì mục đích thương mại. Chi tiết xem mục Chia sẻ thông tin trong Chính sách bảo mật."
  },
  {
    question: "Cố vấn học tập và cán bộ Khoa có thể làm thay tôi những gì?",
    answer: [
      "Cố vấn học tập của lớp bạn có thể mở trang EduPath AI của bạn để tư vấn và làm thay bạn: import bảng điểm, chọn chuyên ngành và vị trí nghề nghiệp mục tiêu, sửa Kế hoạch học kỳ, làm Khảo sát nhanh, chạy đánh giá năng lực (kể cả tạo lại nhận xét AI), tạo Lộ trình AI, tạo lại lời khuyên xét tốt nghiệp và hỏi Trợ lý AI. Quản trị viên của Khoa và Ban chủ nhiệm khoa làm thay được đúng những việc này, cho mọi sinh viên. Các việc này làm được kể cả khi bạn chưa đồng ý cho chúng, nhưng việc đó không được ghi là bạn đã đồng ý. Khảo sát họ làm thay được dùng cho các chức năng AI của bạn như khảo sát bạn tự làm, cho đến khi bạn sửa lại hoặc rút đồng ý.",
      "Cố vấn và cán bộ Khoa không đồng ý hay rút đồng ý thay bạn và không xóa dữ liệu của bạn."
    ],
    note: "Mỗi việc cố vấn hay cán bộ Khoa làm thay được ghi vào nhật ký thao tác và bạn nhận thông báo trong chuông. Nếu không muốn giữ kết quả họ tạo, bạn xóa được như kết quả của chính mình."
  },
  {
    question: "Bảng điểm PDF của tôi được lưu và xử lý như thế nào?",
    answer: [
      "Sau khi bạn tải lên, EduPath AI tự động đọc tệp PDF để lấy danh sách môn học, tín chỉ, điểm và kết quả theo từng học kỳ. Tệp chỉ dùng để tạo bảng điểm trong tài khoản của bạn; tệp PDF không được gửi cho dịch vụ AI hay đơn vị nào bên ngoài. Nếu tệp là bản scan hoặc ảnh chụp (không có lớp chữ), ảnh phần bảng điểm của từng trang, đã cắt bỏ mọi phần bên ngoài bảng, được gửi tới mô hình Gemma 4 trên Cloudflare Workers AI để đọc chữ; Cloudflare không lưu dữ liệu sau khi xử lý xong và không dùng dữ liệu để huấn luyện mô hình AI.",
      "Mỗi tài khoản lưu một bảng điểm. Bảng điểm được giữ đến khi bạn thay bằng bản mới, bấm Xóa bảng điểm hoặc khi tài khoản được xóa.",
      "Nếu bạn dùng Đánh giá năng lực, phần dữ liệu từ bảng điểm gửi cho mô hình AI viết nhận xét chỉ gồm mã học phần, tên học phần theo chương trình đào tạo và điểm, không gồm tệp PDF. Khi bạn hỏi Trợ lý AI, mô hình nhận điểm trung bình và số tín chỉ tích lũy, các học phần chưa đạt và, khi câu hỏi nói về điểm, điểm của các học phần liên quan hoặc cả bảng điểm, cũng không gồm tệp PDF."
    ],
    note: "Việc đọc tự động có thể nhầm, nhất là với ảnh chụp hoặc bản scan. Hãy đối chiếu kết quả với bảng điểm gốc và luôn tự giữ bản PDF của mình."
  },
  {
    question: "Vì sao tôi bị đăng xuất hoặc không vào được cổng quản lý học tập?",
    answer: [
      "Để bảo vệ tài khoản, phiên đăng nhập tự kết thúc sau một thời gian không sử dụng. Khi đó bạn chỉ cần đăng nhập lại bằng tài khoản trường.",
      "Nếu thấy thông báo trang này dành riêng cho sinh viên, tài khoản bạn vừa dùng không phải tài khoản sinh viên. Hãy chọn Đăng nhập bằng tài khoản sinh viên khác và dùng email @vanlanguni.vn của bạn."
    ],
    note: `Nếu đã đăng nhập lại mà vẫn không vào được, hãy gửi email đến ${supportEmail}.`
  },
  {
    question: "Tôi có thể dùng EduPath AI trên điện thoại không?",
    answer: ["Có. EduPath AI là trang web, bạn mở bằng trình duyệt trên máy tính hoặc điện thoại mà không cần cài thêm ứng dụng. Với các bảng dài như bảng điểm hay chương trình đào tạo, màn hình máy tính sẽ dễ theo dõi hơn."],
    note: "Nếu dùng điện thoại hoặc máy tính chung, hãy bấm Đăng xuất sau khi sử dụng."
  },
  {
    question: "Sau khi tốt nghiệp, dữ liệu của tôi trên EduPath AI sẽ ra sao?",
    answer: [`Dữ liệu của bạn được giữ cho đến khi bạn tự xóa hoặc đề nghị xóa tài khoản. Nếu không còn sử dụng EduPath AI, bạn nên xóa bảng điểm và gửi email đến ${supportEmail} để đề nghị xóa tài khoản.`],
    note: "Bảng điểm đã xóa không khôi phục được, vì vậy hãy tự giữ bản PDF gốc trước khi xóa."
  },
  {
    question: "Tôi muốn góp ý hoặc báo lỗi thì liên hệ ở đâu?",
    answer: [`Hãy gửi email đến ${supportEmail} từ email trường của bạn. Mô tả ngắn gọn bạn đang dùng chức năng nào, đã làm những bước gì và thông báo lỗi hiển thị trên màn hình.`],
    note: "Nếu gửi kèm ảnh chụp màn hình, hãy che các thông tin không cần thiết và không chụp thông tin của người khác."
  }
];

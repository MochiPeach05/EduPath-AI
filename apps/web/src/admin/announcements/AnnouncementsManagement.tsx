import "../curricula/curricula.css";
import "../careers/careers.css";
import "./announcements.css";
import { ComposeAnnouncement } from "./ComposeAnnouncement";
import { SentAnnouncements } from "./SentAnnouncements";
import { NotificationSettings } from "./NotificationSettings";

// Quản lý thông báo (AD-NOTI-01…06): the faculty writes an announcement to cohorts and majors (none chosen: every student)
// and it shows at once in the bell of those students; "Thông báo đã gửi" counts who has read each one and withdraws one from every
// bell. Since 2026-11-23 an announcement may also go by email (AD-NOTI-04; user: "Làm cả 04, 05, 06", "Chỉ sinh viên đã có
// tài khoản", "Dùng mặc định"), since 2026-11-29 from the one Gmail an admin connected on Thông báo tự động (user: "Xóa phần
// gửi Microsoft luôn đi xóa hẳn luôn": no admin's own school mailbox any more), one message per student and about 25 a minute; "Thông báo đã gửi" shows how many went out and sends the failed ones again (AD-NOTI-05),
// and "Thông báo tự động" turns the kinds of automatic notifications off and on (AD-NOTI-06). Contract: notification-types.ts.
// 2026-11-25 (user: "Sửa lại giao diện gửi thông báo đẹp hơn và thêm tính năng có thể gửi tới từng bạn sinh viên mình chọn
// nữa"): the compose page is three steps (Người nhận, Nội dung, Kênh gửi) beside a rail with the summary, the send button and
// the student's view (bell or email); the recipients are a group (cohorts, majors) or students picked one by one.

/* ------------------------------------------------------------------ pages */

export default function AnnouncementsManagement({ canManage, section, navigate }: {
  canManage: boolean; section: "compose" | "sent" | "settings"; navigate?: (path: string) => void;
}) {
  if (section === "compose") return <ComposeAnnouncement canManage={canManage} navigate={navigate} />;
  if (section === "sent") return <SentAnnouncements canManage={canManage} navigate={navigate} />;
  return <NotificationSettings canManage={canManage} />;
}

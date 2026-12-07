// The pages the non-functional specs visit (khả năng tương thích, khả năng truy cập, hiệu năng): every public page, every
// student page and every admin page, each with the synthetic account that opens it.
import type { AccountKey } from "./fixtures.js";

export interface SitePage {
  /** Name in the report (the page's own heading). */
  name: string;
  url: string;
  /** Signed-in account, or null for a public page. */
  account: AccountKey | null;
  area: "Công khai" | "Sinh viên" | "Quản trị";
}

const student = (name: string, hash: string): SitePage => ({ name, url: `/dashboard#${hash}`, account: "sv_k29", area: "Sinh viên" });
const admin = (name: string, path: string, account: AccountKey = "admin"): SitePage => ({ name, url: `/quantri/${path}`, account, area: "Quản trị" });

export const PUBLIC_PAGES: SitePage[] = [
  { name: "Trang chủ", url: "/", account: null, area: "Công khai" },
  { name: "Đăng nhập", url: "/login", account: null, area: "Công khai" },
  { name: "Chính sách & Điều khoản", url: "/chinh-sach-va-dieu-khoan", account: null, area: "Công khai" },
  { name: "Câu hỏi thường gặp", url: "/cau-hoi-thuong-gap", account: null, area: "Công khai" },
];

export const STUDENT_PAGES: SitePage[] = [
  student("Tổng quan", "overview"),
  student("Xét tốt nghiệp", "graduation"),
  student("Đánh giá năng lực", "competency"),
  student("Khoảng trống kỹ năng", "skill-gap"),
  student("Định hướng nghề nghiệp", "career"),
  student("Lộ trình học tập", "roadmap"),
  student("Trợ lý AI", "assistant"),
  student("Hồ sơ và bảng điểm", "profile"),
  student("Chương trình đào tạo", "curriculum"),
  student("Kế hoạch đào tạo", "plans"),
];

export const ADMIN_PAGES: SitePage[] = [
  admin("Thống kê", "tong-quan"),
  admin("Tiến độ", "bao-cao-tien-do"),
  admin("Nguy cơ", "bao-cao-nguy-co"),
  admin("Kỹ năng thiếu", "bao-cao-ky-nang"),
  admin("Vị trí mục tiêu", "bao-cao-nghe-nghiep"),
  admin("Môn đề xuất", "bao-cao-mon-hoc"),
  admin("Nhật ký", "nhat-ky"),
  admin("Tài khoản", "tai-khoan"),
  admin("Sinh viên", "sinh-vien"),
  admin("Danh sách cố vấn học tập", "co-van-hoc-tap"),
  admin("Quản lý sinh viên (cố vấn học tập)", "quan-ly-sinh-vien", "cvht"),
  admin("Chương trình đào tạo", "chuong-trinh"),
  admin("Kế hoạch đào tạo", "ke-hoach"),
  admin("Xét tốt nghiệp", "tieu-chuan-tot-nghiep"),
  admin("Lĩnh vực", "linh-vuc-nghe-nghiep"),
  admin("Kỹ năng", "ky-nang"),
  admin("Vị trí nghề nghiệp", "vi-tri-nghe-nghiep"),
  admin("Nhóm năng lực", "nhom-nang-luc"),
  admin("Cấu hình năng lực", "cau-hinh-nang-luc"),
  admin("Cấu hình kỹ năng môn học", "cau-hinh-mon-hoc"),
  admin("Gửi thông báo", "gui-thong-bao"),
  admin("Thông báo đã gửi", "thong-bao-da-gui"),
  admin("Thông báo tự động", "cai-dat-thong-bao"),
];

export const ALL_PAGES = [...PUBLIC_PAGES, ...STUDENT_PAGES, ...ADMIN_PAGES];

/** The pages of the compatibility pass (each browser × each width): the main page of every area. */
export const COMPAT_PAGES: SitePage[] = [
  PUBLIC_PAGES[0]!, PUBLIC_PAGES[1]!,
  ...STUDENT_PAGES.filter((page) => ["overview", "competency", "skill-gap", "career", "roadmap", "assistant"].some((hash) => page.url.endsWith(`#${hash}`))),
  ...ADMIN_PAGES.filter((page) => ["tong-quan", "tai-khoan", "chuong-trinh", "vi-tri-nghe-nghiep", "cau-hinh-mon-hoc", "gui-thong-bao"].some((path) => page.url.endsWith(`/${path}`))),
];

/** Widths of the compatibility pass: phone, tablet, small laptop, laptop, desktop. */
export const WIDTHS = [
  { width: 360, height: 780, label: "Điện thoại 360 px" },
  { width: 768, height: 1024, label: "Máy tính bảng 768 px" },
  { width: 1024, height: 768, label: "Laptop nhỏ 1024 px" },
  { width: 1366, height: 768, label: "Laptop 1366 px" },
  { width: 1920, height: 1080, label: "Màn hình 1920 px" },
];

/** A file-name slug of a page ("/dashboard#skill-gap" → "skill-gap", "/quantri/tai-khoan" → "tai-khoan", "/" → "trang-chu"). */
export const slugOf = (page: SitePage) => page.url.replace(/^\/dashboard#/, "").replace(/^\/quantri\//, "").replace(/^\//, "") || "trang-chu";

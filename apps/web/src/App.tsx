import { useCallback, useEffect, useMemo, useState } from "react";
import { beginMicrosoftLogin, getCurrentUser, logout } from "./core/auth-api";
import LandingPage from "./public-pages/LandingPage";
import PublicInformationPage from "./public-pages/PublicInformationPage";
import NotFoundPage from "./public-pages/NotFoundPage";
import EduPathBrand from "./shared/EduPathBrand";
import AdminPortal from "./admin/AdminPortal";
import { isAdminArea, resolveAppRoute, safeReturnTo } from "./core/routing";
import { usePageScale } from "./core/page-scale";
import { canAccessAdmin, type AuthResponse } from "./core/types";
import StudentWorkspace from "./student/StudentWorkspace";
import { installAdvisorFetch, stopActing, takeAdvisorStudentFromUrl } from "./student/common/advisor-view";
import { personName } from "./shared/person-name";

const errorMessages: Record<string, string> = {
  microsoft_denied: "Bạn đã hủy hoặc Microsoft từ chối yêu cầu đăng nhập.",
  invalid_state: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.",
  missing_code: "Microsoft không trả về mã đăng nhập hợp lệ.",
  callback_failed:
    "Không thể hoàn tất đăng nhập. Hãy kiểm tra quyền tài khoản và thử lại.",
  staff_portal_only:
    "Cán bộ/Giảng viên vui lòng chuyển sang trang Quản trị để đăng nhập và bắt đầu sử dụng.",
  admin_portal_only:
    "Tài khoản của bạn thuộc cổng Quản trị. Vui lòng chuyển sang trang Quản trị để đăng nhập và bắt đầu sử dụng."
};

// Sections of the landing page ("/"), reached as /#<targetId>.
const loginLinks = [
  { targetId: "gioi-thieu", label: "Về EduPath AI" },
  { targetId: "tinh-nang", label: "Tính năng" },
  { targetId: "huong-dan", label: "Cách hoạt động" }
];

function getAuthError(): { message: string; portalRestricted: boolean } | null {
  const code = new URLSearchParams(window.location.search).get("authError");
  return code ? {
    message: errorMessages[code] ?? "Đã xảy ra lỗi khi đăng nhập. Vui lòng thử lại.",
    portalRestricted: code === "staff_portal_only" || code === "admin_portal_only"
  } : null;
}


function MicrosoftIcon() {
  return (
    <span className="microsoft-icon" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

function AcademicCapIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="m3.5 12.5 12.5-6 12.5 6L16 18.4 3.5 12.5Z"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <path
        d="M8.5 15.2v6.3c4.7 3.4 10.3 3.4 15 0v-6.3M28.5 13v7"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <circle cx="12" cy="10" r="2.5" fill="currentColor" />
    </svg>
  );
}

function LoginPage({ error, portalRestricted }: { error: string | null; portalRestricted: boolean }) {
  // 80% from 1200px (user 2026-11-10), also where /dashboard finds no session.
  usePageScale("login");
  return (
    <div className="auth-shell">
      <header className="login-header">
        <a
          className="login-brand"
          href="/"
          aria-label="EduPath AI — Trang chủ"
        >
          <EduPathBrand />
        </a>

        <nav className="login-navigation" aria-label="Điều hướng trang đăng nhập">
          <a href="/">Trang chủ</a>
          {loginLinks.map((link) => (
            <a
              key={link.targetId}
              href={`/#${link.targetId}`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="header-vlu-logo">
          <img src="/vlu-logo-horizontal.png" alt="Trường Đại học Văn Lang" />
        </div>
      </header>

      <main className="auth-content" id="dang-nhap">
        <section
          className="login-card"
          id="gioi-thieu"
          aria-labelledby="login-title"
        >
          <img
            className="vlu-logo"
            src="/vlu-shield.jpg"
            alt="Biểu tượng Trường Đại học Văn Lang"
          />

          <h1 id="login-title">Chào mừng đến với EduPath AI!</h1>
          <div className="login-message">
          {error ? (
            <div className="error-banner login-error" role="alert">
              <strong>{portalRestricted ? "Trang này được xây dựng dành riêng cho Sinh viên VLU." : "Đăng nhập chưa thành công"}</strong>
              <p>{error}</p>
            </div>
          ) : <section id="tinh-nang" aria-labelledby="feature-title">
            <h2 id="feature-title" className="sr-only">
              Tính năng
            </h2>
            <p className="login-description">
              Đăng nhập để đánh giá năng lực, xây dựng lộ trình học tập
              <br className="desktop-break" /> và khám phá định hướng nghề nghiệp phù hợp.
            </p>
          </section>}
          </div>

          {portalRestricted ? <a className="microsoft-button" href="/quantri">Chuyển sang trang Quản trị <span aria-hidden="true">→</span></a> : <button
            className="microsoft-button"
            type="button"
            aria-describedby="login-help login-security"
            onClick={() => beginMicrosoftLogin(safeReturnTo(window.location.search))}
          >
            <MicrosoftIcon />
            <span>Đăng nhập bằng Microsoft</span>
          </button>}

          {portalRestricted ? <p className="login-help"><button className="link-button" type="button" onClick={() => beginMicrosoftLogin("/dashboard")}>Đăng nhập bằng tài khoản sinh viên khác</button></p> : <section id="huong-dan" aria-labelledby="guide-title">
            <h2 id="guide-title" className="sr-only">
              Hướng dẫn đăng nhập
            </h2>
            <p id="login-help" className="login-help">
              Sử dụng tài khoản Microsoft do Trường Đại học Văn Lang cấp
            </p>
            <p className="login-legal">
              Khi đăng nhập, bạn đồng ý với <a href="/dieu-khoan-su-dung">Điều khoản sử dụng</a>
              <br className="desktop-break" /> và xác nhận đã đọc <a href="/chinh-sach-bao-mat">Chính sách bảo mật</a>.
            </p>
          </section>}
          <p id="login-security" className="sr-only">
            EduPath AI không nhận và không lưu mật khẩu Microsoft của bạn.
          </p>

          <div className="student-badge">
            <span className="student-badge-icon">
              <AcademicCapIcon />
            </span>
            <strong>Dành cho sinh viên Văn Lang</strong>
          </div>
        </section>
      </main>

      <footer className="login-footer">
        <div className="footer-grid">
          <section className="footer-column footer-copyright" aria-labelledby="footer-project-title">
            <h2 id="footer-project-title">EduPath AI</h2>
            <p>
              Hệ thống đánh giá năng lực và tư vấn lộ trình học tập dành cho sinh viên
              Công nghệ Thông tin.
            </p>
            <small>© 2026 · Bản quyền thuộc Khoa Công nghệ Thông tin · Trường Đại học Văn Lang.</small>
          </section>

          <nav className="footer-column footer-links" aria-label="Liên kết nhanh">
            <h2>Liên kết</h2>
            <ul>
              {loginLinks.map((link) => (
                <li key={link.targetId}>
                  <a href={`/#${link.targetId}`}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <section className="footer-column footer-addresses" aria-labelledby="footer-vlu-title">
            <h2 id="footer-vlu-title">Trường Đại học Văn Lang</h2>
            <address>
              <span>
                <LocationIcon />
                <span>
                  <b>Cơ sở 1:</b> 45 Nguyễn Khắc Nhu, P. Cầu Ông Lãnh, TP. HCM
                </span>
              </span>
              <span>
                <LocationIcon />
                <span>
                  <b>Cơ sở 2:</b> 233A Phan Văn Trị, P. Bình Lợi Trung, TP. HCM
                </span>
              </span>
              <span>
                <LocationIcon />
                <span>
                  <b>Cơ sở chính:</b> 69/68 Đặng Thùy Trâm, P. Bình Lợi Trung, TP. HCM
                </span>
              </span>
              <span>
                <LocationIcon />
                <span>
                  <b>Ký túc xá:</b> 160/63A-B Phan Huy Ích, P. An Hội Tây, TP. HCM
                </span>
              </span>
            </address>
          </section>
        </div>
      </footer>
    </div>
  );
}

// Admin-portal roles and staff mailboxes keep a valid session for the admin
// portal, so the student workspace shows them the way back instead of any data.
function StaffPortalNotice() {
  // A sign-in card like Đăng nhập, drawn at its scale.
  usePageScale("login");
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = "Cổng quản lý học tập · EduPath AI"; }, []);
  return (
    <div className="auth-shell auth-shell-notice">
      <main className="auth-content">
        <section className="login-card" aria-labelledby="staff-portal-title">
          <img
            className="vlu-logo"
            src="/vlu-shield.jpg"
            alt="Biểu tượng Trường Đại học Văn Lang"
          />
          <h1 id="staff-portal-title">Trang này được xây dựng dành riêng cho Sinh viên VLU.</h1>
          <p className="login-description">
            Cán bộ/Giảng viên và tài khoản quản trị vui lòng chuyển sang trang Quản trị để bắt đầu sử dụng.
          </p>
          <a className="microsoft-button" href="/quantri">
            <span>Chuyển sang trang Quản trị</span>
          </a>
          <p className="login-help">
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => { setBusy(true); void logout().catch(() => setBusy(false)); }}
            >
              {busy ? "Đang đăng xuất…" : "Đăng xuất khỏi EduPath AI"}
            </button>
          </p>
        </section>
      </main>
    </div>
  );
}

function AuthenticatedApp({ isLoginRoute }: { isLoginRoute: boolean }) {
  const [auth, setAuth] = useState<AuthResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Cố vấn học tập and the Khoa's admins (AD-AST-05…08, 2026-11-03): a tab opened from Quản lý sinh viên carries ?sv=<student>,
  // kept for this tab.
  const advisorStudent = useMemo(() => takeAdvisorStudentFromUrl(), []);

  const refreshAuth = useCallback(async () => {
    try {
      const current = await getCurrentUser();
      // Leave /login or /auth/callback for the return address before the workspace renders: it reads its page from
      // the hash, which the return address may carry (/dashboard#profile after "Đăng nhập lại").
      const returnTo = safeReturnTo(window.location.search);
      if (current.authenticated && returnTo !== "/quantri"
        && (isLoginRoute || window.location.pathname.replace(/\/+$/, "") === "/auth/callback")) {
        window.history.replaceState({}, "", returnTo);
      }
      setAuth(current);
      setLoadError(null);
    } catch {
      setLoadError("Không thể kết nối đến máy chủ EduPath AI. Vui lòng thử lại sau.");
      setAuth({ authenticated: false });
    }
  }, [isLoginRoute]);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    if (auth?.authenticated) {
      // The workspace and the staff notice set their own tab titles.
      if (safeReturnTo(window.location.search) === "/quantri") window.location.replace("/quantri");
    } else {
      document.title = "Đăng nhập · EduPath AI";
      if (auth || isLoginRoute) {
        const search = new URLSearchParams(window.location.search);
        const loginSearch = new URLSearchParams();
        if (search.has("authError")) {
          loginSearch.set("authError", search.get("authError") ?? "callback_failed");
        }
        if (search.has("returnTo")) {
          loginSearch.set("returnTo", safeReturnTo(window.location.search));
        }
        const query = loginSearch.toString();
        window.history.replaceState({}, "", `/login${query ? `?${query}` : ""}`);
      }
    }
  }, [auth, isLoginRoute]);

  const authError = useMemo(() => getAuthError(), []);

  if (!auth && !isLoginRoute) {
    return <main className="loading-screen">Đang kiểm tra phiên đăng nhập…</main>;
  }

  if (!auth?.authenticated) {
    return <LoginPage error={authError?.message ?? loadError} portalRestricted={authError?.portalRestricted ?? false} />;
  }

  if (auth.studentPortal === false) {
    // An admin-portal account in the tab of a student it advises sees that student's portal; the API checks the class
    // on every request (advisor-view.ts). Anyone else gets the way back to the admin portal.
    if (advisorStudent && canAccessAdmin(auth.user.role)) {
      installAdvisorFetch(advisorStudent);
      // The banner names the account as the admin header does: only the name of "MSSV - Họ tên - Lớp".
      return <StudentWorkspace user={auth.user} advisor={{ name: personName(auth.user.name), role: auth.user.role }} />;
    }
    return <StaffPortalNotice />;
  }

  // A student's own session never works for another student.
  if (advisorStudent) stopActing();
  return <StudentWorkspace user={auth.user} />;
}

export default function App() {
  const route = resolveAppRoute(window.location.pathname, window.location.search);

  useEffect(() => {
    if (route === "landing") {
      document.title = "EduPath AI · Hiểu năng lực, định hướng tương lai";
    }
  }, [route]);

  // The overview is public and renders even when the API is unavailable.
  // The landing page checks the session separately to update its portal links.
  if (route === "policy" || route === "faq") {
    return <PublicInformationPage page={route} />;
  }
  // An address the app does not know says so (2026-11-04), instead of opening the student portal under it.
  if (route === "notFound") return <NotFoundPage admin={isAdminArea(window.location.pathname)} />;
  return route === "landing"
    ? <LandingPage />
    : route === "admin" ? <AdminPortal />
      : <AuthenticatedApp isLoginRoute={route === "login"} />;
}

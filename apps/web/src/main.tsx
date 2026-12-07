// First on purpose: the production build has always applied the record styles ahead of every other start-up
// stylesheet (they shipped as their own file, linked before the main one). Rules of the same specificity in the
// admin and portal sheets therefore win over them, e.g. where "Hồ sơ sinh viên" shows a transcript; importing
// the sheet here keeps that order whichever way the bundler groups the modules.
import "./student/common/student-records.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { PageErrorBoundary } from "./core/page-errors";
import { syncPageScale } from "./core/page-scale";
import "./core/styles.css";
import "./core/ui-controls.css";
import "./shared/display-format.css";

const root = document.getElementById("root");
if (!root) throw new Error("Root element was not found");

// Each page's scale (page-scale.ts, styles.css) by its address, before the first paint; the pages that a session check
// may swap (Đăng nhập, the student portal) set their own with usePageScale.
syncPageScale();

createRoot(root).render(
  <StrictMode>
    {/* Anything that fails to draw outside a portal page: a message and "Tải lại trang", never a blank screen. */}
    <PageErrorBoundary whole>
      <App />
    </PageErrorBoundary>
  </StrictMode>
);

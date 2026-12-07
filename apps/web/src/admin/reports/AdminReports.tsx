import { useEffect, useState, type ReactNode } from "react";
import { reportViewOf } from "../admin-navigation";
import { REPORTS_API, filtersFromSearch, filtersToSearch, useReport, EMPTY_FILTERS, type ReportFilterState } from "./admin-report-api";
import { TooltipLayer } from "./admin-report-charts";
import type { ReportOptions } from "./admin-report-types";
import "../common/table-sort.css";
import "./admin-reports.css";
import type { Shell } from "./ReportParts";
import { DashboardPage } from "./ReportDashboardPage";
import { ProgressPage } from "./ReportProgressPage";
import { RiskPage } from "./ReportRiskPage";
import { SkillsPage } from "./ReportSkillsPage";
import { CareersPage } from "./ReportCareersPage";
import { CoursesPage } from "./ReportCoursesPage";
import { AuditLogPage } from "./ReportAuditLogPage";

// Tổng quan của cổng quản trị (AD-REPORT-01…12): Thống kê, Tiến độ, Nguy cơ, Kỹ năng thiếu, Vị trí mục tiêu, Môn đề xuất
// and Nhật ký. Rebuilt on 2026-11-22 from the preview the user approved ("Triển khai đi") after two corrections:
// charts of many kinds and statistics tables stay ("biểu đồ tròn và nhiều dạng"), and every page has its own layout
// ("mỗi trang nó có một cái giao diện khác nhau"). What went away with it: the Toàn khóa | Từng khóa switches (the Khóa
// filter and the per-cohort charts and tables answer both), the "Thao tác gần đây" drawer, the second title and lead
// of each page, the coverage line and the grey lines under the cards (one "Cách tính" panel per page says the bases).
// Every admin sees and exports everything; a cố vấn học tập sees the students of their classes. Progress and risk are
// the student's own Tổng quan numbers (server: readOverview), never AI.
// Contract: admin-report-types.ts; requests: admin-report-api.ts; charts: admin-report-charts.tsx.

/** The filters of the report pages, kept in the address bar so they survive page changes, reloads and shared links. */
function useReportFilters(): [ReportFilterState, (next: ReportFilterState) => void] {
  const [filters, setState] = useState<ReportFilterState>(() => (typeof window === "undefined" ? EMPTY_FILTERS : filtersFromSearch(window.location.search)));
  useEffect(() => {
    const onPop = () => setState(filtersFromSearch(window.location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const set = (next: ReportFilterState) => {
    setState(next);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${filtersToSearch(next)}`);
  };
  return [filters, set];
}

/* ------------------------------------------------------------------ the page */

/**
 * Every page of the Tổng quan group. `heading` is the workspace's eyebrow and title, drawn here so the filters and
 * "Cách tính" sit on its row.
 */
export default function AdminReports({ path, navigate, heading }: { path: string; navigate: (path: string) => void; heading?: ReactNode }) {
  const view = reportViewOf(path) ?? "dashboard";
  const [filters, setFilters] = useReportFilters();
  const options = useReport<ReportOptions>(`${REPORTS_API}/options`);
  const shell: Shell = { heading, filters, setFilters, options: options.data, navigate };
  return <div className="rp">
    <TooltipLayer root="rp" />
    {view === "dashboard" ? <DashboardPage shell={shell} />
      : view === "progress" ? <ProgressPage shell={shell} />
        : view === "risk" ? <RiskPage shell={shell} />
          : view === "skills" ? <SkillsPage shell={shell} />
            : view === "careers" ? <CareersPage shell={shell} />
              : view === "courses" ? <CoursesPage shell={shell} />
                : <AuditLogPage heading={heading} scoped={Boolean(options.data?.scope)} />}
  </div>;
}

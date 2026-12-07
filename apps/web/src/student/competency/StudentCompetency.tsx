import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../common/student-icons";
import { useLiveData } from "../../shared/use-live-data";
import { isValidConsent, policyVersion } from "../../public-pages/public-information";
import { competencyPolicyHref } from "../../public-pages/public-links";
import type { StudentProfile } from "../overview/StudentOverview";
import {
  specialtyLabel, type AiStatus, type AssessmentStatusResponse, type LatestAssessmentResponse, type PreviousAiComment, type StoredAssessment,
} from "../../shared/competency-assessment-types";
import {
  COMPETENCY_API, PRECONDITION_COPY, dataUsedLine, errorMessage, isPreconditionError, missingRequirements, missingRequirementsMessage, type PreconditionError,
} from "./student-competency-data";
import { withCurrentLevels } from "./competency-levels";
import { requiredThresholdOutdatedText } from "./competency-career";
import { aiStateCopy, mapAiOutput, shouldPoll, normalizePreviousComment, ownComment, previousComment } from "./competency-ai-comment";
import { thesisWayAdvised, thesisPlanOutdatedText, lateBeforeStudyTerm, physicalEducationOutdated } from "./competency-calc-versions";
import "../curriculum/student-curriculum.css";
import "../graduation/student-graduation.css";
import "../common/student-records.css";
import { isAdvisorView } from "../common/advisor-view";
import CareerTargetDialog from "../career/CareerTargetDialog";
import { ActingConfirmDialog, assessmentConfirm } from "../common/acting-confirm";
import { DeleteConfirmDialog } from "../common/DeleteConfirmDialog";
import { useModalDialog } from "../../shared/use-modal-dialog";
import { jsonWrite } from "../../shared/json-request";
import { announceSessionExpired } from "../../core/auth-api";
import "./student-competency.css";
import type { CompetencyView } from "./CompetencyParts";
import { Overview, HistorySection, ProgressSection, GraduationSection } from "./CompetencySections";
import { SkillsSection } from "./CompetencySkillsSection";
import { NoTargetGap, GapSummary, GapTable, GapHistory, CoursesSection } from "./SkillGapSections";
import { AiPanel } from "./CompetencyAiPanel";

// Two student pages share this module and one stored assessment:
// - #competency ("Đánh giá năng lực", STU-COMP): overall and group scores, the proficiency table,
//   progress versus the training plan and the graduation check of the graduation page;
// - #skill-gap ("Khoảng trống kỹ năng", STU-GAP): career fit, missing skills and their shortfall,
//   the courses that close them and the skills to study alone.

type Profile = Pick<StudentProfile, "careerPositionId" | "careerPosition"> & { specialty?: string | null };
type ApiError = Error & { code?: string; status?: number };

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...init });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) {
    if (response.status === 401) announceSessionExpired();
    const error: ApiError = new Error(errorMessage(data.error ?? (response.status === 404 ? "not_found" : null)));
    error.code = data.error; error.status = response.status;
    throw error;
  }
  return data;
}
async function readLatest(response: Response): Promise<LatestAssessmentResponse> {
  const data = await response.json().catch(() => ({})) as LatestAssessmentResponse & { error?: string };
  if (!response.ok) throw new Error(errorMessage(data.error, "Chưa tải được kết quả đánh giá năng lực."));
  return {
    assessment: data.assessment ?? null, aiEnabled: Boolean(data.aiEnabled), workerOnline: Boolean(data.workerOnline),
    consentVersion: typeof data.consentVersion === "string" ? data.consentVersion : null, previous: normalizePreviousComment(data.previous),
    ...(Array.isArray(data.thesisPlanOutdated) && data.thesisPlanOutdated.length ? { thesisPlanOutdated: data.thesisPlanOutdated.filter((code) => typeof code === "string") } : {}),
  };
}
async function readTranscriptPresence(response: Response): Promise<boolean> {
  if (!response.ok) throw new Error("Chưa kiểm tra được bảng điểm.");
  const data = await response.json().catch(() => ({})) as { transcript?: unknown };
  return Boolean(data.transcript);
}

function ConsentDialog({ busy, onClose, onConfirm }: { busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const modal = useModalDialog(onClose, busy);
  const [checked, setChecked] = useState(false);
  return <dialog ref={modal.ref} className="sr-confirm-dialog scomp-dialog" aria-labelledby="scomp-consent-title" aria-describedby="scomp-consent-text" onCancel={modal.onCancel}>
    <h2 id="scomp-consent-title">Đồng ý đánh giá năng lực</h2>
    <div id="scomp-consent-text">
      <p>EduPath AI sẽ dùng bảng điểm, khóa, chuyên ngành và vị trí nghề nghiệp mục tiêu của bạn để tính điểm năng lực, khoảng trống kỹ năng và gợi ý học phần. Kết quả được lưu trong tài khoản của bạn (tối đa 20 lần gần nhất) đến khi bạn xóa.</p>
      <p>Nếu nhận xét AI được bật, mô hình chạy trên Cloudflare Workers AI chỉ nhận mã, tên học phần, điểm và kết quả đã tính — không nhận họ tên, MSSV, email hay tệp PDF.</p>
    </div>
    <label className="sr-confirm scomp-consent-check"><input type="checkbox" checked={checked} disabled={busy} onChange={(event) => setChecked(event.target.checked)} /><span>Tôi đồng ý để EduPath AI xử lý dữ liệu học tập của tôi cho việc đánh giá năng lực theo <a href={competencyPolicyHref} target="_blank" rel="noreferrer">Chính sách bảo mật</a>.</span></label>
    <div className="sr-actions sr-form-actions">
      <button type="button" className="sr-secondary" disabled={busy} onClick={onClose} autoFocus>Để sau</button>
      <button type="button" className="sw-primary" disabled={busy || !checked} onClick={onConfirm}>{busy ? "Đang đánh giá…" : "Đồng ý và đánh giá"}</button>
    </div>
  </dialog>;
}

function DeleteDialog(props: { busy: boolean; error: string; onClose: () => void; onConfirm: () => void }) {
  return <DeleteConfirmDialog id="scomp-delete-title" title="Xóa kết quả đánh giá" className="scomp-dialog" {...props}>Xóa toàn bộ kết quả đánh giá năng lực và nhận xét AI đã lưu, đồng thời rút lại sự đồng ý cho việc đánh giá? Bảng điểm và hồ sơ của bạn vẫn được giữ nguyên. Bạn có thể đánh giá lại bất cứ lúc nào.</DeleteConfirmDialog>;
}

/* ------------------------------------------------------------------- page */

/**
 * What the assessment is computed from: the transcript and the specialty (plan "Một bước để bắt đầu", 2026-11-14), and on
 * Khoảng trống kỹ năng the target career too, chosen on Định hướng nghề nghiệp.
 */
/** onCareer: "Đổi"/"Chọn" of the target opens the popup of this page (user 2026-11-17) instead of going to Định hướng nghề nghiệp. */
function Checklist({ hasTranscript, transcriptFailed, profile, suggestion, view, onCareer }: { hasTranscript: boolean | null; transcriptFailed: boolean; profile: Profile | null; suggestion: string | null; view: CompetencyView; onCareer?: () => void }) {
  const specialty = profile?.specialty ?? null;
  const items: { label: string; done: boolean | null; value: string; note?: string | null; href: string; edit: string; add: string; action?: () => void }[] = [
    { label: "Bảng điểm", done: hasTranscript, value: transcriptFailed ? "Chưa kiểm tra được — thử tải lại trang" : hasTranscript === null ? "Đang kiểm tra…" : hasTranscript ? "Đã import" : "Chưa có bảng điểm", href: "#profile", edit: "Chỉnh sửa", add: "Bổ sung" },
    { label: "Chuyên ngành", done: profile ? Boolean(specialty) : null, value: profile ? (specialty ? specialtyLabel(specialty) : "Chưa chọn") : "Đang tải…", note: !specialty ? suggestion : null, href: "#profile", edit: "Chỉnh sửa", add: "Bổ sung" },
    ...(view === "gap" ? [{ label: "Vị trí nghề nghiệp mục tiêu", done: profile ? Boolean(profile.careerPositionId) : null, value: profile?.careerPosition?.nameVi ?? (profile ? "Chưa chọn" : "Đang tải…"), href: "#career", edit: "Đổi", add: "Chọn", action: onCareer }] : []),
  ];
  return <ul className="scomp-checklist" aria-label="Điều kiện đánh giá">{items.map((item) => <li key={item.label}>
    <span className={`so-check ${item.done ? "so-check-done" : ""}`} aria-hidden="true">{item.done ? <Icon name="check" /> : null}</span>
    <span className="scomp-check-text"><strong>{item.label}</strong><span>{item.value}</span>{item.note && <span className="scomp-suggestion">{item.note}</span>}</span>
    <span className="sr-only">{item.done === null ? "Chưa xác định" : item.done ? "Đã có" : "Chưa có"}</span>
    {item.action ? <button type="button" className="sw-text-link" onClick={item.action} aria-haspopup="dialog">{item.done ? item.edit : item.add}</button>
      : <a className="sw-text-link" href={item.href}>{item.done ? item.edit : item.add}</a>}
  </li>)}</ul>;
}

const HEADER_COPY: Record<CompetencyView, { title: string; resultTitle: string; lead: string; introTitle: string; intro: string }> = {
  competency: {
    title: "Đánh giá năng lực của bạn", resultTitle: "Kết quả đánh giá năng lực",
    lead: "Hệ thống tính điểm từng kỹ năng từ bảng điểm và trọng số học phần do Khoa cấu hình, xếp mức thành thạo theo nhóm năng lực và đối chiếu tiến độ học tập.",
    introTitle: "Chưa có kết quả đánh giá",
    intro: "Khi hồ sơ có bảng điểm và chuyên ngành, bấm “Đánh giá năng lực” để xem điểm theo từng nhóm năng lực, mức thành thạo của từng kỹ năng, tiến độ so với kế hoạch đào tạo và điều kiện xét tốt nghiệp. Kết quả chỉ mang tính tham khảo.",
  },
  gap: {
    title: "Phân tích khoảng trống kỹ năng", resultTitle: "Kết quả phân tích khoảng trống kỹ năng",
    lead: "Khoảng trống được tính từ điểm từng kỹ năng ở trang Đánh giá năng lực, so với ngưỡng mà vị trí nghề nghiệp mục tiêu của bạn yêu cầu.",
    introTitle: "Chưa có kết quả phân tích",
    intro: "Khoảng trống kỹ năng được tính cùng lúc với đánh giá năng lực, so với vị trí nghề nghiệp mục tiêu bạn chọn ở Định hướng nghề nghiệp. Bấm “Đánh giá năng lực” để bắt đầu. Kết quả chỉ mang tính tham khảo.",
  },
};

/** notice: shown under the result panel when the workspace passes one (it passed "Hồ sơ của bạn chưa đầy đủ" until 2026-11-14). */
/** onProfileChanged: the workspace reads the profile again (the target chosen in the popup of Khoảng trống kỹ năng). */
export default function StudentCompetency({ profile, view = "competency", notice, onProfileChanged }: { profile: Profile | null; view?: CompetencyView; notice?: ReactNode; onProfileChanged?: () => void }) {
  const [revision, setRevision] = useState(0);
  const live = useLiveData(`${COMPETENCY_API}/latest`, revision, readLatest);
  const transcript = useLiveData("/api/student/transcript", 0, readTranscriptPresence);
  const [current, setCurrent] = useState<LatestAssessmentResponse | null>(null);
  useEffect(() => { if (live.data) setCurrent(live.data); }, [live.data]);
  const data = current ?? live.data;
  const assessment = data?.assessment ?? null;
  const [busy, setBusy] = useState<"run" | "ai" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<PreconditionError | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [consentOpen, setConsentOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [actingConfirm, setActingConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  // "Đổi vị trí nghề nghiệp mục tiêu" (user 2026-11-17): the popup, and what the page says once a target is saved.
  const [careerOpen, setCareerOpen] = useState(false);
  const [targetNotice, setTargetNotice] = useState("");
  const targetSaved = (text: string, reassessed: boolean) => {
    setCareerOpen(false);
    setTargetNotice(text);
    onProfileChanged?.();
    // The API stored a new assessment for the new target: the page reads it like after "Đánh giá lại".
    if (reassessed) setRevision((value) => value + 1);
  };

  // The newest comment this page session has shown (the assessment's own, or the older one the API sent): "Đánh giá lại"
  // answers with the new assessment alone, so the page keeps showing it, dimmed, until the new comment is ready.
  const served = data?.previous ?? null;
  const [remembered, setRemembered] = useState<PreviousAiComment | null>(null);
  useEffect(() => {
    const shown = (assessment && ownComment(assessment)) ?? served;
    if (shown) setRemembered(shown);
  }, [assessment, served]);
  const shownPrevious = previousComment({ assessment, aiEnabled: data?.aiEnabled ?? false, served, remembered });

  const aiStatus: AiStatus | null = assessment?.ai.status ?? null;
  const assessmentId = assessment?.id ?? null;
  const previous = useRef<{ id: string | null; status: AiStatus | null }>({ id: null, status: null });
  useEffect(() => {
    const before = previous.current;
    previous.current = { id: assessmentId, status: aiStatus };
    if (!assessmentId || before.id !== assessmentId || before.status === aiStatus || !aiStatus) return;
    setAnnouncement(aiStatus === "completed" ? "Đã có nhận xét từ EduPath AI." : aiStatus === "failed" ? "Chưa tạo được nhận xét AI." : aiStateCopy(aiStatus, data?.workerOnline ?? false, data?.aiEnabled ?? false).title);
  }, [assessmentId, aiStatus, data?.workerOnline, data?.aiEnabled]);

  // Poll the small status payload only while the AI comment can still change.
  useEffect(() => {
    if (!assessmentId || !shouldPoll(aiStatus)) return;
    const pending = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const status = await send<AssessmentStatusResponse>(`${COMPETENCY_API}/latest/status`, { signal: pending.signal });
        if (pending.signal.aborted) return;
        if (status.id !== assessmentId || status.aiStatus !== aiStatus) {
          const latest = await readLatest(await fetch(`${COMPETENCY_API}/latest`, { credentials: "include", cache: "no-store", signal: pending.signal }));
          if (!pending.signal.aborted) setCurrent(latest);
          return;
        }
        setCurrent((value) => value && value.workerOnline !== status.workerOnline ? { ...value, workerOnline: status.workerOnline } : value);
      } catch { /* a failed poll keeps the last state; the next one tries again */ }
      if (!pending.signal.aborted) timer = setTimeout(() => void poll(), 2000);
    };
    timer = setTimeout(() => void poll(), 2000);
    return () => { pending.abort(); clearTimeout(timer); };
  }, [assessmentId, aiStatus]);

  const run = async (consented: boolean) => {
    setConsentOpen(false); setBusy("run"); setError(""); setAnnouncement("Đang tính kết quả đánh giá năng lực…");
    try {
      const response = await send<{ assessment: StoredAssessment }>(`${COMPETENCY_API}`, { method: "POST", headers: { "Content-Type": "application/json", ...(consented ? { "X-Consent-Policy-Version": policyVersion } : {}) }, body: "{}" });
      setBlocked(null);
      previous.current = { id: response.assessment.id, status: response.assessment.ai.status };
      setCurrent((value) => ({ assessment: response.assessment, aiEnabled: value?.aiEnabled ?? data?.aiEnabled ?? false, workerOnline: value?.workerOnline ?? data?.workerOnline ?? false, consentVersion: consented ? policyVersion : value?.consentVersion ?? data?.consentVersion ?? null }));
      setAnnouncement("Đã cập nhật kết quả đánh giá năng lực.");
    } catch (e) {
      const failure = e as ApiError;
      if (isPreconditionError(failure.code)) { setBlocked(failure.code); setAnnouncement(PRECONDITION_COPY[failure.code].title); }
      else if (failure.code === "consent_required" && isAdvisorView()) {
        // A cố vấn học tập never consents for the student; the API runs it without consent (policy 2026-11-03).
        setError("Chưa chạy được Đánh giá năng lực thay sinh viên. Vui lòng thử lại sau."); setAnnouncement("");
      } else if (failure.code === "consent_required") {
        // The server holds no consent for this student: ask instead of failing.
        setCurrent((value) => value ? { ...value, consentVersion: null } : value);
        setAnnouncement(""); setConsentOpen(true);
      } else {
        // policy_outdated means this page is older than the server's policy: only a reload helps.
        if (failure.code === "policy_outdated") setCurrent((value) => value ? { ...value, consentVersion: null } : value);
        setError(failure.message); setAnnouncement("");
      }
    } finally { setBusy(null); }
  };
  const hasTranscript = transcript.loading ? null : transcript.error ? null : transcript.data;
  const missing = missingRequirements(hasTranscript, profile);
  // Consent is per student and kept by the server (GET /latest consentVersion), never per browser; one that still counts
  // (from 2026-10-25) is not asked again.
  const start = () => {
    if (missing.length) { setAnnouncement(""); setError(missingRequirementsMessage(missing)); return; }
    // A cố vấn học tập runs it for the student without the consent dialog (advisor-view.ts; the API records no consent),
    // once confirmed: the result is replaced and the student is told (QA 2026-11-07).
    if (isAdvisorView()) { setActingConfirm(true); return; }
    if (isValidConsent(data?.consentVersion)) void run(false); else setConsentOpen(true);
  };
  const confirmConsent = () => { void run(true); };
  const regenerate = async () => {
    if (!assessment) return;
    setBusy("ai"); setError("");
    try {
      const response = await send<{ aiStatus: AiStatus }>(`${COMPETENCY_API}/${encodeURIComponent(assessment.id)}/ai`, jsonWrite("POST"));
      setCurrent((value) => value?.assessment?.id === assessment.id ? { ...value, assessment: { ...value.assessment, ai: { ...value.assessment.ai, status: response.aiStatus, errorCode: null } } } : value);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };
  const cancelAi = async () => {
    if (!assessment) return;
    setBusy("ai"); setError("");
    try {
      await send<{ cancelled: boolean }>(`${COMPETENCY_API}/${encodeURIComponent(assessment.id)}/ai`, jsonWrite("DELETE"));
      setCurrent(await readLatest(await fetch(`${COMPETENCY_API}/latest`, { credentials: "include", cache: "no-store" })));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };
  const remove = async () => {
    setBusy("delete"); setDeleteError("");
    try {
      await send<{ deleted: boolean }>(`${COMPETENCY_API}`, jsonWrite("DELETE", { confirmed: true }));
      setDeleteOpen(false);
      // Every result and comment is gone: none comes back dimmed after the next assessment.
      setRemembered(null);
      setCurrent((value) => ({ assessment: null, aiEnabled: value?.aiEnabled ?? false, workerOnline: value?.workerOnline ?? false, consentVersion: null }));
      setAnnouncement("Đã xóa kết quả đánh giá năng lực và rút lại sự đồng ý.");
    } catch (e) { setDeleteError((e as Error).message); }
    finally { setBusy(null); }
  };

  // Stored scores are read on the current level scale (comp-calc-v10), older results included.
  const result = useMemo(() => (assessment ? withCurrentLevels(assessment.result) : null), [assessment]);
  const peOutdated = result ? physicalEducationOutdated(result) : null;
  // comp-calc-v23: a course of the thesis group the student placed in Kế hoạch học kỳ that this result leaves out.
  const thesisPlanNote = result ? thesisPlanOutdatedText(result, data?.thesisPlanOutdated) : null;
  // comp-calc-v25 (user 2026-11-16): Bắt buộc needs Khá like Ưu tiên; an older result asks for Đánh giá lại where the thresholds show.
  const thresholdNote = result && view === "gap" ? requiredThresholdOutdatedText(result) : null;
  const mapped = useMemo(() => assessment && result && assessment.ai.status === "completed" ? mapAiOutput(assessment.ai.output, result) : null, [assessment, result]);
  // The result was computed for meta.specialty / meta.career; say so when the profile changed since. The target career
  // matters only to Khoảng trống kỹ năng. profile.specialty is undefined only while an older API is serving: skip that
  // comparison then.
  const profileChanged = Boolean(result && profile && (
    (profile.specialty !== undefined && (profile.specialty ?? null) !== result.meta.specialty)
    || (view === "gap" && (profile.careerPositionId ?? null) !== (result.meta.career?.id ?? null))));
  // Khoảng trống kỹ năng with no target career: the page asks for one (mockup F) instead of the target's summary; the
  // courses for the weak skills, which need no target, stay below it.
  const noTarget = view === "gap" && profile !== null && !profile.careerPositionId && (!result || !result.career);
  const copy = HEADER_COPY[view];
  const aiPanel = assessment && <AiPanel assessment={assessment} aiEnabled={data?.aiEnabled ?? false} workerOnline={data?.workerOnline ?? false} busy={busy !== null} onRegenerate={() => void regenerate()} onCancel={() => void cancelAi()} view={view} previous={shownPrevious} />;
  return <div className="scomp-page">
    <section className="sw-panel scomp-header" aria-labelledby="scomp-title">
      <div className="scomp-header-main">
        <div>
          <h2 id="scomp-title">{assessment ? copy.resultTitle : copy.title}</h2>
          <p className="scomp-lead">{copy.lead}</p>
        </div>
        <div className="scomp-header-actions">
          <button type="button" className="sw-primary" disabled={busy !== null || live.loading} onClick={start}><Icon name={assessment ? "refresh" : "chart"} />{busy === "run" ? "Đang đánh giá…" : assessment ? "Đánh giá lại" : "Đánh giá năng lực"}</button>
          {assessment && view === "competency" && !isAdvisorView() && <button type="button" className="sr-secondary sr-danger" disabled={busy !== null} onClick={() => { setDeleteError(""); setDeleteOpen(true); }}><Icon name="trash" />Xóa kết quả đánh giá</button>}
        </div>
      </div>
      <Checklist hasTranscript={hasTranscript} transcriptFailed={!transcript.loading && Boolean(transcript.error)} profile={profile} suggestion={result?.specialtySuggestion?.text ?? null} view={view}
        onCareer={view === "gap" ? () => { setTargetNotice(""); setCareerOpen(true); } : undefined} />
      {targetNotice && <div className="sr-success" role="status">{targetNotice}</div>}
      {profileChanged && !noTarget && <p className="scomp-meta">Hồ sơ đã thay đổi sau lần đánh giá này. Bấm “Đánh giá lại” để cập nhật kết quả.</p>}
      {result && !thesisWayAdvised(result.meta.calcVersion) && <p className="scomp-meta">Kết quả này được tính trước khi hệ thống đề xuất một phương án cho nhóm đồ án tốt nghiệp (Đồ án tốt nghiệp, hoặc Chuyên đề tốt nghiệp thay thế). Bấm “Đánh giá lại” để cập nhật gợi ý học phần.</p>}
      {result && thesisPlanNote && <p className="scomp-meta">{thesisPlanNote}</p>}
      {thresholdNote && <p className="scomp-meta">{thresholdNote}</p>}
      {result && view === "competency" && !lateBeforeStudyTerm(result.meta.calcVersion) && <p className="scomp-meta">Kết quả này được tính trước khi hệ thống sửa cách tính tiến độ: môn của học kỳ đang học không còn bị tính là chậm, tín chỉ môn điều kiện (GDTC, GDQP) không được cộng, và nhóm tự chọn ghi đúng số tín chỉ còn thiếu. Bấm “Đánh giá lại” để cập nhật.</p>}
      {result && peOutdated && <p className="scomp-meta">Kết quả này được tính trước khi hệ thống ghi nhận học phần giáo dục thể chất bạn đã học ({peOutdated.join(", ")}) cho các học phần Giáo dục thể chất trong chương trình đào tạo. Bấm “Đánh giá lại” để cập nhật.</p>}
      {assessment && <p className="scomp-data-line">{dataUsedLine(assessment)}</p>}
      <p className="scomp-live" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
      {error && <div className="sr-error" role="alert">{error}</div>}
      {live.error && !data && <div className="sr-error" role="alert">{live.error}<button type="button" onClick={() => setRevision((n) => n + 1)}>Thử lại</button></div>}
    </section>
    {notice}
    {live.loading && !data && <section className="sw-panel scomp-section scomp-loading" aria-busy="true"><p>Đang tải kết quả đánh giá…</p><div /><div /><div /></section>}
    {blocked && <section className="sw-panel scomp-section" aria-labelledby="scomp-blocked-title"><div className="sw-empty scomp-empty"><span className="scomp-empty-icon" aria-hidden="true"><Icon name={blocked === "transcript_required" ? "document" : "info"} /></span><h3 id="scomp-blocked-title">{PRECONDITION_COPY[blocked].title}</h3><p>{PRECONDITION_COPY[blocked].text}</p>{PRECONDITION_COPY[blocked].action && <a className="sw-outline" href={PRECONDITION_COPY[blocked].action!.href}>{PRECONDITION_COPY[blocked].action!.label}</a>}</div></section>}
    {noTarget && data && !blocked && <NoTargetGap assessed={Boolean(assessment)} />}
    {data && !assessment && !blocked && !noTarget && <section className="sw-panel scomp-section" aria-labelledby="scomp-intro-title"><div className="sw-empty scomp-empty">
      <span className="scomp-empty-icon" aria-hidden="true"><Icon name={view === "gap" ? "target" : "chart"} /></span>
      <h3 id="scomp-intro-title">{copy.introTitle}</h3>
      <p>{copy.intro}</p>
    </div></section>}
    {assessment && result && (view === "gap" ? <>
      {/* An assessment made before the target was chosen names it and asks to assess again. */}
      {!noTarget && <GapSummary result={result} targetName={result.career ? null : profile?.careerPosition?.nameVi ?? null} />}
      {aiPanel}
      <GapTable result={result} />
      <GapHistory result={result} />
      <CoursesSection result={result} ai={mapped} />
    </> : <>
      <Overview result={result} />
      {aiPanel}
      <HistorySection result={result} />
      <SkillsSection key={assessment.id} result={result} />
      <ProgressSection result={result} />
      <GraduationSection />
    </>)}
    {consentOpen && <ConsentDialog busy={busy === "run"} onClose={() => setConsentOpen(false)} onConfirm={confirmConsent} />}
    {careerOpen && <CareerTargetDialog currentId={profile?.careerPositionId ?? null} onClose={() => setCareerOpen(false)} onSaved={targetSaved} />}
    {deleteOpen && <DeleteDialog busy={busy === "delete"} error={deleteError} onClose={() => setDeleteOpen(false)} onConfirm={() => void remove()} />}
    {actingConfirm && <ActingConfirmDialog {...assessmentConfirm(Boolean(assessment))} onClose={() => setActingConfirm(false)}
      onConfirm={() => { setActingConfirm(false); void run(false); }} />}
  </div>;
}

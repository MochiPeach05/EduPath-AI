// The data of Lộ trình học tập as the API sends and stores it (mirrors apps/api/src/study-plan): the plan, the courses with their context, the AI roadmap's proposal.

export type CourseState = "passed" | "exempt" | "failed" | "in_progress" | "graded_unknown" | "not_taken" | "not_in_curriculum";
export type PlanTerm = { code: string; courses: { code: string }[] };
/**
 * What taking the AI roadmap's proposal in added (when the student pressed Áp dụng): the roadmap's time, the term it
 * prepares, the courses added and when. Kept in the plan so "Kế hoạch học kỳ" names them on later visits too.
 */
export type AiAdded = { completedAt: string; term: string; codes: string[]; addedAt: string };
/**
 * roadmapId: the AI roadmap whose proposal the plan has taken in (Áp dụng) or the student declined (Bỏ qua); aiAdded:
 * what taking it in added (null: nothing to say); kept: courses the page proposed to take out and the student kept (Bỏ
 * qua), never proposed again while they stay planned.
 */
export type StudyPlanData = { schemaVersion: 1; roadmapId?: string | null; aiAdded?: AiAdded | null; kept?: string[]; terms: PlanTerm[] };
export type TriState = "pass" | "fail" | "unknown";
/** What the cohort's own training plan asks of a CTĐT elective group ("Chọn 2 trong 6 HP…", study-plan/context.ts planChoices). */
export type StudyPlanChoice = { courses: number; sections: { label: string; termCode: string }[] };

export type StudyPlanCourse = {
  code: string; name: string; credits: number; type: string; kind: "mandatory" | "elective"; group: string | null;
  conditional: boolean; applicable: boolean; specialtyName: string | null; standardTerm: string | null;
  prerequisites: string[]; prior: string[]; state: CourseState; inProgressTerm: string | null; onlyInStandard?: boolean;
  planTerm: string | null; offeredTerms: string[];
  /** Opened every term whatever the training plans list: English (API opensEveryTerm); absent before 2026-11-04. */
  everyTerm?: boolean; grade: string | null; takenTerm: string | null; attempts: number; equivalent: string | null;
  /** The classes of every cohort from the term of today on (API StudyPlanClass, 2026-11-08); absent before. */
  classes?: StudyPlanClass[];
  /**
   * The PE elective that fills this numbered GDTC course of the CTĐT (API course-state.ts physicalEducationFills, 2026-11-10):
   * the state, grade and term are that elective's. Absent otherwise.
   */
  filledBy?: { code: string; name: string } | null;
};

/**
 * A class: the term a cohort studies the course in, by its training plan ("plan") or, for a cohort without one, its CTĐT
 * ("curriculum"). major: the short name of another major ("HTTT"), null for the student's own.
 */
export type StudyPlanClass = { term: string; cohort: string; major: string | null; source: "plan" | "curriculum" };
export type StudyPlanGraduationGroup = {
  label: string; kind: "mandatory" | "elective"; unit: "môn" | "TC"; required: number | null; passed: number | null; status: TriState; courseCodes: string[];
};
export type StudyPlanUnmatched = { code: string; name: string; credits: number; state: CourseState; grade: string | null; term: string | null };
/**
 * The elective group a thesis course completes alone and the way the system recommends for it (apps/api/src/study-plan/
 * context.ts planThesis, user 2026-11-03): a path already taken stays, else an internal rule (user 2026-11-10: "cài đặt
 * ngầm trong hệ thống", never explained to the student); way null without one. The page follows the way the student chose
 * in the plan over it (thesisChoice). replacements: the replacement path; others: the group's other courses.
 */
export type StudyPlanThesis = {
  group: string; thesis: string; replacements: string[]; others: string[];
  path: "not_started" | "thesis_in_progress" | "replacement"; way: "thesis" | "replacement" | null;
};
export type StudyPlanContext = {
  cohortCode: string | null; specialty: string | null; specialtyLabel: string | null;
  curriculum: { name: string; totalCredits: number | null } | null; hasTranscript: boolean;
  currentTerm: string; studyTerm: string | null; admissionYear: number | null; standardTerms: string[];
  limits: { average: number; min: number; max: number } | null;
  courses: StudyPlanCourse[];
  electiveGroups: { code: string; requiredCredits: number | null; courseCodes: string[]; planChoice?: StudyPlanChoice | null }[];
  offeringUntil: string | null;
  graduation: {
    standardName: string; groups: StudyPlanGraduationGroup[];
    credits: { completed: number | null; required: number; source: "printed" | "calculated" } | null;
  } | null;
  gpa: { actual: number | null; required: number | null; scale: 4 | 10 };
  unmatched: StudyPlanUnmatched[];
  /** The thesis group still open (null: none, or the thesis passed). */
  thesis?: StudyPlanThesis | null;
};
export type StudyPlanProjection = {
  standardName: string; now: TriState; withPlan: TriState; groupCount: number;
  openGroups: { label: string; kind: "mandatory" | "elective"; unit: "môn" | "TC"; required: number | null; now: number | null; withPlan: number | null; status: TriState }[];
};
export type Saved = { version: string; data: StudyPlanData; updatedAt: string };
/**
 * The courses of the newest AI roadmap not yet taken in: term is the one it prepares, each course has its own term. Only
 * courses still missing of the student's own program (study-plan/prefill.ts, user 2026-11-03).
 */
export type AiProposal = { roadmapId: string; completedAt: string; term: string; courses: { code: string; term: string }[] };
/** A passed course the newest AI roadmap advises to improve, with the term it would go to: suggested, never added. */
export type AiSuggestion = { code: string; term: string };
/**
 * suggested: where a student without a plan starts (the training plan's mandatory courses ahead); aiRoadmapId: the newest
 * completed AI roadmap the answer knows (the page reads the plan again when Lộ trình AI đề xuất shows a newer one).
 */
export type StudyPlanResponse = {
  context: StudyPlanContext; plan: Saved | null; suggested: StudyPlanData | null; aiProposal: AiProposal | null;
  aiSuggestions?: AiSuggestion[]; aiRoadmapId?: string | null; projection: StudyPlanProjection | null;
};
/**
 * Where the plan on screen came from during this visit: the training plan's prefill (not saved until the first edit), or
 * the AI roadmap's proposal the student applied now (added: courses added), which Theo dõi tiến độ mentions too.
 */
export type PlanOrigin = { kind: "prefill" } | { kind: "ai"; added: number } | null;

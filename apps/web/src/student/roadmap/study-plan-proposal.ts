// What the page proposes to change in Kế hoạch học kỳ: the AI roadmap's courses taken in, the clean-ups, and the proposal the student applies or declines.
import { formatVnDateTime } from "../../shared/display-format";
import { joinVi } from "../../shared/text";
import { MAX_TERMS, isDone, keptCodes, moveCourse, nextTerm, offering, ownRelations, plannedTerms, termIndex } from "./study-plan-courses";
import { cleanThesisWay } from "./study-plan-thesis";
import type { AiProposal, StudyPlanContext, StudyPlanData } from "./study-plan-types";

/**
 * The plan with the AI roadmap's proposal taken in: each proposed course not planned anywhere yet goes to its term (a
 * new term only while the plan has room); the plan remembers the roadmap so the same proposal is never added twice, and
 * what it added (aiAdded). Returns the plan and how many courses were added.
 */
export function applyProposal(plan: StudyPlanData, proposal: AiProposal, now = new Date()): { plan: StudyPlanData; added: number } {
  const placed = plannedTerms(plan);
  const terms = plan.terms.map((term) => ({ ...term, courses: [...term.courses] }));
  const codes: string[] = [];
  for (const item of proposal.courses) {
    const code = item.code.toUpperCase();
    if (placed.has(code)) continue;
    let term = terms.find((entry) => entry.code === item.term);
    if (!term && terms.length < MAX_TERMS) terms.push(term = { code: item.term, courses: [] });
    if (!term) continue;
    term.courses.push({ code });
    placed.set(code, item.term);
    codes.push(code);
  }
  return {
    added: codes.length,
    plan: {
      ...plan, roadmapId: proposal.roadmapId,
      aiAdded: { completedAt: proposal.completedAt, term: proposal.term, codes, addedAt: now.toISOString() },
      terms: terms.sort((a, b) => termIndex(a.code) - termIndex(b.code)),
    },
  };
}

/**
 * The plan without what an AI roadmap of before 2026-11-03 added and the plan must not hold (user 2026-11-03: improvements
 * only suggested, only missing courses, never another specialty's): an added course of another specialty, or one already
 * passed (an improvement). Only the courses the AI added (aiAdded) are looked at, never one the student kept; returns the
 * plan and the codes taken out.
 */
export function cleanAiAdded(context: Pick<StudyPlanContext, "courses">, plan: StudyPlanData): { plan: StudyPlanData; removed: string[] } {
  const codes = plan.aiAdded?.codes ?? [];
  const byCode = new Map(context.courses.map((course) => [course.code, course]));
  const placed = plannedTerms(plan);
  const kept = keptCodes(plan);
  const removed = codes.filter((code) => {
    const course = byCode.get(code.toUpperCase());
    return placed.has(code.toUpperCase()) && !kept.has(code.toUpperCase()) && course !== undefined && (!course.applicable || isDone(course.state));
  });
  if (!removed.length) return { plan, removed };
  const cleaned = removed.reduce((next, code) => moveCourse(next, code, null), plan);
  return { plan: { ...cleaned, aiAdded: { ...plan.aiAdded!, codes: codes.filter((code) => !removed.includes(code)) } }, removed };
}

/** An AI-added course moved after the courses it waits for (orderAiAdded). */
export type PlanMove = { code: string; from: string; to: string };

/**
 * The plan with each course the AI roadmap added moved after the courses it waits for (user 2026-11-08: "AI đang đề xuất
 * av 5,6,7 vào một kì như vậy là không được … chưa đạt môn tiên quyết sao mà đk được"): a tiên quyết not passed or a học
 * trước never taken (neither being studied) that the plan puts in the same term or later. The course goes to the first
 * term after it that a training plan opens it in (within three terms, else that first term), one after the other (Anh văn
 * 5, 6, 7). Only what the AI added and the student did not keep is moved; the student's own placements keep their
 * warnings (planIssues). Returns the plan and the moves.
 */
export function orderAiAdded(context: Pick<StudyPlanContext, "courses"> & Partial<Pick<StudyPlanContext, "offeringUntil">>, plan: StudyPlanData): { plan: StudyPlanData; moved: PlanMove[] } {
  const byCode = new Map(context.courses.map((course) => [course.code, course]));
  const kept = keptCodes(plan);
  const codes = (plan.aiAdded?.codes ?? []).map((code) => code.toUpperCase()).filter((code) => !kept.has(code) && byCode.has(code));
  const waiting = (code: string, kind: "prerequisite" | "prior") => {
    const other = byCode.get(code);
    if (!other || other.state === "in_progress") return false;
    return kind === "prerequisite" ? !isDone(other.state) : other.state === "not_taken" || other.state === "not_in_curriculum";
  };
  let next = plan;
  const moved = new Map<string, PlanMove>();
  // A chain moves one link per round (AV6 after AV5, then AV7 after AV6's new term); a loop stops at the round limit.
  for (let round = 0; round <= codes.length; round++) {
    const placed = plannedTerms(next);
    let changed = false;
    for (const code of codes) {
      const course = byCode.get(code)!;
      const at = placed.get(code);
      if (!at) continue;
      let from: string | null = null;
      for (const [kind, targets] of [["prerequisite", course.prerequisites ?? []], ["prior", course.prior ?? []]] as const) {
        for (const target of ownRelations(course, targets, byCode)) {
          const there = placed.get(target);
          if (!there || termIndex(there) < termIndex(at) || !waiting(target, kind)) continue;
          const after = nextTerm(there);
          if (!from || termIndex(after) > termIndex(from)) from = after;
        }
      }
      if (!from) continue;
      const candidates = [from, nextTerm(from), nextTerm(nextTerm(from))];
      const to = candidates.find((term) => offering(course, term, context.offeringUntil ?? null) === "ok") ?? from;
      if (!next.terms.some((term) => term.code === to) && next.terms.length >= MAX_TERMS) continue;
      next = moveCourse(next, code, to);
      placed.set(code, to);
      moved.set(code, { code, from: moved.get(code)?.from ?? at, to });
      changed = true;
    }
    if (!changed) break;
  }
  return { plan: next, moved: [...moved.values()] };
}

/**
 * What the page proposes to change in the plan; nothing changes and nothing is saved until the student presses Áp dụng
 * (user 2026-11-04: "Hỏi trước, bấm mới lưu"). plan: the plan once applied; roadmap and added: the newest AI roadmap's
 * courses to add, each with its term (roadmap null when it adds none); aiRemoved: what an older AI roadmap added and the
 * plan must not hold (cleanAiAdded); thesisRemoved: the thesis group's way the system does not advise (cleanThesisWay);
 * keepable: the courses whose removal stands without the AI's courses, which Bỏ qua keeps (declineProposal).
 */
export type PlanProposal = {
  plan: StudyPlanData;
  roadmap: { id: string; completedAt: string; term: string } | null;
  added: { code: string; term: string }[];
  aiRemoved: string[];
  thesisRemoved: string[];
  /** Courses an AI roadmap added before, moved after the courses they wait for (orderAiAdded, user 2026-11-08). */
  moved: PlanMove[];
  keepable: string[];
};

/**
 * The proposal for a plan (null when nothing would change): the clean-ups first (cleanAiAdded, then cleanThesisWay), then
 * the AI roadmap's proposal unless the plan has taken that roadmap in or the student declined it (roadmapId), and the
 * thesis group's other way again (the AI's courses can make the plan hold both ways).
 */
export function planProposal(context: Pick<StudyPlanContext, "courses" | "thesis"> & Partial<Pick<StudyPlanContext, "offeringUntil">>, plan: StudyPlanData,
  aiProposal: AiProposal | null, now = new Date()): PlanProposal | null {
  const ai = cleanAiAdded(context, plan);
  const before = cleanThesisWay(context, ai.plan);
  let next = before.plan;
  let roadmap: PlanProposal["roadmap"] = null;
  let addedCodes: string[] = [];
  if (aiProposal && aiProposal.roadmapId !== plan.roadmapId) {
    const applied = applyProposal(next, aiProposal, now);
    if (applied.added) {
      next = applied.plan;
      roadmap = { id: aiProposal.roadmapId, completedAt: aiProposal.completedAt, term: aiProposal.term };
      addedCodes = applied.plan.aiAdded?.codes ?? [];
    }
  }
  const after = cleanThesisWay(context, next);
  // The AI's courses after the courses they wait for, those just added as well as those added before (user 2026-11-08).
  const ordered = orderAiAdded(context, after.plan);
  const placed = plannedTerms(ordered.plan);
  const added = addedCodes.filter((code) => placed.has(code)).map((code) => ({ code, term: placed.get(code)! }));
  const moved = ordered.moved.filter((move) => !addedCodes.includes(move.code));
  const thesisRemoved = [...before.removed, ...after.removed.filter((code) => !addedCodes.includes(code))];
  if (!added.length && !ai.removed.length && !thesisRemoved.length && !moved.length) return null;
  return { plan: ordered.plan, roadmap: added.length ? roadmap : null, added, aiRemoved: ai.removed, thesisRemoved, moved,
    keepable: [...new Set([...ai.removed, ...before.removed, ...moved.map((move) => move.code)].map((code) => code.toUpperCase()))] };
}

/**
 * The plan as it is with the proposal declined (Bỏ qua): its AI roadmap is not proposed again (roadmapId), and the
 * courses it would have taken out on their own are kept, so the same proposal never comes back.
 */
export function declineProposal(plan: StudyPlanData, proposal: PlanProposal): StudyPlanData {
  const kept = [...new Set([...(plan.kept ?? []), ...proposal.keepable])];
  return { ...plan, roadmapId: proposal.roadmap?.id ?? plan.roadmapId ?? null, ...(kept.length ? { kept } : {}) };
}

/** "thêm 3 học phần do lộ trình AI đề xuất và bỏ 2 học phần": what a proposal does, for Theo dõi tiến độ. */
export function proposalSummaryText(proposal: Pick<PlanProposal, "added" | "aiRemoved" | "thesisRemoved"> & Partial<Pick<PlanProposal, "moved">>): string {
  const removed = proposal.aiRemoved.length + proposal.thesisRemoved.length;
  const moved = proposal.moved?.length ?? 0;
  return joinVi([proposal.added.length ? `thêm ${proposal.added.length} học phần do lộ trình AI đề xuất` : null,
    moved ? `chuyển ${moved} học phần ra sau môn tiên quyết` : null,
    removed ? `bỏ ${removed} học phần` : null].filter((part): part is string => Boolean(part)));
}

/** The heading of the courses a proposal adds: "Thêm 2 học phần do lộ trình AI đề xuất (lộ trình soạn lúc 17:00 24/10/2026), …". */
export function proposalAddedText(proposal: Pick<PlanProposal, "added" | "roadmap">): string {
  const when = proposal.roadmap ? ` (lộ trình soạn lúc ${formatVnDateTime(proposal.roadmap.completedAt)})` : "";
  return `Thêm ${proposal.added.length} học phần do lộ trình AI đề xuất${when}, vào học kỳ mà kế hoạch đào tạo mở môn đó:`;
}

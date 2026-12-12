import { describe, expect, it, vi } from "vitest";
import { percentsWithKept } from "./ai/validate.js";
import { careerSkillsLosingLastCourse, careerSkillsOnlyIn, lastCourseLine, untaughtSkills } from "./career-coverage.js";

const course = "10000000-0000-4000-8000-000000000001";
const config = "20000000-0000-4000-8000-000000000002";
const access = "30000000-0000-4000-8000-000000000003";
const figma = "40000000-0000-4000-8000-000000000004";
const teamwork = "50000000-0000-4000-8000-000000000005";

/** A database answering the last-course queries: the course's applied links, the career skills, the orphans. */
function fakeDb(state: { status: "active" | "draft"; links: { skillId: string; weight: number }[]; careers: Record<string, string[]>; elsewhere: string[] }) {
  const names: Record<string, string> = { [access]: "Thiết kế giao diện dễ tiếp cận", [figma]: "Figma", [teamwork]: "Làm việc nhóm" };
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes("FROM ad_comp_course_links l JOIN ad_comp_course_configs c")) {
      return { rows: state.status === "active" ? state.links.filter((link) => link.weight > 0) : [] };
    }
    if (sql.includes("FROM career_requirements r JOIN career_positions p")) {
      const ids = params[0] as string[];
      return { rows: ids.filter((id) => state.careers[id]).map((id) => ({ skillId: id, name: names[id], careers: state.careers[id] })) };
    }
    if (sql.includes("FROM unnest($1::uuid[]) AS x(id)")) {
      expect(params[1]).toBe(course);
      return { rows: (params[0] as string[]).filter((id) => !state.elsewhere.includes(id)).map((id) => ({ id })) };
    }
    return { rows: [] };
  });
  return { query };
}

describe("careerSkillsLosingLastCourse", () => {
  const before = [{ skillId: access, weight: 0.1 }, { skillId: figma, weight: 0.5 }, { skillId: teamwork, weight: 0.4 }];
  const careers = { [access]: ["NN013 Lập trình viên giao diện web", "NN019 Nhà thiết kế trải nghiệm và giao diện"], [teamwork]: ["NN001 Kiểm thử xâm nhập"] };

  it("names a career skill the write drops when no other course teaches it, with its old weight", async () => {
    const db = fakeDb({ status: "active", links: before, careers, elsewhere: [teamwork] });
    const lost = await careerSkillsLosingLastCourse(db, course, config, { status: "active", links: [{ skillId: figma, weight: 1 }] });
    expect(lost).toEqual([{ skillId: access, name: "Thiết kế giao diện dễ tiếp cận", weight: 0.1, careers: careers[access] }]);
    expect(lastCourseLine(lost[0]!)).toBe("Thiết kế giao diện dễ tiếp cận (NN013 Lập trình viên giao diện web, NN019 Nhà thiết kế trải nghiệm và giao diện)");
  });

  it("treats a draft, or a weight of 0, as dropping the link", async () => {
    const db = fakeDb({ status: "active", links: before, careers, elsewhere: [] });
    const draft = await careerSkillsLosingLastCourse(db, course, config, { status: "draft", links: before });
    expect(draft.map((skill) => skill.skillId)).toEqual([access, teamwork]);
    const zero = await careerSkillsLosingLastCourse(db, course, config,
      { status: "active", links: [{ skillId: access, weight: 0 }, { skillId: figma, weight: 0.6 }, { skillId: teamwork, weight: 0.4 }] });
    expect(zero.map((skill) => skill.skillId)).toEqual([access]);
  });

  it("lets the write through when the skills stay, are taught elsewhere, are no career's, or the course had no applied links", async () => {
    const kept = fakeDb({ status: "active", links: before, careers, elsewhere: [] });
    expect(await careerSkillsLosingLastCourse(kept, course, config, { status: "active", links: before })).toEqual([]);
    expect(kept.query).toHaveBeenCalledTimes(1);
    const elsewhere = fakeDb({ status: "active", links: before, careers, elsewhere: [access, teamwork] });
    expect(await careerSkillsLosingLastCourse(elsewhere, course, config, { status: "active", links: [{ skillId: figma, weight: 1 }] })).toEqual([]);
    const noCareer = fakeDb({ status: "active", links: before, careers: {}, elsewhere: [] });
    expect(await careerSkillsLosingLastCourse(noCareer, course, config, { status: "draft", links: [] })).toEqual([]);
    expect(noCareer.query).toHaveBeenCalledTimes(2);
    const draft = fakeDb({ status: "draft", links: before, careers, elsewhere: [] });
    expect(await careerSkillsLosingLastCourse(draft, course, config, { status: "active", links: [{ skillId: figma, weight: 1 }] })).toEqual([]);
    const fresh = fakeDb({ status: "active", links: before, careers, elsewhere: [] });
    expect(await careerSkillsLosingLastCourse(fresh, course, null, { status: "draft", links: [] })).toEqual([]);
    expect(fresh.query).not.toHaveBeenCalled();
  });
});

describe("untaughtSkills", () => {
  it("asks nothing for an empty list and returns the skills the database finds untaught", async () => {
    const empty = { query: vi.fn() };
    expect(await untaughtSkills(empty, [])).toEqual([]);
    expect(empty.query).not.toHaveBeenCalled();
    const query = vi.fn(async (sql: string, params: unknown[] = []) => sql.includes("FROM career_skills s WHERE s.id=ANY")
      ? { rows: (params[0] as string[]).filter((id) => id === access).map((id) => ({ id, name: "Thiết kế giao diện dễ tiếp cận" })) }
      : { rows: [] });
    expect(await untaughtSkills({ query }, [figma, access, access])).toEqual([{ id: access, name: "Thiết kế giao diện dễ tiếp cận" }]);
  });
});

describe("careerSkillsOnlyIn", () => {
  it("asks nothing for no course and returns every career skill only the courses teach", async () => {
    const query = vi.fn(async (sql: string, params: unknown[] = []) => sql.includes("<>ALL($1::uuid[])")
      ? { rows: [{ skillId: access, name: "Thiết kế giao diện dễ tiếp cận", careers: ["NN013 Lập trình viên giao diện web"] }], params } : { rows: [] });
    expect(await careerSkillsOnlyIn({ query } as never, [])).toEqual([]);
    expect(query).not.toHaveBeenCalled();
    const found = await careerSkillsOnlyIn({ query } as never, [course, config, course]);
    expect(found.map(lastCourseLine)).toEqual(["Thiết kế giao diện dễ tiếp cận (NN013 Lập trình viên giao diện web)"]);
    const asked = query.mock.calls.find(([sql]) => sql.includes("<>ALL($1::uuid[])"))!;
    expect(asked[0]).toContain("cfg.course_id=ANY($1::uuid[])");
    expect(asked[1]![0]).toEqual([course, config].sort());
  });
});

describe("percentsWithKept", () => {
  it("keeps the old percent and re-scales the proposal to the rest", () => {
    expect(percentsWithKept([25, 25, 20, 15, 15], [10])).toEqual([23, 23, 18, 13, 13, 10]);
    expect(percentsWithKept([60, 40], [12.5, 0.3])).toEqual([52, 34, 13, 1]);
  });

  it("re-scales everything together when the kept percents leave no room, each kept skill at least 1", () => {
    expect(percentsWithKept([100], [100])).toEqual([50, 50]);
    expect(percentsWithKept([50, 50], [99])).toEqual([25, 25, 50]);
    for (const result of [percentsWithKept([70, 30], [5, 5]), percentsWithKept([100], [100]), percentsWithKept([34, 33, 33], [98, 1])]) {
      expect(result.reduce((sum, value) => sum + value, 0)).toBe(100);
      expect(result.every((value) => value >= 1)).toBe(true);
    }
  });
});

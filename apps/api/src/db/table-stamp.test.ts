import { describe, expect, it, vi } from "vitest";
import { REFERENCE_TABLES } from "./reference-cache.js";
import { readReferenceStamp, readTableStamp } from "./table-stamp.js";

describe("readTableStamp", () => {
  it("asks the statistics of the named tables in one statement and reads no table", async () => {
    const query = vi.fn(async (_text: string, _values?: unknown[]) => ({ rows: [{ stamp: "b30fbb6712ccd14f31676ff2d2b2b61d" }] }));
    expect(await readTableStamp({ query } as never, ["curricula", "career_skills"])).toBe("b30fbb6712ccd14f31676ff2d2b2b61d");
    expect(query).toHaveBeenCalledOnce();
    const [text, values] = query.mock.calls[0]!;
    expect(text).toContain("pg_stat_user_tables");
    expect(text).toMatch(/n_tup_ins.*n_tup_upd.*n_tup_del/s);
    expect(text).not.toMatch(/\b(?:FROM|JOIN)\s+(?:curricula|career_skills)\b/i);
    expect(values).toEqual([["curricula", "career_skills"]]);
  });

  it("covers every reference table for the cache and the knowledge index", async () => {
    const query = vi.fn(async (_text: string, _values?: unknown[]) => ({ rows: [{ stamp: "s" }] }));
    await readReferenceStamp({ query } as never);
    expect(new Set(query.mock.calls[0]![1]![0] as string[])).toEqual(new Set(REFERENCE_TABLES));
  });

  it("throws when the statistics name none of the tables (another schema, no row): the caller then goes by the clock", async () => {
    await expect(readTableStamp({ query: async () => ({ rows: [{ stamp: "" }] }) } as never, ["curricula"])).rejects.toThrow("table_stamp_unavailable");
    await expect(readTableStamp({ query: async () => ({ rows: [] }) } as never, ["curricula"])).rejects.toThrow("table_stamp_unavailable");
  });
});

// Helpers of the admin specs about people (AD-AUTH, AD-ADV, AD-AST): the import workbooks built from the admin's own
// sample file (Tải file mẫu) with synthetic rows only, and login history written straight into the test schema, since the
// end-to-end run has no Microsoft sign-in that would record it.
import type { APIRequestContext, Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { withTestDatabase } from "./database.js";
import { account, expect, fixtureFile, type AccountKey } from "./fixtures.js";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx") as typeof import("xlsx");

/** The name the admin pages show: run.json keeps a student's account name as "MSSV - Họ tên - Lớp". */
export function personName(key: AccountKey) {
  const name = account(key).name;
  const parts = name.split(" - ");
  return parts.length === 3 ? parts[1]! : name;
}

/** Rows of a table body (the header row has column headers, not cells). */
export const bodyRows = (table: Locator) => table.getByRole("row").filter({ has: table.page().getByRole("cell") });

/**
 * Downloads a sample workbook through the admin API, keeps its title rows and the header row (the row starting with
 * STT), drops the example row under it, writes `rows` there and saves the result as fixtures/<name>. Returns its path.
 */
export async function workbookFromTemplate(request: APIRequestContext, templatePath: string, name: string, rows: (string | number)[][]) {
  const response = await request.get(templatePath);
  expect(response.status()).toBe(200);
  const workbook = XLSX.read(await response.body(), { type: "buffer" });
  const sheetName = workbook.SheetNames[0]!;
  const sheet = workbook.Sheets[sheetName]!;
  const all = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, defval: "" });
  const header = all.findIndex((row) => String(row[0]).trim().toUpperCase() === "STT");
  expect(header, "Tệp mẫu phải có dòng tiêu đề bắt đầu bằng STT").toBeGreaterThanOrEqual(0);
  const filled = XLSX.utils.aoa_to_sheet([...all.slice(0, header + 1), ...rows]);
  if (sheet["!merges"]) filled["!merges"] = sheet["!merges"];
  if (sheet["!cols"]) filled["!cols"] = sheet["!cols"];
  workbook.Sheets[sheetName] = filled;
  const path = fixtureFile(name);
  writeFileSync(path, XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer);
  return path;
}

export type LoginEventSeed = { email: string; outcome: "success" | "denied"; reason: string; portal: "admin" | "student"; minutesAgo: number };

/**
 * Writes login events of synthetic accounts into the test schema, as auth/activity.ts records a sign-in (the account's
 * tenant, outcome, reason code and portal). Returns how many rows were written.
 */
export async function seedLoginEvents(events: LoginEventSeed[]) {
  return withTestDatabase(async (client) => {
    let written = 0;
    for (const event of events) {
      const result = await client.query(`INSERT INTO login_events (id, user_id, tenant_id, outcome, reason, portal, occurred_at)
        SELECT $1, id, entra_tenant_id, $3, $4, $5, CURRENT_TIMESTAMP - make_interval(mins => $6::int)
        FROM users WHERE lower(email) = lower($2)`,
      [randomUUID(), event.email, event.outcome, event.reason, event.portal, event.minutesAgo]);
      written += result.rowCount ?? 0;
    }
    return written;
  });
}

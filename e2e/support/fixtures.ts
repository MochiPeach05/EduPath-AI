// Shared test helpers: who is signed in (the storage state of a synthetic account), API calls with that account's
// session, report screenshots, and the function codes a test covers (written in its title: "STU-PROF-01 · …").
import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";
import { join } from "node:path";
import { BASE_URL, CLIENT_ID, FIXTURES_DIR, SHOTS_DIR, STATE_DIR, readRunState, type AccountState } from "./environment.js";

export { expect };
export const test = base;
export const CLIENT_ID_FOR_TESTS = CLIENT_ID;
/** Files the setup wrote: bang-diem-<account>.pdf (synthetic transcripts) and the import workbooks made by the specs. */
export const fixtureFile = (name: string) => join(FIXTURES_DIR, name);

export type AccountKey = "admin" | "bcnk" | "truongbm" | "giangvien" | "cvht" | "sv_moi" | "sv_k29" | "sv_k30" | "sv_k31" | "sv_khoa";

/** Sign the tests of a describe block in as one account. */
export const signedInAs = (key: AccountKey) => ({ storageState: join(STATE_DIR, `${key}.json`) });
export const account = (key: AccountKey): AccountState => readRunState().accounts[key]!;
export const POLICY_VERSION = "2026-11-29";

/** A request context with the account's session (Origin set, as the browser sends it on writes). */
export async function apiAs(playwright: { request: { newContext: (options: object) => Promise<APIRequestContext> } }, key: AccountKey | null) {
  return playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { origin: BASE_URL, ...(key ? { cookie: account(key).cookie } : {}) },
  });
}

/** A screenshot for the report (fake data only), named after the function code. */
export async function shot(page: Page, name: string, options: { fullPage?: boolean } = {}) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`), fullPage: options.fullPage ?? false, animations: "disabled" });
}

/** Opens a student page (#hash route) and waits for the app to settle. */
export async function openStudent(page: Page, hash: string) {
  await page.goto(`/dashboard${hash ? `#${hash}` : ""}`);
  await page.waitForLoadState("networkidle").catch(() => {});
}

/** Opens an admin page (/quantri/...) and waits for the app to settle. */
export async function openAdmin(page: Page, path: string) {
  await page.goto(`/quantri${path ? `/${path}` : ""}`);
  await page.waitForLoadState("networkidle").catch(() => {});
}

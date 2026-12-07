import { jsonWrite } from "../../shared/json-request";

/** A row an admin form edits: its version goes back in x-version, so a form opened earlier cannot overwrite a newer save. */
type Versioned = { version: string };

/** The write of an admin form: PATCH with the row's version when it edits `current`, POST when it creates. */
export const saveRequest = (current: Versioned | null | undefined, body: unknown): RequestInit =>
  jsonWrite(current ? "PATCH" : "POST", body, current ? { "x-version": current.version } : {});

/** The DELETE of a row the admin has confirmed, guarded by the row's version. */
export const confirmedDelete = (version: string): RequestInit => jsonWrite("DELETE", { confirmed: true }, { "x-version": version });

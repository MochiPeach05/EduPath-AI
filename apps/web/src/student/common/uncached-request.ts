// Requests of the pages that follow an AI job (Xét tốt nghiệp, Lộ trình AI): always with the session cookie and never
// answered from the HTTP cache, so that a poll sees the newest state.
import { jsonPost } from "../../shared/json-request";

/** GET; `signal` ends the request when the page stops waiting for it. */
export const getUncached = (url: string, signal: AbortSignal) => fetch(url, { credentials: "include", cache: "no-store", signal });

/** POST of an empty JSON object. */
export const postUncached = (url: string) => fetch(url, { credentials: "include", cache: "no-store", ...jsonPost() });

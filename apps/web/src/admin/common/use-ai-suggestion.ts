import { useEffect, useState } from "react";
import { jsonPost } from "../../shared/json-request";
import { POLL_STATUS_MS, POLL_SUGGESTION_MS, isPending, workerLine, type AiJobStatus, type AiWorkerStatus } from "./ai-jobs";

export type SuggestionBusy = "create" | "cancel" | "apply" | null;
type SuggestionView = "loading" | "intro" | "waiting" | "failed" | "completed";
/** What a page's data hook (useData, useCompetencyData) holds for one URL. */
type Loaded<T> = { data: T | null; error: string | null; loading: boolean };

/**
 * One AI proposal shown in a dialog: the latest one, read again while it is queued or being processed, the state of the
 * AI worker (read again until there is a result), and creating or cancelling a proposal.
 *
 * The dialog reads `liveStatus` (GET `${api}/status`) and `latest` (GET `${api}/latest?…`) with its own data hook.
 * `api` is the base URL of the proposals (POST creates one from createBody; `/:id` reads one, `/:id/cancel` cancels it),
 * `request` the page's fetch and `codeOf` the API code of what it throws. Pass `request` and `codeOf` declared outside
 * the component, so every render hands over the same ones.
 */
export function useAiSuggestion<S extends { id: string; status: AiJobStatus }>({ api, liveStatus, latest, createBody, request, codeOf }: {
  api: string;
  liveStatus: Loaded<AiWorkerStatus>;
  latest: Loaded<{ suggestion: S | null }>;
  createBody: unknown;
  request: <T>(url: string, init?: RequestInit) => Promise<T>;
  codeOf: (failure: unknown) => string | null;
}) {
  // Values polled or returned by a write replace the first loads.
  const [polledStatus, setPolledStatus] = useState<AiWorkerStatus | null>(null);
  const [current, setCurrent] = useState<S | null | undefined>(undefined);
  const [busy, setBusy] = useState<SuggestionBusy>(null);
  const [error, setError] = useState("");
  const status = polledStatus ?? liveStatus.data;
  const suggestion = current !== undefined ? current : latest.data?.suggestion ?? null;
  const pending = isPending(suggestion?.status);
  const suggestionId = suggestion?.id ?? null;
  const suggestionStatus = suggestion?.status ?? null;
  const view: SuggestionView = latest.loading && current === undefined ? "loading"
    : !suggestion || suggestion.status === "cancelled" ? "intro"
      : pending ? "waiting" : suggestion.status === "failed" ? "failed" : "completed";

  useEffect(() => {
    if (!suggestionId || !isPending(suggestionStatus)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await request<{ suggestion: S }>(`${api}/${encodeURIComponent(suggestionId)}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (next.suggestion.status !== suggestionStatus) { setCurrent(next.suggestion); return; }
      } catch (failure) {
        // A suggestion that no longer exists is never polled again; any other failure keeps the last state.
        if (!controller.signal.aborted && codeOf(failure) === "suggestion_not_found") { setCurrent(null); return; }
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), POLL_SUGGESTION_MS);
    };
    timer = setTimeout(() => void poll(), POLL_SUGGESTION_MS);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [api, request, codeOf, suggestionId, suggestionStatus]);

  useEffect(() => {
    if (view === "completed") return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      request<AiWorkerStatus>(`${api}/status`, { signal: controller.signal })
        .then((next) => { if (!controller.signal.aborted) setPolledStatus(next); })
        .catch(() => { /* keep the last known worker state */ });
    }, POLL_STATUS_MS);
    return () => { controller.abort(); clearInterval(timer); };
  }, [api, request, view]);

  const create = async () => {
    setBusy("create"); setError("");
    try {
      const response = await request<{ suggestion: S }>(api, jsonPost(createBody));
      setCurrent(response.suggestion);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(null); }
  };
  const cancel = async () => {
    if (!suggestion) return;
    setBusy("cancel"); setError("");
    try {
      const response = await request<{ suggestion: S }>(`${api}/${encodeURIComponent(suggestion.id)}/cancel`, jsonPost({}));
      setCurrent(response.suggestion);
    } catch (failure) {
      setError((failure as Error).message);
      // Finished meanwhile: show what the job ended with.
      if (codeOf(failure) === "suggestion_not_active") {
        request<{ suggestion: S }>(`${api}/${encodeURIComponent(suggestion.id)}`).then((next) => setCurrent(next.suggestion)).catch(() => {});
      }
    } finally { setBusy(null); }
  };

  return {
    /** The first load of the latest proposal failed and nothing was created since. */
    latestFailed: Boolean(latest.error) && current === undefined,
    statusLoading: liveStatus.loading && !status,
    worker: workerLine(status),
    suggestion, view, busy, setBusy, error, create, cancel,
  };
}

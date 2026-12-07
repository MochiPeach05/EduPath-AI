import { useElapsed } from "../../shared/use-elapsed";
import type { workerLine } from "./ai-jobs";

// Small pieces of the admin's AI dialogs (their styles are the cai- rules of careers/careers.css).

/** The state of the AI worker, under the intro and while a proposal waits. */
export function WorkerLine({ line, loading }: { line: ReturnType<typeof workerLine>; loading: boolean }) {
  return <p className={`cai-worker cai-worker-${line.tone}`}><span aria-hidden="true" />{loading ? "Đang kiểm tra máy AI…" : line.text}</p>;
}

/** How long the AI has been working on a proposal, counted on screen. */
export function Elapsed({ since }: { since: string }) {
  const elapsed = useElapsed(since);
  return <span className="cai-elapsed" aria-label={`Đã chạy ${elapsed}`}>{elapsed}</span>;
}

import { useEffect, useState } from "react";
import { formatElapsed } from "./display-format";

/** mm:ss since `since`, counted on screen every second (a job the AI is working on). */
export function useElapsed(since: string | null | undefined): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return formatElapsed(since, now);
}

import { useEffect, useState } from "react";

/**
 * The width a chart frame has on screen in CSS px (ResizeObserver), so the SVG is drawn at that width and its text keeps
 * the page's sizes at every card width: scaled from a fixed 560-wide drawing, the axis read about 7 px in a narrow column
 * (user 2026-10-30: "chú thích tối thiểu 12px"). The first value is the frame's ref; the width is null before the first
 * measure and where nothing can measure (server rendering, tests).
 */
export function useFrameWidth(): [(element: HTMLElement | null) => void, number | null] {
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!frame || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [frame]);
  return [setFrame, width];
}

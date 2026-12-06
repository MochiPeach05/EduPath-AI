// Trợ lý AI in the corner (2026-11-30, user: "Tôi muốn dùng model này để tạo 1 nhân vật bên góc bên phải với tác dụng là
// chatbot khi người dùng ấn vào thì một cửa sổ nhỏ hiện ra nó giống với trợ lý AI á chỉ có ở trang sinh viên thôi"): the
// team's 3D robot (assistant-robot-scene.ts) stands in the bottom-right corner of the student pages, except Trợ lý AI itself
// and a staff member's view of a student (StudentWorkspace.tsx). A click opens a small chat beside it that is the same Trợ
// lý AI (StudentAssistantMini.tsx). The robot greets once a session, waves when pointed at, thinks while an answer is
// written and cheers when it is done. three.js and the model load only once the page is idle; until then, without WebGL,
// or when the model cannot load, a round red button does the same.
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { RobotMood, RobotScene } from "./assistant-robot-scene";
import { PageErrorBoundary, lazyPage } from "../../core/page-errors";
import { Icon } from "../common/student-icons";
import "./assistant-robot.css";

const MiniChat = lazyPage(() => import("./StudentAssistantMini"));

/** The robot's model, a copy of the team's robot_tot_nghiep.glb (public/ASSETS.md). */
export const ROBOT_MODEL = "/assistant-robot.glb";
const GREETED_KEY = "edupath.robot.greeted";
/** A wave at most this often, however the pointer moves over the robot. */
export const WAVE_GAP_MS = 4000;
/** How long the greeting bubble stays. */
const GREETING_MS = 6000;

/** The mood the robot keeps: thinking while an answer is written, else waiting. */
export const lastingMood = (pending: boolean): RobotMood => (pending ? "thinking" : "idle");

/** True the first time in this tab's session (the robot then greets); sessionStorage only. */
export function firstVisit(storage: Pick<Storage, "getItem" | "setItem"> | null = typeof window === "undefined" ? null : window.sessionStorage): boolean {
  try {
    if (!storage || storage.getItem(GREETED_KEY)) return false;
    storage.setItem(GREETED_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export default function AssistantRobot({ onOpenPage }: { onOpenPage: () => void }) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [pending, setPending] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const scene = useRef<RobotScene | null>(null);
  const lastWave = useRef(0);

  // three.js and the model come once the page is idle; the canvas follows its size on screen.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let live = true;
    let built: RobotScene | null = null;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const start = () => {
      import("./assistant-robot-scene")
        .then(({ createRobotScene }) => createRobotScene(element, { url: ROBOT_MODEL, reducedMotion }))
        .then((made) => {
          if (!live) { made.dispose(); return; }
          built = made;
          scene.current = made;
          setReady(true);
          if (firstVisit()) { lastWave.current = Date.now(); made.play("wave"); setGreeting(true); }
        })
        // No WebGL, or the model did not load: the round button stays.
        .catch((error: unknown) => { console.warn("[EduPath] the corner robot of Trợ lý AI did not load", error); });
    };
    // Not every browser has requestIdleCallback (Safari): a short timer there.
    const canIdle = typeof window.requestIdleCallback === "function";
    const handle = canIdle ? window.requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 1200);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) scene.current?.resize(box.width, box.height);
    }) : null;
    observer?.observe(element);
    return () => {
      live = false;
      if (canIdle) window.cancelIdleCallback(handle); else window.clearTimeout(handle);
      observer?.disconnect();
      built?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    if (!greeting) return;
    const timer = window.setTimeout(() => setGreeting(false), GREETING_MS);
    return () => window.clearTimeout(timer);
  }, [greeting]);
  useEffect(() => { scene.current?.play(lastingMood(pending)); }, [pending, ready]);

  const wave = () => {
    if (!scene.current || Date.now() - lastWave.current < WAVE_GAP_MS) return;
    lastWave.current = Date.now();
    scene.current.play("wave");
  };
  const close = useCallback(() => { setOpen(false); launcher.current?.focus(); }, []);
  const toggle = () => {
    if (open) { close(); return; }
    setOpen(true);
    setGreeting(false);
    wave();
  };
  const answered = useCallback(() => { scene.current?.play("celebrate"); }, []);

  return <div className={`ar-root${open ? " is-open" : ""}${ready ? " is-ready" : ""}${greeting ? " is-greeting" : ""}`}
    onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); close(); } }}>
    {open && <section id="ar-panel" className="ar-panel" role="dialog" aria-labelledby="ar-title">
      <PageErrorBoundary resetKey="assistant-robot">
        <Suspense fallback={<p className="ar-loading" role="status">Đang mở Trợ lý AI…</p>}>
          <MiniChat onClose={close} onOpenPage={onOpenPage} onPendingChange={setPending} onAnswered={answered} />
        </Suspense>
      </PageErrorBoundary>
    </section>}
    <button ref={launcher} type="button" className="ar-launcher" aria-label={open ? "Đóng Trợ lý AI" : "Mở Trợ lý AI"} aria-expanded={open}
      aria-controls={open ? "ar-panel" : undefined} onClick={toggle} onPointerEnter={wave} onFocus={wave}>
      <span className="ar-bubble" aria-hidden="true">{greeting ? "Chào bạn! Cần hỏi gì cứ bấm vào mình nhé." : "Hỏi Trợ lý AI"}</span>
      <canvas ref={canvas} className="ar-canvas" aria-hidden="true" />
      <span className="ar-fallback" aria-hidden="true"><Icon name="spark" /></span>
    </button>
  </div>;
}

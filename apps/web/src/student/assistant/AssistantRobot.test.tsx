import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AssistantRobot, { ROBOT_MODEL, firstVisit, lastingMood } from "./AssistantRobot";
import { ROBOT_CLIPS, isOneShot } from "./assistant-robot-scene";
import StudentAssistantMini from "./StudentAssistantMini";

// The corner robot of Trợ lý AI (2026-11-30). Nothing reaches WebGL or the server here.

/** The bytes of the model the site serves (vitest runs in Node; the web app's types leave Node's out). */
async function modelBytes(): Promise<Uint8Array> {
  const fs = await import(/* @vite-ignore */ "node:fs" as string) as { readFileSync(path: URL): Uint8Array };
  return fs.readFileSync(new URL(`../../../public${ROBOT_MODEL}`, import.meta.url));
}

describe("the corner robot of Trợ lý AI (2026-11-30)", () => {
  it("is a button to open the chat, the robot drawn behind it and a round button until it loads", () => {
    const html = renderToStaticMarkup(<AssistantRobot onOpenPage={() => undefined} />);
    expect(html).toContain('<button type="button" class="ar-launcher" aria-label="Mở Trợ lý AI" aria-expanded="false">');
    expect(html).toContain('<span class="ar-bubble" aria-hidden="true">Hỏi Trợ lý AI</span>');
    expect(html).toContain('<canvas class="ar-canvas" aria-hidden="true"></canvas>');
    expect(html).toContain('<span class="ar-fallback" aria-hidden="true">');
    // The chat comes only when asked for.
    expect(html).not.toContain("ar-panel");
    expect(html).toMatch(/^<div class="ar-root">/);
  });

  it("thinks while an answer is written, waits otherwise, and greets once a session", () => {
    expect(lastingMood(true)).toBe("thinking");
    expect(lastingMood(false)).toBe("idle");
    const kept = new Map<string, string>();
    const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
    expect(firstVisit(storage)).toBe(true);
    expect(firstVisit(storage)).toBe(false);
    expect(firstVisit(null)).toBe(false);
    expect(firstVisit({ getItem: () => { throw new Error("blocked"); }, setItem: () => undefined })).toBe(false);
  });

  it("plays the model's own clips, a greeting and a cheer once", async () => {
    expect(isOneShot("wave")).toBe(true);
    expect(isOneShot("celebrate")).toBe(true);
    expect(isOneShot("thinking")).toBe(false);
    // Every clip the robot uses is in the model the site serves.
    const glb = await modelBytes();
    const text = new TextDecoder();
    expect(text.decode(glb.subarray(0, 4))).toBe("glTF");
    const length = new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(12, true);
    const json = JSON.parse(text.decode(glb.subarray(20, 20 + length))) as { animations?: { name: string }[] };
    const clips = new Set((json.animations ?? []).map((clip) => clip.name));
    for (const clip of Object.values(ROBOT_CLIPS)) expect(clips.has(clip), clip).toBe(true);
  });
});

describe("the small chat of the robot: the same Trợ lý AI, drawn narrow", () => {
  const html = renderToStaticMarkup(<StudentAssistantMini onClose={() => undefined} onOpenPage={() => undefined} onPendingChange={() => undefined} onAnswered={() => undefined} />);

  it("names itself, starts a new conversation, opens the page or closes", () => {
    expect(html).toContain('<h2 id="ar-title">Trợ lý AI</h2>');
    expect(html).toContain('aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới" disabled=""');
    expect(html).toContain('aria-label="Mở trang Trợ lý AI"');
    expect(html).toContain('aria-label="Đóng Trợ lý AI"');
  });

  it("greets a new conversation with four of the page's starter questions", () => {
    expect(html).toContain("<strong>Chào bạn!</strong> Mình là Trợ lý AI của EduPath AI");
    expect(html.match(/class="ar-starter"/g)).toHaveLength(4);
    expect(html).toContain("Học kỳ tới mình nên học những môn nào?");
  });

  it("keeps its own question box ids and one note under it", () => {
    expect(html).toContain('<textarea id="ar-question"');
    expect(html).toContain('id="ar-composer-notes"');
    expect(html).not.toContain('id="as-question"');
    expect(html).toContain("Trợ lý AI có thể nhầm.");
    expect(html).not.toContain("Câu hỏi và câu trả lời được lưu trong tài khoản của bạn");
  });
});

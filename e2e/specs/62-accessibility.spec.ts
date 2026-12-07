// Kiểm thử khả năng truy cập (phi chức năng) theo các tiêu chí WCAG 2.1 kiểm được tự động, trên mọi trang công khai, sinh
// viên và quản trị: ngôn ngữ trang, tiêu đề, một tiêu đề cấp 1, vùng nội dung chính (landmark), tên của mọi nút, liên kết,
// ô nhập và hình (theo cây trợ năng của trình duyệt), viền focus khi dùng bàn phím (Tab), và độ tương phản chữ/nền (tối
// thiểu 4,5:1, chữ lớn 3:1). Độ tương phản là ước lượng: không tính độ mờ (opacity) của khối cha và bỏ qua chữ nằm trên ảnh,
// video, canvas hay ảnh nền.
import { expect, signedInAs, test } from "../support/fixtures.js";
import { ALL_PAGES } from "../support/pages.js";

/** Controls and images with no accessible name in the page's ARIA snapshot (Playwright's own accessible-name computation). */
const UNNAMED = /^\s*- (button|link|textbox|searchbox|combobox|checkbox|radio|switch|slider|spinbutton|tab|menuitem|img)(?=\s*(\[[^\]]*\]\s*)*:?\s*$)/;

for (const site of ALL_PAGES) {
  test.describe(() => {
    if (site.account) test.use(signedInAs(site.account));
    test(`Truy cập · ${site.area} · ${site.name}`, async ({ page }) => {
      await page.goto(site.url);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
      await page.waitForLoadState("networkidle").catch(() => {});

      const lang = await page.evaluate(() => document.documentElement.lang);
      const title = await page.title();
      const headings = await page.getByRole("heading", { level: 1 }).count();
      const mains = await page.getByRole("main").count();
      const snapshot = await page.locator("body").ariaSnapshot();
      const unnamed = snapshot.split("\n").filter((line) => UNNAMED.test(line)).map((line) => line.trim());
      const unnamedImages = unnamed.filter((line) => line.startsWith("- img"));
      const unnamedControls = unnamed.filter((line) => !line.startsWith("- img"));

      // Keyboard: the first three Tab stops, each with a visible focus mark (outline or ring).
      const focus: { element: string; visible: boolean }[] = [];
      for (let step = 0; step < 3; step += 1) {
        await page.keyboard.press("Tab");
        focus.push(await page.evaluate(() => {
          const element = document.activeElement as HTMLElement | null;
          if (!element || element === document.body) return { element: "body", visible: false };
          const style = getComputedStyle(element);
          const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
          const ring = style.boxShadow !== "none";
          const label = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
          return { element: `${element.tagName.toLowerCase()} "${label}"`, visible: outline || ring };
        }));
      }

      const contrast = await page.evaluate(() => {
        type Rgba = { r: number; g: number; b: number; a: number };
        const parse = (value: string): Rgba | null => {
          const match = value.match(/^rgba?\(([^)]+)\)$/);
          if (!match) return null;
          const parts = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
          return { r: parts[0]!, g: parts[1]!, b: parts[2]!, a: parts[3] ?? 1 };
        };
        const over = (top: Rgba, bottom: Rgba): Rgba => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
        const luminance = ({ r, g, b }: Rgba) => {
          const channel = (value: number) => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
          return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
        };
        /** The colour behind an element: its own and its ancestors' backgrounds over white; null over an image or gradient. */
        const backdrop = (element: Element): Rgba | null => {
          const layers: Rgba[] = [];
          for (let node: Element | null = element; node; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (style.backgroundImage !== "none") return null;
            const color = parse(style.backgroundColor);
            if (color && color.a > 0) { layers.push(color); if (color.a >= 1) break; }
          }
          return layers.reverse().reduce((below, layer) => over(layer, below), { r: 255, g: 255, b: 255, a: 1 } as Rgba);
        };
        let checked = 0;
        const failures: { text: string; ratio: number; color: string; size: number }[] = [];
        for (const element of Array.from(document.body.querySelectorAll("*"))) {
          const text = Array.from(element.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent ?? "").join(" ").trim();
          if (!text || element.closest("[aria-hidden='true'],[disabled],[aria-disabled='true'],script,style,noscript")) continue;
          if (!(element as HTMLElement).checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
          const rect = element.getBoundingClientRect();
          if (rect.width < 1 || rect.height < 1) continue;
          // Text laid over a picture, video or canvas (a hero photo): its real backdrop is the picture, not measured here.
          const overMedia = document.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2).some((node) => node !== element
            && !node.contains(element) && (/^(IMG|VIDEO|CANVAS|PICTURE)$/.test(node.tagName) || getComputedStyle(node).backgroundImage !== "none"));
          if (overMedia) continue;
          const style = getComputedStyle(element);
          const foreground = parse(style.color);
          const behind = backdrop(element);
          if (!foreground || !behind) continue;
          const shown = over(foreground, behind);
          const [light, dark] = [luminance(shown), luminance(behind)].sort((a, b) => b - a) as [number, number];
          const ratio = (light + 0.05) / (dark + 0.05);
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          checked += 1;
          if (ratio < (large ? 3 : 4.5)) failures.push({ text: text.slice(0, 60), ratio: Math.round(ratio * 100) / 100, color: style.color, size });
        }
        return { checked, failures };
      });

      const summary = { page: site.name, area: site.area, url: site.url, lang, title, h1: headings, main: mains, unnamedControls, unnamedImages, focus,
        contrastChecked: contrast.checked, contrastFailures: contrast.failures.length, contrastSamples: contrast.failures.slice(0, 8) };
      test.info().annotations.push({ type: "a11y", description: JSON.stringify(summary) });

      expect(lang, "ngôn ngữ trang (thuộc tính lang)").toBe("vi");
      expect(title.trim(), "tiêu đề tab trình duyệt").not.toBe("");
      expect(mains, "vùng nội dung chính (main)").toBeGreaterThanOrEqual(1);
      expect.soft(headings, "đúng một tiêu đề cấp 1").toBe(1);
      expect.soft(unnamedControls, "nút, liên kết, ô nhập không có tên").toEqual([]);
      expect.soft(unnamedImages, "hình không có văn bản thay thế").toEqual([]);
      expect.soft(focus.filter((stop) => !stop.visible), "điểm dừng Tab không thấy viền focus").toEqual([]);
      expect.soft(contrast.failures.length, `chữ có độ tương phản dưới chuẩn: ${JSON.stringify(contrast.failures.slice(0, 3))}`).toBe(0);
    });
  });
}

// G4 visual checks (design §7): the Studio at 390, 1024 and 1440 px, dark and light, English
// and Vietnamese. Blocks on horizontal page overflow and on overlapping controls.
import { expect, test, type Page } from "@playwright/test";

const WIDTHS = [390, 1024, 1440];
const THEMES = ["dark", "light"] as const;
const LANGS = ["en", "vi"] as const;

/** Visible controls whose boxes overlap another control by more than 2 px each way. */
async function problems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth + 1) {
      out.push(`page overflows: ${doc.scrollWidth} > ${window.innerWidth}`);
    }
    const sel = "button, a.btn, select, input:not([type=hidden]):not([type=file]), [role=tab]";
    const items = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || el.closest("[hidden], dialog:not([open])")) return false;
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
    });
    const name = (el: HTMLElement) =>
      `${el.tagName.toLowerCase()}.${el.className}${el.dataset.action ? `[${el.dataset.action}]` : ""} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 24)}"`;
    // The part of an element its scrolling or clipping ancestors leave visible.
    const visible = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      let [l, t, rt, b] = [r.left, r.top, r.right, r.bottom];
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === "visible" && s.overflowY === "visible") continue;
        const c = p.getBoundingClientRect();
        // Scrolling containers are fine; a hidden overflow makes a control unreachable.
        const hides = [s.overflowX, s.overflowY].some((o) => o === "hidden" || o === "clip");
        if (
          hides &&
          (r.right > c.right + 2 || r.left < c.left - 2) &&
          !p.closest(".monaco-editor")
        ) {
          out.push(`${name(el)} is clipped by ${p.className || p.tagName}`);
        }
        [l, t, rt, b] = [
          Math.max(l, c.left),
          Math.max(t, c.top),
          Math.min(rt, c.right),
          Math.min(b, c.bottom),
        ];
      }
      return { left: l, top: t, right: rt, bottom: b };
    };
    const boxes = items.map(visible);
    for (let i = 0; i < items.length; i++) {
      const a = boxes[i]!;
      if (a.right - a.left < 1 || a.bottom - a.top < 1) continue;
      if (a.right > window.innerWidth + 1) out.push(`${name(items[i]!)} is cut off at the right`);
      for (let j = i + 1; j < items.length; j++) {
        if (items[i]!.contains(items[j]!) || items[j]!.contains(items[i]!)) continue;
        const b = boxes[j]!;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 2 && y > 2) out.push(`${name(items[i]!)} overlaps ${name(items[j]!)}`);
      }
    }
    return out;
  });
}

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    for (const lang of LANGS) {
      test(`studio ${width}px ${theme} ${lang}: no overflow or overlap`, async ({ page }) => {
        await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
        await page.addInitScript(
          ([th, la]: readonly [string, string]) => {
            localStorage.setItem("glot-studio.theme", th);
            localStorage.setItem("glot-studio.lang", la);
          },
          [theme, lang] as const,
        );
        await page.goto("");
        await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
        await page.waitForTimeout(300);
        if (process.env.VISUAL_SHOTS) {
          await page.screenshot({
            path: `${process.env.VISUAL_SHOTS}/${width}-${theme}-${lang}.png`,
          });
        }
        expect(await problems(page)).toEqual([]);
      });
    }
  }
}

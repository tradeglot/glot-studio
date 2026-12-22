// The AI drawer docks as the rightmost column and shrinks the chart instead of replacing it.
// Its left edge drags to resize (`--ai-col` on the workbench, remembered in this browser,
// double-click resets); minimize frees the column and leaves a floating button that brings the
// drawer and its conversation back. On narrow windows the drawer floats over the chart.
import { t } from "../i18n";
import { h } from "./dom";

const KEY = "glot.layout.ai";
export const AI_MIN = 280;
const MIN_REST = 560;

/** Width to keep for the drawer: at least AI_MIN, leaving MIN_REST px for editor and chart. */
export function clampAiWidth(want: number, workbench: number): number {
  return Math.round(Math.max(AI_MIN, Math.min(want, workbench - MIN_REST)));
}

export class AiDock {
  /** Floating button shown while the drawer is minimized. */
  readonly pill = h(
    "button",
    { class: "ai-pill btn btn-primary", "data-action": "ai-restore", hidden: true },
    t("ai.open"),
  );
  readonly handle = h("div", {
    class: "resize-handle vertical ai-resize",
    role: "separator",
    title: t("layout.resize"),
    "aria-label": t("layout.resize"),
  });

  constructor(
    private readonly drawer: HTMLElement,
    private readonly changed: () => void,
  ) {
    this.handle.addEventListener("pointerdown", (e) => this.drag(e));
    this.handle.addEventListener("dblclick", () => this.setWidth(null));
    drawer.append(this.handle);
    this.setWidth(this.saved());
  }

  private get workbench(): HTMLElement | null {
    return this.drawer.parentElement;
  }

  /** The grid column width lives on the root element so the workbench inherits it. */
  private apply(value: string): void {
    document.documentElement.style.setProperty("--ai-col", value);
  }

  private saved(): number | null {
    try {
      const n = Number(localStorage.getItem(KEY));
      return n > 0 ? n : null;
    } catch {
      return null;
    }
  }

  private setWidth(px: number | null): void {
    this.apply(px === null ? "" : `${px}px`);
    try {
      if (px === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, String(px));
    } catch {
      // storage unavailable: the width lasts for this visit
    }
    this.changed();
  }

  private drag(down: PointerEvent): void {
    const wb = this.workbench;
    if (down.button !== 0 || !wb) return;
    down.preventDefault();
    this.handle.setPointerCapture?.(down.pointerId);
    this.handle.classList.add("dragging");
    document.body.classList.add("resizing");
    const right = wb.getBoundingClientRect().right;
    const width = wb.getBoundingClientRect().width;
    const move = (e: PointerEvent) => this.setWidth(clampAiWidth(right - e.clientX, width));
    const end = () => {
      this.handle.classList.remove("dragging");
      document.body.classList.remove("resizing");
      this.handle.removeEventListener("pointermove", move);
      this.handle.removeEventListener("pointerup", end);
      this.handle.removeEventListener("pointercancel", end);
    };
    this.handle.addEventListener("pointermove", move);
    this.handle.addEventListener("pointerup", end);
    this.handle.addEventListener("pointercancel", end);
  }
}

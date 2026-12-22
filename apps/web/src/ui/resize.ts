// Drag handles between the areas: the editor/chart border (a column, or a row on narrow windows
// where the chart sits under the editor) and the editor/bottom panel border. Sizes go into the
// `--chart-size`, `--chart-height` and `--panel-size` grid variables, so the collapse classes
// (which set `--chart-col`, `--chart-row`, `--panel-row`) still win. Double-click resets.
// Sizes are remembered in this browser.
import { t } from "../i18n";
import type { Layout } from "./layout";
import { h } from "./dom";

type Size = "chart" | "chartHeight" | "panel";

const KEY = "glot.layout.sizes";
const VAR: Record<Size, string> = {
  chart: "--chart-size",
  chartHeight: "--chart-height",
  panel: "--panel-size",
};
/** Smallest size of the area being dragged and of the area it takes space from, in px. */
const MIN_AREA = 160;
const MIN_EDITOR = 240;
const NARROW = "(max-width: 1023px)";

export class Resize {
  private sizes: Partial<Record<Size, number>> = {};

  constructor(private readonly layout: Layout) {
    try {
      this.sizes = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<Size, number>>;
    } catch {
      // storage unavailable: default sizes
    }
    const narrow = window.matchMedia?.(NARROW);
    const chartHandle = this.handle("vertical", (e) => this.dragChart(e, narrow?.matches ?? false));
    const place = () => {
      const isNarrow = narrow?.matches ?? false;
      chartHandle.classList.toggle("vertical", !isNarrow);
      chartHandle.classList.toggle("horizontal", isNarrow);
      chartHandle.ondblclick = () => this.reset(isNarrow ? "chartHeight" : "chart");
    };
    narrow?.addEventListener?.("change", place);
    place();
    layout.chart.append(chartHandle);
    const panelHandle = this.handle("horizontal", (e) => this.dragPanel(e));
    panelHandle.ondblclick = () => this.reset("panel");
    layout.panelBar.parentElement?.append(panelHandle);
    this.apply();
  }

  private handle(dir: string, start: (e: PointerEvent) => void): HTMLElement {
    const el = h("div", {
      class: `resize-handle ${dir}`,
      role: "separator",
      title: t("layout.resize"),
      "aria-label": t("layout.resize"),
    });
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      el.classList.add("dragging");
      document.body.classList.add("resizing");
      start(e);
      const end = () => {
        el.classList.remove("dragging");
        document.body.classList.remove("resizing");
        el.removeEventListener("pointerup", end);
        el.removeEventListener("pointercancel", end);
        this.save();
      };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
    });
    return el;
  }

  /** Chart width (wide windows) or height (narrow windows) follows the pointer. */
  private dragChart(down: PointerEvent, narrow: boolean): void {
    const wb = this.layout.workbench.getBoundingClientRect();
    const center = this.layout.center.getBoundingClientRect();
    const handle = down.currentTarget as HTMLElement;
    const move = (e: PointerEvent) => {
      if (narrow) {
        const max = wb.bottom - center.top - MIN_AREA;
        this.set("chartHeight", clamp(wb.bottom - e.clientY, MIN_AREA, max));
      } else {
        const max = wb.right - center.left - MIN_EDITOR;
        this.set("chart", clamp(wb.right - e.clientX, MIN_AREA + 80, max));
      }
    };
    this.follow(handle, move);
  }

  /** Bottom panel height follows the pointer. */
  private dragPanel(down: PointerEvent): void {
    const box = this.layout.center.getBoundingClientRect();
    const handle = down.currentTarget as HTMLElement;
    const move = (e: PointerEvent) => {
      const max = box.height - MIN_AREA;
      this.set("panel", clamp(box.bottom - e.clientY, 80, max));
    };
    this.follow(handle, move);
  }

  private follow(el: HTMLElement, move: (e: PointerEvent) => void): void {
    el.addEventListener("pointermove", move);
    const stop = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", stop);
      el.removeEventListener("pointercancel", stop);
    };
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", stop);
  }

  private set(s: Size, px: number): void {
    this.sizes[s] = Math.round(px);
    this.apply();
  }

  private reset(s: Size): void {
    delete this.sizes[s];
    this.apply();
    this.save();
  }

  private apply(): void {
    const { workbench, center } = this.layout;
    for (const s of Object.keys(VAR) as Size[]) {
      const target = s === "panel" ? center : workbench;
      const px = this.sizes[s];
      if (typeof px === "number" && px > 0) target.style.setProperty(VAR[s], `${px}px`);
      else target.style.removeProperty(VAR[s]);
    }
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.sizes));
    } catch {
      // not remembered this time
    }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

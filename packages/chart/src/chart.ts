// The chart component: canvas with pan (drag), zoom (wheel), crosshair, click-to-select bar,
// legend, data label and the Glot Charts attribution (on by default).
import { AXIS_W, drawFrame, type Frame } from "./draw";
import { DrawingTools } from "./drawing-tools";
import { PriceLines } from "./price-line";
import { barAt, formatNumber, type Viewport } from "./scale";
import { renderTables } from "./tables";
import { readTheme } from "./theme";
import type { ChartData, ChartOptions } from "./types";

const MIN_BAR = 2;
const MAX_BAR = 40;

export class GlotChart {
  readonly el: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private legend: HTMLDivElement;
  private labelEl: HTMLSpanElement;
  private tableLayer: HTMLDivElement;
  private data: ChartData = { bars: [], series: [], trades: [] };
  private view: Viewport = { end: 0, barWidth: 8 };
  private frame: Frame = { width: 0, height: 0, hover: null, marked: null };
  private drag: { x: number; end: number } | null = null;
  private moved = false;
  private raf = 0;
  private resize: ResizeObserver;
  /** User drawings: tools, selection, saved list (`drawing-tools.ts`). */
  readonly drawings: DrawingTools;
  /** Host price lines (order levels), some draggable (`price-line.ts`). */
  readonly priceLines: PriceLines;
  /** The bar under the pointer, null when it leaves; not called by `hoverAt`. */
  onHover: (bar: number | null) => void = () => undefined;

  constructor(
    host: HTMLElement,
    private readonly opts: ChartOptions = {},
  ) {
    this.frame.lastPrice = opts.lastPriceLine;
    this.el = document.createElement("div");
    this.el.className = "glot-chart";
    this.el.style.cssText =
      "position:relative;width:100%;height:100%;overflow:hidden;touch-action:none";
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;cursor:crosshair";
    this.canvas.setAttribute("role", "img");
    this.legend = document.createElement("div");
    this.legend.className = "glot-chart-legend";
    this.labelEl = document.createElement("span");
    this.labelEl.className = "glot-chart-label";
    this.tableLayer = document.createElement("div");
    this.tableLayer.className = "glot-chart-tables";
    this.tableLayer.style.cssText = "position:absolute;inset:0;pointer-events:none";
    this.el.append(this.canvas, this.tableLayer, this.legend, this.labelEl);
    if (opts.attributionLogo !== false) {
      const logo = document.createElement("img");
      logo.className = "glot-chart-attribution";
      logo.src = opts.attributionSrc ?? "brand/glot-charts-attribution.svg";
      logo.alt = "Glot Charts";
      logo.height = 18;
      logo.style.cssText =
        "position:absolute;left:8px;bottom:28px;height:18px;opacity:0.7;pointer-events:none";
      this.el.append(logo);
    }
    host.append(this.el);
    this.drawings = new DrawingTools({
      bars: () => this.data.bars,
      map: () => this.frame.map ?? null,
      redraw: () => this.schedule(),
    });
    this.frame.drawings = this.drawings.layer();
    this.priceLines = new PriceLines({
      map: () => this.frame.map ?? null,
      redraw: () => this.schedule(),
    });
    this.bind();
    this.resize = new ResizeObserver(() => this.schedule());
    this.resize.observe(this.el);
  }

  setData(data: ChartData, keepView = false): void {
    const wasAtEnd = this.view.end >= this.data.bars.length - 1;
    this.data = data;
    if (!keepView || wasAtEnd) this.view.end = Math.max(0, data.bars.length - 1) + this.space();
    renderTables(this.tableLayer, data.objects?.tables ?? [], readTheme(this.el));
    this.labelEl.textContent = data.label ?? "";
    this.labelEl.hidden = !data.label;
    this.canvas.setAttribute(
      "aria-label",
      `${data.bars.length} bars${data.label ? `, ${data.label}` : ""}`,
    );
    this.schedule();
  }

  /** Highlights one bar (debugger cursor) and scrolls it into view. */
  mark(bar: number | null): void {
    this.frame.marked = bar;
    if (bar !== null) this.scrollTo(bar);
    this.schedule();
  }

  /** Scrolls a bar into view when it is outside the plot; nothing moves when it is visible. */
  scrollTo(bar: number): void {
    const visible = (this.frame.width - AXIS_W) / this.view.barWidth;
    if (bar > this.view.end || bar < this.view.end - visible + 1)
      this.view.end = Math.min(this.data.bars.length - 1, bar + Math.floor(visible / 2));
    this.schedule();
  }

  /** Bars of empty space kept right of the last bar (room to draw ahead). */
  private space(): number {
    return Math.round((this.opts.rightSpace ?? 80) / this.view.barWidth);
  }

  /** Sets or clears the host's drawing on the price pane (see `OverlayView`). */
  setOverlay(fn: Frame["overlay"]): void {
    this.frame.overlay = fn;
    this.schedule();
  }

  /** Re-reads the theme colors (after a theme switch). */
  refresh(): void {
    renderTables(this.tableLayer, this.data.objects?.tables ?? [], readTheme(this.el));
    this.schedule();
  }

  dispose(): void {
    this.resize.disconnect();
    cancelAnimationFrame(this.raf);
    this.el.remove();
  }

  private bind(): void {
    const c = this.canvas;
    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.85 : 1.15;
        const last = this.data.bars.length - 1;
        const atEnd = this.view.end >= last;
        this.view.barWidth = Math.min(MAX_BAR, Math.max(MIN_BAR, this.view.barWidth * factor));
        if (atEnd) this.view.end = Math.max(0, last) + this.space();
        this.schedule();
      },
      { passive: false },
    );
    const local = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    c.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const grab = !this.drawings.tool && this.priceLines.down(...local(e));
      if (grab || this.drawings.down(...local(e))) {
        this.drag = null;
        c.setPointerCapture(e.pointerId);
        return;
      }
      this.drag = { x: e.clientX, end: this.view.end };
      this.moved = false;
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener("pointermove", (e) => {
      const r = c.getBoundingClientRect();
      const [lx, ly] = local(e);
      const mine = this.priceLines.move(lx, ly) || this.drawings.move(lx, ly);
      c.style.cursor = this.cursor(lx, ly, mine);
      if (this.drag && !mine) {
        const dx = e.clientX - this.drag.x;
        if (Math.abs(dx) > 3) this.moved = true;
        const n = this.data.bars.length;
        const visible = (this.frame.width - AXIS_W) / this.view.barWidth;
        const room = Math.max(20, this.space(), Math.floor(visible / 2));
        this.view.end = Math.min(
          n - 1 + room,
          Math.max(0, this.drag.end - dx / this.view.barWidth),
        );
      }
      this.hover(barAt(e.clientX - r.left, r.width - AXIS_W, this.view));
      this.onHover(this.frame.hover);
    });
    c.addEventListener("pointerup", (e) => {
      if (this.priceLines.up() || this.drawings.up(...local(e))) return;
      const r = c.getBoundingClientRect();
      if (this.drag && !this.moved) {
        const bar = barAt(e.clientX - r.left, r.width - AXIS_W, this.view);
        if (bar >= 0 && bar < this.data.bars.length) this.opts.onBarClick?.(bar);
      }
      this.drag = null;
    });
    c.addEventListener("pointerleave", () => {
      this.hover(null);
      this.onHover(null);
    });
  }

  /** Shows the crosshair on a bar as if the pointer were there (charts that move together). */
  hoverAt(bar: number | null): void {
    this.hover(bar);
  }

  private cursor(x: number, y: number, busy: boolean): string {
    if (this.drawings.tool) return "crosshair";
    if (this.priceLines.layer().drag || (!busy && this.priceLines.over(x, y))) return "ns-resize";
    return busy || !this.drawings.over(x, y) ? "crosshair" : "pointer";
  }

  private hover(bar: number | null): void {
    const valid = bar !== null && bar >= 0 && bar < this.data.bars.length ? bar : null;
    this.frame.hover = valid;
    this.renderLegend(valid ?? this.frame.marked ?? this.data.bars.length - 1);
    this.schedule();
  }

  private renderLegend(i: number): void {
    const b = this.data.bars[i];
    if (!b) {
      this.legend.textContent = "";
      return;
    }
    const f = (v: number) => formatNumber(v, 2);
    const parts = [`O ${f(b.open)}  H ${f(b.high)}  L ${f(b.low)}  C ${f(b.close)}`];
    this.opts.onCursor?.(i);
    if (this.opts.seriesInLegend === false) {
      this.legend.textContent = parts[0]!;
      return;
    }
    for (const s of this.data.series) {
      if (s.hidden) continue;
      const v = s.values[i];
      parts.push(`${s.name} ${v === null || v === undefined ? "na" : f(v)}`);
    }
    this.legend.textContent = parts.join("   ");
  }

  private schedule(): void {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.draw());
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (w === 0 || h === 0) return;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.frame.drawings = this.drawings.layer();
    this.frame.priceLines = this.priceLines.layer();
    this.frame.width = w;
    this.frame.height = h;
    if (this.frame.hover === null)
      this.renderLegend(this.frame.marked ?? this.data.bars.length - 1);
    drawFrame(ctx, this.data, this.view, readTheme(this.el), this.frame);
    // Where each price line is, for hosts and tests that act on the canvas: "id:kind:y;...".
    const at = this.priceLines.positions();
    if (at.length || this.el.dataset.priceLines)
      this.el.dataset.priceLines = at
        .map((p) => `${p.id}:${p.kind}:${p.y === null ? "" : Math.round(p.y)}`)
        .join(";");
  }
}

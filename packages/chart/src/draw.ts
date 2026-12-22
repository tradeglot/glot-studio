// Canvas 2D drawing of one frame. Pure function of data, viewport and theme.
import {
  decimalsFor,
  extent,
  formatNumber,
  niceStep,
  visibleRange,
  xOf,
  type Viewport,
} from "./scale";
import { resolveColor } from "./marks";
import { drawBoxes, drawLabels, drawLines, drawPolylines } from "./objects";
import { drawBackgrounds, drawPane, paneValues, type PaneBox, type PaneItems } from "./pane";
import type { PlotMap } from "./drawings";
import { drawDrawings, type DrawingLayer } from "./drawings-draw";
import { drawPriceLines, type PriceLineLayer } from "./price-line";
import type { ChartTheme } from "./theme";
import type { ChartData } from "./types";

export const AXIS_W = 72;
export const AXIS_H = 24;

export interface Frame {
  width: number;
  height: number;
  /** Bar under the pointer, for the crosshair and legend. */
  hover: number | null;
  /** Bar highlighted by the debugger (part 4) or a click. */
  marked: number | null;
  /** Host drawing on the price pane after the program's marks (extension chart overlays). */
  overlay?: ((ctx: CanvasRenderingContext2D, view: OverlayView) => void) | null;
  /** Dashed line and axis label at the last close (default on). */
  lastPrice?: boolean;
  /** User drawings on the price pane (`drawing-tools.ts`). */
  drawings?: DrawingLayer;
  /** Host price lines (order levels), drawn over the drawings and kept in the price range. */
  priceLines?: PriceLineLayer;
  /** Set by `drawFrame`: the price pane layout of this frame (null without bars). */
  map?: PlotMap | null;
}

/** The price pane's layout for an overlay: x of bar i is `plotW - (end - i + 0.5) * barWidth`,
 * y of price p is `((hi - p) / (hi - lo)) * (mainH - 8) + 4`. */
export interface OverlayView {
  first: number;
  last: number;
  end: number;
  barWidth: number;
  plotW: number;
  mainH: number;
  lo: number;
  hi: number;
}

/** Splits the program output between the price pane and the lower pane. */
export function splitPanes(d: ChartData): { main: PaneItems; lower: PaneItems } {
  const pick = (overlay: boolean): PaneItems => {
    const series = d.series.filter((s) => s.overlay === overlay);
    const names = new Set(series.map((s) => s.name));
    return {
      series,
      fills: (d.fills ?? []).filter((f) => names.has(f.a) && names.has(f.b)),
      shapes: (d.shapes ?? []).filter((s) => (s.overlay ?? true) === overlay),
      candles: (d.candles ?? []).filter((c) => c.overlay === overlay),
      backgrounds: (d.backgrounds ?? []).filter((g) => g.overlay === overlay),
    };
  };
  return { main: pick(true), lower: pick(false) };
}

function hasItems(p: PaneItems): boolean {
  return (
    p.series.some((s) => !s.hidden) ||
    p.shapes.length > 0 ||
    p.candles.length > 0 ||
    p.backgrounds.length > 0
  );
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  d: ChartData,
  v: Viewport,
  th: ChartTheme,
  f: Frame,
): void {
  const plotW = f.width - AXIS_W;
  const { main, lower } = splitPanes(d);
  const hasLower = hasItems(lower);
  const mainH = (f.height - AXIS_H) * (hasLower ? 0.72 : 1);
  const lowerTop = mainH;
  const lowerH = f.height - AXIS_H - mainH;
  ctx.clearRect(0, 0, f.width, f.height);
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, f.width, f.height);
  f.map = null;
  if (d.bars.length === 0) return;

  const [a, b] = visibleRange(d.bars.length, plotW, v);
  const vis = d.bars.slice(a, b + 1);
  const [lo, hi] = extent([
    ...vis.flatMap((x) => [x.low, x.high]),
    ...paneValues(main, a, b),
    ...(f.priceLines?.lines.map((l) => l.price) ?? []),
  ]);
  const y = (p: number) => ((hi - p) / (hi - lo)) * (mainH - 8) + 4;
  const x = (i: number) => xOf(i, plotW, v);
  const base = { x, a, b, barWidth: v.barWidth, left: 0, right: plotW };
  const mainBox: PaneBox = { ...base, y, top: 0, height: mainH };

  // Price grid and scale.
  const step = niceStep(hi - lo, Math.max(2, Math.floor(mainH / 60)));
  const dec = decimalsFor(step);
  ctx.font = `12px ${th.mono}`;
  ctx.textBaseline = "middle";
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
    line(ctx, th.grid, 0, y(p), plotW, y(p));
    ctx.fillStyle = th.muted;
    ctx.fillText(formatNumber(p, dec), plotW + 6, y(p));
  }

  // Marked bar (debugger cursor).
  if (f.marked !== null && f.marked >= a && f.marked <= b) {
    ctx.fillStyle = th.grid;
    ctx.fillRect(x(f.marked) - v.barWidth / 2, 0, v.barWidth, f.height - AXIS_H);
  }

  const objs = d.objects;
  const clip = (top: number, h: number, fn: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, plotW, h);
    ctx.clip();
    fn();
    ctx.restore();
  };
  // Backgrounds and program boxes sit behind the candles (POI zones).
  clip(0, mainH, () => {
    drawBackgrounds(ctx, main, th, mainBox);
    if (objs?.boxes.length) drawBoxes(ctx, objs.boxes, th, x, y, plotW);
  });

  // Candles: blue up, orange down (brand rule 2), unless the program's `barcolor` says otherwise.
  const bw = Math.max(1, v.barWidth * 0.7);
  for (let i = a; i <= b; i++) {
    const bar = d.bars[i]!;
    const up = bar.close >= bar.open;
    ctx.strokeStyle = ctx.fillStyle = resolveColor(d.barColors?.[i], th) ?? (up ? th.up : th.down);
    const cx = Math.round(x(i)) + 0.5;
    line(ctx, ctx.strokeStyle, cx, y(bar.high), cx, y(bar.low));
    const top = y(Math.max(bar.open, bar.close));
    ctx.fillRect(cx - bw / 2, top, bw, Math.max(1, y(Math.min(bar.open, bar.close)) - top));
  }

  clip(0, mainH, () => {
    drawPane(ctx, main, d.bars, th, mainBox);
    if (objs?.polylines?.length) drawPolylines(ctx, objs.polylines, th, x, y);
    if (objs?.lines.length || objs?.labels.length) {
      drawLines(ctx, objs.lines, th, x, y, plotW);
      drawLabels(ctx, objs.labels, th, x, y, plotW);
    }
    ctx.textBaseline = "middle";
    if (f.overlay) {
      ctx.save();
      f.overlay(ctx, { first: a, last: b, end: v.end, barWidth: v.barWidth, plotW, mainH, lo, hi });
      ctx.restore();
    }
    f.map = { end: v.end, barWidth: v.barWidth, plotW, mainH, lo, hi };
    if (f.drawings) drawDrawings(ctx, f.drawings, d.bars, f.map, th, priceDecimals(d.bars));
    if (f.priceLines?.lines.length) drawPriceLines(ctx, f.priceLines, f.map, th);
  });

  // Trade markers: ▲ entry below the bar for buys, ▼ above for sells; exit as a ring.
  const index = (t: number) => bisect(d.bars, t);
  for (const t of d.trades) {
    const ie = index(t.entryTime);
    const ix = index(t.exitTime);
    const color = t.side === "buy" ? th.up : th.down;
    if (ie >= a && ie <= b) triangle(ctx, color, x(ie), y(t.entryPrice), t.side === "buy");
    if (ix >= a && ix <= b) ring(ctx, color, x(ix), y(t.exitPrice));
  }

  // Lower pane: the program's own scale (`overlay = false`, or values far from price).
  if (hasLower) {
    line(ctx, th.grid, 0, lowerTop, f.width, lowerTop);
    const [llo, lhi] = extent(paneValues(lower, a, b));
    const ly = (p: number) => lowerTop + 4 + ((lhi - p) / (lhi - llo)) * (lowerH - 8);
    const box: PaneBox = { ...base, y: ly, top: lowerTop, height: lowerH };
    clip(lowerTop, lowerH, () => {
      drawBackgrounds(ctx, lower, th, box);
      drawPane(ctx, lower, null, th, box);
    });
    const ld = decimalsFor(niceStep(lhi - llo, 2));
    ctx.fillStyle = th.muted;
    ctx.textBaseline = "middle";
    ctx.font = `12px ${th.mono}`;
    ctx.fillText(formatNumber(lhi, ld), plotW + 6, lowerTop + 10);
    ctx.fillText(formatNumber(llo, ld), plotW + 6, lowerTop + lowerH - 10);
  }

  drawTimeAxis(ctx, d, v, th, f, a, b);
  if (f.lastPrice !== false) drawLastPrice(ctx, d, th, f, y, mainH);
  drawCrosshair(ctx, d, th, f, x, y, mainH, dec);
}

/** Decimals the prices were given with (`4116.4` and `4116.65` → 2), from the latest bars. */
export function priceDecimals(
  bars: { open: number; high: number; low: number; close: number }[],
): number {
  let d = 0;
  for (const b of bars.slice(-50)) {
    for (const p of [b.open, b.high, b.low, b.close]) {
      const s = String(p);
      const i = s.indexOf(".");
      if (i >= 0 && !s.includes("e")) d = Math.max(d, s.length - i - 1);
    }
  }
  return Math.min(8, d);
}

/** Dashed line across the plot at the last close, with the price on the axis in the bar's color. */
export function drawLastPrice(
  ctx: CanvasRenderingContext2D,
  d: ChartData,
  th: ChartTheme,
  f: Frame,
  y: (p: number) => number,
  mainH: number,
): void {
  const bar = d.bars[d.bars.length - 1];
  if (!bar) return;
  const yc = Math.round(Math.min(mainH - 9, Math.max(9, y(bar.close)))) + 0.5;
  const color = bar.close >= bar.open ? th.up : th.down;
  ctx.setLineDash([3, 3]);
  line(ctx, color, 0, yc, f.width - AXIS_W, yc);
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.fillRect(f.width - AXIS_W, yc - 9, AXIS_W, 18);
  ctx.fillStyle = th.onCandle;
  ctx.font = `12px ${th.mono}`;
  ctx.textBaseline = "middle";
  ctx.fillText(formatNumber(bar.close, priceDecimals(d.bars)), f.width - AXIS_W + 6, yc);
}

function drawTimeAxis(
  ctx: CanvasRenderingContext2D,
  d: ChartData,
  v: Viewport,
  th: ChartTheme,
  f: Frame,
  a: number,
  b: number,
): void {
  const plotW = f.width - AXIS_W;
  const top = f.height - AXIS_H;
  line(ctx, th.grid, 0, top, f.width, top);
  ctx.fillStyle = th.muted;
  ctx.font = `12px ${th.font}`;
  const every = Math.max(1, Math.ceil(110 / v.barWidth));
  for (let i = a - (a % every); i <= b; i += every) {
    if (i < a) continue;
    const t = new Date(d.bars[i]!.time).toISOString();
    ctx.fillText(`${t.slice(5, 10)} ${t.slice(11, 16)}`, xOf(i, plotW, v) - 30, top + 12);
  }
  // Time zone label on the time axis (brand component spec "Charts").
  ctx.fillText("UTC", plotW + 6, top + 12);
}

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  d: ChartData,
  th: ChartTheme,
  f: Frame,
  x: (i: number) => number,
  y: (p: number) => number,
  mainH: number,
  dec: number,
): void {
  if (f.hover === null || !d.bars[f.hover]) return;
  const bar = d.bars[f.hover]!;
  ctx.setLineDash([4, 4]);
  line(
    ctx,
    th.muted,
    Math.round(x(f.hover)) + 0.5,
    0,
    Math.round(x(f.hover)) + 0.5,
    f.height - AXIS_H,
  );
  ctx.setLineDash([]);
  const yc = y(bar.close);
  if (yc >= 0 && yc <= mainH) {
    ctx.fillStyle = th.grid;
    ctx.fillRect(f.width - AXIS_W, yc - 9, AXIS_W, 18);
    ctx.fillStyle = th.text;
    ctx.font = `12px ${th.mono}`;
    ctx.fillText(formatNumber(bar.close, dec + 1), f.width - AXIS_W + 6, yc);
  }
}

function line(
  ctx: CanvasRenderingContext2D,
  color: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): void {
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function triangle(
  ctx: CanvasRenderingContext2D,
  color: string,
  cx: number,
  cy: number,
  up: boolean,
): void {
  const s = 6;
  const yy = up ? cy + 10 : cy - 10;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, up ? yy - s : yy + s);
  ctx.lineTo(cx - s, up ? yy + s : yy - s);
  ctx.lineTo(cx + s, up ? yy + s : yy - s);
  ctx.fill();
}

function ring(ctx: CanvasRenderingContext2D, color: string, cx: number, cy: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
}

/** Index of the bar with time <= t (bars sorted by time). */
export function bisect(bars: { time: number }[], t: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid]!.time <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

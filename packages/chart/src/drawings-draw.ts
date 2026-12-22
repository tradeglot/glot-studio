// Canvas drawing of the user's drawings on the price pane, in the theme's accent color (never
// the up/down candle colors, and never gold or teal). Selected drawings show their handles; the
// measure tool shows price change, percent and bars in the international number format.
import {
  measure,
  priceToY,
  toPixel,
  trendEnd,
  type Drawing,
  type Measure,
  type PlotMap,
} from "./drawings";
import { formatNumber } from "./scale";
import type { ChartTheme } from "./theme";

export interface DrawingLayer {
  items: Drawing[];
  /** Drawing being placed (follows the pointer). */
  draft: Drawing | null;
  /** Result of the measure tool (shown, never saved). */
  measured: Drawing | null;
  selected: string | null;
  /** Text of a measure label (the host translates it). */
  measureText: (m: Measure, fmt: (v: number) => string) => string;
}

/** "+12.34 (+0.52%) · 15 bars" in English; hosts pass their own `measureText`. */
export function defaultMeasureText(m: Measure, fmt: (v: number) => string): string {
  const pct = m.percent === null ? "" : ` (${signed(m.percent, (v) => formatNumber(v, 2))}%)`;
  return `${signed(m.change, fmt)}${pct} · ${formatNumber(m.bars, 0)} bars`;
}

/** A number with its sign: "+1.50", "−1.50" (minus sign), "0.00". */
export function signed(v: number, fmt: (v: number) => string): string {
  const s = fmt(v);
  return v > 0 && !/^0(\.0*)?$/.test(s) ? `+${s}` : s;
}

export function drawDrawings(
  ctx: CanvasRenderingContext2D,
  layer: DrawingLayer,
  bars: { time: number }[],
  m: PlotMap,
  th: ChartTheme,
  decimals: number,
): void {
  const fmt = (v: number) => formatNumber(v, decimals);
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = th.accent;
  ctx.font = `12px ${th.mono}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const d of layer.items)
    if (!d.hidden) one(ctx, d, layer.selected === d.id, bars, m, th, fmt);
  if (layer.draft && layer.draft.kind !== "measure") one(ctx, layer.draft, true, bars, m, th, fmt);
  const ms = layer.draft?.kind === "measure" ? layer.draft : layer.measured;
  if (ms) drawMeasure(ctx, ms, bars, m, th, layer, fmt);
  ctx.restore();
}

function one(
  ctx: CanvasRenderingContext2D,
  d: Drawing,
  selected: boolean,
  bars: { time: number }[],
  m: PlotMap,
  th: ChartTheme,
  fmt: (v: number) => string,
): void {
  const px = d.points.map((p) => toPixel(p, bars, m));
  const [a, b] = px;
  if (!a) return;
  ctx.strokeStyle = th.accent;
  ctx.lineWidth = selected ? 2 : 1.5;
  if (d.kind === "hline") {
    const y = Math.round(priceToY(d.points[0]!.price, m)) + 0.5;
    seg(ctx, 0, y, m.plotW, y);
    tag(ctx, fmt(d.points[0]!.price), m.plotW - 4, y, th, "right");
    if (selected) handle(ctx, m.plotW / 2, y, th);
    return;
  }
  if (!b) return;
  if (d.kind === "trend") {
    const [l, r] = trendEnd(a, b, !!d.extend, m.plotW);
    seg(ctx, l.x, l.y, r.x, r.y);
  } else {
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = th.accent;
    ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    ctx.globalAlpha = 1;
    ctx.strokeRect(
      Math.min(a.x, b.x),
      Math.min(a.y, b.y),
      Math.abs(b.x - a.x),
      Math.abs(b.y - a.y),
    );
  }
  if (selected) for (const p of px) handle(ctx, p.x, p.y, th);
}

function drawMeasure(
  ctx: CanvasRenderingContext2D,
  d: Drawing,
  bars: { time: number }[],
  m: PlotMap,
  th: ChartTheme,
  layer: DrawingLayer,
  fmt: (v: number) => string,
): void {
  const [p, q] = d.points;
  if (!p || !q) return;
  const a = toPixel(p, bars, m);
  const b = toPixel(q, bars, m);
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = th.accent;
  ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  ctx.globalAlpha = 1;
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = th.accent;
  ctx.lineWidth = 1;
  seg(ctx, a.x, a.y, b.x, b.y);
  ctx.setLineDash([]);
  const text = layer.measureText(measure(p, q, bars), fmt);
  const below = b.y >= a.y;
  tag(ctx, text, b.x, b.y + (below ? 16 : -16), th, "center");
}

function seg(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function handle(ctx: CanvasRenderingContext2D, x: number, y: number, th: ChartTheme): void {
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = th.bg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = th.accent;
  ctx.stroke();
}

/** Text in a small box with an accent border. `align` is where `x` sits on the box. */
function tag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  th: ChartTheme,
  align: "right" | "center",
): void {
  const w = ctx.measureText(text).width + 10;
  const left = align === "right" ? x - w : x - w / 2;
  ctx.fillStyle = th.bg;
  ctx.fillRect(left, y - 9, w, 18);
  ctx.lineWidth = 1;
  ctx.strokeStyle = th.accent;
  ctx.strokeRect(left + 0.5, y - 8.5, w - 1, 17);
  ctx.fillStyle = th.text;
  ctx.fillText(text, left + 5, y);
}

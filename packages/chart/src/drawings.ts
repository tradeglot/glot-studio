// User drawings on the price pane (horizontal line, trend line, rectangle, measure): the model,
// the mapping between pixels and price/time space, magnet snapping and hit-testing. Points are
// kept as (time, price), so drawings follow pan and zoom and survive a reload of the bars.
// Pure functions only; the canvas drawing is in `drawings-draw.ts`.

export type DrawingKind = "hline" | "trend" | "rect" | "measure";

export interface DrawingPoint {
  /** Bar open time in ms since the epoch; right of the last bar it is extrapolated. */
  time: number;
  price: number;
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  /** One point for `hline`, two for the others. */
  points: DrawingPoint[];
  /** Trend line only: continues to the right edge of the plot. */
  extend?: boolean;
  /** Kept in the list but not drawn, and never under the pointer. */
  hidden?: boolean;
}

/** The price pane's layout (the same numbers an `OverlayView` carries). */
export interface PlotMap {
  end: number;
  barWidth: number;
  plotW: number;
  mainH: number;
  lo: number;
  hi: number;
}

type Timed = { time: number };
type Ohlc = { open: number; high: number; low: number; close: number };

/** Time between the last two bars (one minute when there is a single bar). */
function step(bars: Timed[]): number {
  const n = bars.length;
  const s = n > 1 ? bars[n - 1]!.time - bars[n - 2]!.time : 0;
  return s > 0 ? s : 60_000;
}

/** Fractional bar index of a time: exact on a bar, linear between bars and past either end. */
export function timeToIndex(bars: Timed[], t: number): number {
  const n = bars.length;
  if (n === 0) return 0;
  const first = bars[0]!.time;
  const last = bars[n - 1]!.time;
  if (t >= last) return n - 1 + (t - last) / step(bars);
  if (t <= first) return (t - first) / step(bars);
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid]!.time <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = bars[lo]!.time;
  const b = bars[lo + 1]!.time;
  return lo + (b > a ? (t - a) / (b - a) : 0);
}

/** Time of a (whole or fractional) bar index; the inverse of `timeToIndex`. */
export function indexToTime(bars: Timed[], i: number): number {
  const n = bars.length;
  if (n === 0) return 0;
  if (i >= n - 1) return bars[n - 1]!.time + (i - (n - 1)) * step(bars);
  if (i <= 0) return bars[0]!.time + i * step(bars);
  const k = Math.floor(i);
  const a = bars[k]!.time;
  return a + (i - k) * (bars[k + 1]!.time - a);
}

export function priceToY(p: number, m: PlotMap): number {
  return ((m.hi - p) / (m.hi - m.lo)) * (m.mainH - 8) + 4;
}

export function yToPrice(y: number, m: PlotMap): number {
  return m.hi - ((y - 4) / (m.mainH - 8)) * (m.hi - m.lo);
}

export function indexToX(i: number, m: PlotMap): number {
  return m.plotW - (m.end - i + 0.5) * m.barWidth;
}

export function xToIndex(x: number, m: PlotMap): number {
  return m.end + 0.5 - (m.plotW - x) / m.barWidth;
}

export function toPixel(pt: DrawingPoint, bars: Timed[], m: PlotMap): { x: number; y: number } {
  return { x: indexToX(timeToIndex(bars, pt.time), m), y: priceToY(pt.price, m) };
}

/** The point under a pixel, on the nearest bar; with `magnet`, the price snaps to the nearest
 * open, high, low or close of that bar. */
export function pointAt(
  x: number,
  y: number,
  bars: (Timed & Ohlc)[],
  m: PlotMap,
  magnet = false,
): DrawingPoint {
  const i = Math.round(xToIndex(x, m));
  let price = yToPrice(y, m);
  const bar = bars[i];
  if (magnet && bar) price = snapToOhlc(price, bar);
  return { time: indexToTime(bars, i), price };
}

export function snapToOhlc(price: number, bar: Ohlc): number {
  let best = bar.close;
  for (const v of [bar.open, bar.high, bar.low, bar.close])
    if (Math.abs(v - price) < Math.abs(best - price)) best = v;
  return best;
}

/** Distance from (px, py) to the segment (x1, y1)–(x2, y2). */
export function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** End of a trend line pushed to the plot's right edge when it extends (else its own end). */
export function trendEnd(
  a: { x: number; y: number },
  b: { x: number; y: number },
  extend: boolean,
  plotW: number,
): [{ x: number; y: number }, { x: number; y: number }] {
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  if (!extend || r.x === l.x || r.x >= plotW) return [l, r];
  const k = (r.y - l.y) / (r.x - l.x);
  return [l, { x: plotW, y: r.y + k * (plotW - r.x) }];
}

export interface Hit {
  id: string;
  /** Index of the point under the pointer (a drag handle), or null for the body. */
  handle: number | null;
}

/** The drawing under a pixel, the top-most (last) first; handles win over bodies. */
export function hitTest(
  list: Drawing[],
  x: number,
  y: number,
  bars: Timed[],
  m: PlotMap,
  tol = 6,
): Hit | null {
  for (let k = list.length - 1; k >= 0; k--) {
    const d = list[k]!;
    if (d.hidden) continue;
    const px = d.points.map((p) => toPixel(p, bars, m));
    const handle =
      d.kind === "hline" ? -1 : px.findIndex((p) => Math.hypot(p.x - x, p.y - y) <= tol + 2);
    if (handle >= 0) return { id: d.id, handle };
    if (onBody(d, px, x, y, m, tol)) return { id: d.id, handle: null };
  }
  return null;
}

function onBody(
  d: Drawing,
  px: { x: number; y: number }[],
  x: number,
  y: number,
  m: PlotMap,
  tol: number,
): boolean {
  const [a, b] = px;
  if (!a) return false;
  if (d.kind === "hline") return x <= m.plotW && Math.abs(y - a.y) <= tol;
  if (!b) return false;
  if (d.kind === "trend") {
    const [l, r] = trendEnd(a, b, !!d.extend, m.plotW);
    return distToSegment(x, y, l.x, l.y, r.x, r.y) <= tol;
  }
  const [x1, x2] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y1, y2] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return x >= x1 - tol && x <= x2 + tol && y >= y1 - tol && y <= y2 + tol;
}

export interface Measure {
  /** Price change from the first point to the second. */
  change: number;
  /** Change in percent of the first price (null when it is 0). */
  percent: number | null;
  /** Bars from the first point to the second (negative when measured right to left). */
  bars: number;
}

export function measure(a: DrawingPoint, b: DrawingPoint, bars: Timed[]): Measure {
  const change = b.price - a.price;
  return {
    change,
    percent: a.price === 0 ? null : (change / Math.abs(a.price)) * 100,
    bars: Math.round(timeToIndex(bars, b.time) - timeToIndex(bars, a.time)),
  };
}

/** Moves every point of a drawing by whole bars and a price offset (dragging its body). */
export function shift(d: Drawing, bars: Timed[], dBars: number, dPrice: number): DrawingPoint[] {
  return d.points.map((p) => ({
    time: indexToTime(bars, Math.round(timeToIndex(bars, p.time)) + dBars),
    price: p.price + dPrice,
  }));
}

/** Keeps only well-formed drawings (for data read back from storage). */
export function validDrawings(v: unknown): Drawing[] {
  if (!Array.isArray(v)) return [];
  const kinds = ["hline", "trend", "rect"];
  const ok = (p: unknown): p is DrawingPoint =>
    typeof p === "object" &&
    p !== null &&
    Number.isFinite((p as DrawingPoint).time) &&
    Number.isFinite((p as DrawingPoint).price);
  return v.filter(
    (d): d is Drawing =>
      typeof d === "object" &&
      d !== null &&
      typeof d.id === "string" &&
      kinds.includes(d.kind) &&
      Array.isArray(d.points) &&
      d.points.length === (d.kind === "hline" ? 1 : 2) &&
      d.points.every(ok),
  );
}

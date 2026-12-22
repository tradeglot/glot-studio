// One `plot` series in its style (Glot draw.md §11.2): line, step, histogram, area, columns,
// circles, cross, and `hline` levels. Per-bar program colors, `offset`, `show_last`, `join`
// and `linewidth` apply to every style. Pure function of data, scales and theme.
import { resolveColor } from "./marks";
import type { ChartTheme } from "./theme";
import type { LineSeries } from "./types";

type Scale = (v: number) => number;

export interface SeriesScales {
  x: Scale;
  y: Scale;
  /** Visible bar range. */
  a: number;
  b: number;
  barWidth: number;
  /** Pane edges in pixels, for `hline` levels. */
  left: number;
  right: number;
}

export function drawSeries(
  ctx: CanvasRenderingContext2D,
  s: LineSeries,
  fallback: string,
  th: ChartTheme,
  sc: SeriesScales,
): void {
  if (s.hidden) return;
  const off = s.offset ?? 0;
  const n = s.values.length;
  const first = s.showLast ? Math.max(0, n - s.showLast) : 0;
  const lw = Math.max(1, s.linewidth ?? 1);
  // Bar index `i` on screen shows value `i - off`.
  const val = (i: number): number | null => {
    const k = i - off;
    if (k < first || k >= n) return null;
    const v = s.values[k];
    return v === null || v === undefined || !Number.isFinite(v) ? null : v;
  };
  const col = (i: number) => resolveColor(s.colors?.[i - off], th) ?? fallback;
  const { x, y, a, b } = sc;
  ctx.lineWidth = lw === 1 ? 1.5 : lw;
  switch (s.style ?? "line") {
    case "hline":
      return hline(ctx, s, val(b) ?? val(a), col(b), sc);
    case "histogram":
    case "columns": {
      const base = y(s.histbase ?? 0);
      const w = s.style === "columns" ? Math.max(1, sc.barWidth * 0.7) : Math.min(lw, sc.barWidth);
      for (let i = a; i <= b; i++) {
        const v = val(i);
        if (v === null) continue;
        ctx.fillStyle = col(i);
        const top = Math.min(base, y(v));
        ctx.fillRect(x(i) - w / 2, top, w, Math.max(1, Math.abs(base - y(v))));
      }
      break;
    }
    case "circles":
    case "cross":
      for (let i = a; i <= b; i++) {
        const v = val(i);
        if (v === null) continue;
        ctx.fillStyle = ctx.strokeStyle = col(i);
        ctx.beginPath();
        if (s.style === "circles") {
          ctx.arc(x(i), y(v), lw + 1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const r = lw + 3;
          ctx.lineWidth = Math.max(1, lw / 2 + 0.5);
          ctx.moveTo(x(i) - r, y(v));
          ctx.lineTo(x(i) + r, y(v));
          ctx.moveTo(x(i), y(v) - r);
          ctx.lineTo(x(i), y(v) + r);
          ctx.stroke();
        }
      }
      break;
    case "area":
      area(ctx, s, val, col, y(s.histbase ?? 0), sc);
      path(ctx, val, col, sc, false, s.join ?? true);
      break;
    default:
      path(ctx, val, col, sc, s.style === "step", s.join ?? true);
  }
  ctx.lineWidth = 1;
}

/** Line or step; the segment into bar `i` takes bar `i`'s color. With `join`, a gap of `na`
 * bars is bridged from the last value; without it the line breaks. */
function path(
  ctx: CanvasRenderingContext2D,
  val: (i: number) => number | null,
  col: (i: number) => string,
  sc: SeriesScales,
  step: boolean,
  join: boolean,
): void {
  const { x, y, a, b } = sc;
  let prev: number | null = null;
  // Start from the last value before the visible range so a joined line enters from the edge.
  for (let i = a - 1; i >= Math.max(0, a - 500); i--) {
    if (val(i) !== null) {
      prev = i;
      break;
    }
  }
  for (let i = a; i <= b; i++) {
    const v = val(i);
    if (v === null) {
      if (!join) prev = null;
      continue;
    }
    if (prev !== null) {
      const pv = val(prev)!;
      ctx.strokeStyle = col(i);
      ctx.beginPath();
      ctx.moveTo(x(prev), y(pv));
      if (step) ctx.lineTo(x(i), y(pv));
      ctx.lineTo(x(i), y(v));
      ctx.stroke();
    } else if (!join || i === b || val(i + 1) === null) {
      // A lone point still shows.
      ctx.fillStyle = col(i);
      ctx.fillRect(x(i) - 1, y(v) - 1, 2, 2);
    }
    prev = i;
  }
}

function area(
  ctx: CanvasRenderingContext2D,
  s: LineSeries,
  val: (i: number) => number | null,
  col: (i: number) => string,
  base: number,
  sc: SeriesScales,
): void {
  const { x, y, a, b } = sc;
  for (let i = Math.max(a, 1); i <= b; i++) {
    const p = val(i - 1);
    const q = val(i);
    if (p === null || q === null) continue;
    ctx.fillStyle = col(i);
    ctx.beginPath();
    ctx.moveTo(x(i - 1), base);
    ctx.lineTo(x(i - 1), y(p));
    ctx.lineTo(x(i), y(q));
    ctx.lineTo(x(i), base);
    ctx.closePath();
    ctx.fill();
  }
  void s;
}

function hline(
  ctx: CanvasRenderingContext2D,
  s: LineSeries,
  v: number | null,
  color: string,
  sc: SeriesScales,
): void {
  if (v === null) return;
  const lw = Math.max(1, s.linewidth ?? 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.setLineDash(dash(s.lineStyle ?? "dashed", lw));
  ctx.beginPath();
  const yy = Math.round(sc.y(v)) + 0.5;
  ctx.moveTo(sc.left, yy);
  ctx.lineTo(sc.right, yy);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
}

export function dash(style: string, w: number): number[] {
  if (style === "dotted") return [w, w * 2];
  if (style === "dashed") return [w * 4, w * 3];
  return [];
}

// Program drawing: program colors, `fill` areas (flat or gradient) and `plotshape`/`plotchar` marks
// (Glot draw.md §11). Pure functions of data, scales and theme.
import type { ChartTheme } from "./theme";
import type { FillSeries, LineSeries, ShapeSeries } from "./types";

type Scale = (v: number) => number;

/** A program color as a canvas color; theme names map to the brand tokens. */
export function resolveColor(c: string | null | undefined, th: ChartTheme): string | null {
  if (!c) return null;
  switch (c) {
    case "up":
      return th.up;
    case "down":
      return th.down;
    case "accent":
      return th.accent;
    case "neutral":
      return th.muted;
    // Pine chart.fg_color / chart.bg_color : follow the viewer's theme.
    case "text":
      return th.text;
    case "background":
      return th.bg;
    default:
      return c;
  }
}

/** Fills between two lines, one quad per bar step, colored by the later bar. */
export function drawFill(
  ctx: CanvasRenderingContext2D,
  f: FillSeries,
  lines: LineSeries[],
  th: ChartTheme,
  a: number,
  b: number,
  x: Scale,
  y: Scale,
): void {
  const la = lines.find((l) => l.name === f.a)?.values;
  const lb = lines.find((l) => l.name === f.b)?.values;
  if (!la || !lb) return;
  for (let i = Math.max(a, 1); i <= b; i++) {
    const v = [la[i - 1], la[i], lb[i], lb[i - 1]];
    const color = resolveColor(f.colors[i], th);
    if (!color || v.some((n) => n === null || n === undefined)) continue;
    const [a0, a1, b1, b0] = v as number[];
    ctx.fillStyle = gradientAt(ctx, f, i, th, y) ?? color;
    ctx.beginPath();
    ctx.moveTo(x(i - 1), y(a0!));
    ctx.lineTo(x(i), y(a1!));
    ctx.lineTo(x(i), y(b1!));
    ctx.lineTo(x(i - 1), y(b0!));
    ctx.closePath();
    ctx.fill();
  }
}

/** Gradient fill on bar `i`: `colors[i]` at the top value, `bottomColors[i]` at the bottom. */
function gradientAt(
  ctx: CanvasRenderingContext2D,
  f: FillSeries,
  i: number,
  th: ChartTheme,
  y: Scale,
): CanvasGradient | null {
  const g = f.gradient;
  if (!g) return null;
  const [t, bt] = [g.top[i], g.bottom[i]];
  const [ct, cb] = [resolveColor(f.colors[i], th), resolveColor(g.bottomColors[i], th)];
  if (t == null || bt == null || !ct || !cb || t === bt) return null;
  const grad = ctx.createLinearGradient(0, y(t), 0, y(bt));
  grad.addColorStop(0, ct);
  grad.addColorStop(1, cb);
  return grad;
}

/** Shape radius per `size` word. */
const RADIUS: Record<string, number> = { tiny: 3, small: 5, normal: 7, large: 10, huge: 14 };

/** Marks of one `plotshape` or `plotchar` on bars where it is true. Without bars (lower
 * pane) `above_bar` sits at the top and `below_bar` at the bottom. */
export function drawShapes(
  ctx: CanvasRenderingContext2D,
  s: ShapeSeries,
  bars: { high: number; low: number }[] | null,
  th: ChartTheme,
  a: number,
  b: number,
  x: Scale,
  y: Scale,
  paneTop: number,
  paneH: number,
): void {
  const r = RADIUS[s.size ?? "small"] ?? 5;
  const off = s.offset ?? 0;
  const below = s.at === "below_bar" || s.at === "bottom";
  for (let i = a; i <= b; i++) {
    if (!s.values[i - off]) continue;
    const bar = bars?.[i - off];
    const cx = x(i);
    const cy =
      s.at === "top" || (!bar && s.at !== "bottom" && s.at !== "below_bar")
        ? paneTop + 2 * r
        : s.at === "bottom" || !bar
          ? paneTop + paneH - 2 * r
          : below
            ? y(bar.low) + 2 * r + 2
            : y(bar.high) - 2 * r - 2;
    const color = resolveColor(s.colors?.[i - off], th) ?? th.accent;
    ctx.fillStyle = ctx.strokeStyle = color;
    if (s.char) {
      ctx.font = `${Math.round(r * 2.4)}px ${th.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.char, cx, cy);
    } else {
      shape(ctx, s.shape, cx, cy, r);
    }
    if (s.text) {
      ctx.fillStyle = resolveColor(s.textColor, th) ?? color;
      ctx.font = `11px ${th.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.text, cx, below ? cy + 2 * r + 6 : cy - 2 * r - 6);
    }
    ctx.textAlign = "start";
  }
}

function shape(ctx: CanvasRenderingContext2D, kind: string, cx: number, cy: number, r: number) {
  ctx.beginPath();
  switch (kind) {
    case "triangle_up":
    case "arrow_up":
    case "label_up":
      poly(ctx, [cx, cy - r, cx + r, cy + r, cx - r, cy + r]);
      break;
    case "triangle_down":
    case "arrow_down":
    case "label_down":
      poly(ctx, [cx, cy + r, cx + r, cy - r, cx - r, cy - r]);
      break;
    case "square":
      ctx.rect(cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6);
      break;
    case "diamond":
      poly(ctx, [cx, cy - r, cx + r, cy, cx, cy + r, cx - r, cy]);
      break;
    case "cross":
    case "x_cross": {
      const d = kind === "cross" ? 0 : Math.PI / 4;
      ctx.lineWidth = 2;
      for (const t of [d, d + Math.PI / 2]) {
        ctx.moveTo(cx - r * Math.cos(t), cy - r * Math.sin(t));
        ctx.lineTo(cx + r * Math.cos(t), cy + r * Math.sin(t));
      }
      ctx.stroke();
      ctx.lineWidth = 1;
      return;
    }
    case "flag":
      poly(ctx, [cx - r * 0.6, cy - r, cx + r, cy - r * 0.4, cx - r * 0.6, cy + r * 0.2]);
      break;
    default:
      ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2);
  }
  ctx.fill();
}

function poly(ctx: CanvasRenderingContext2D, pts: number[]) {
  ctx.moveTo(pts[0]!, pts[1]!);
  for (let k = 2; k < pts.length; k += 2) ctx.lineTo(pts[k]!, pts[k + 1]!);
  ctx.closePath();
}

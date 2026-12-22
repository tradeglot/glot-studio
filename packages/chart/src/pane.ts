// Program output in one pane (price pane or lower pane): `bgcolor` columns, fills, plot
// series in their styles, extra candles (`plotcandle`/`plotbar`) and shape marks. Pure
// function of data, scales and theme.
import { drawFill, drawShapes, resolveColor } from "./marks";
import { drawSeries, type SeriesScales } from "./styles";
import type { ChartTheme } from "./theme";
import type { BackgroundSeries, CandleSeries, FillSeries, LineSeries, ShapeSeries } from "./types";

export interface PaneItems {
  series: LineSeries[];
  fills: FillSeries[];
  shapes: ShapeSeries[];
  candles: CandleSeries[];
  backgrounds: BackgroundSeries[];
}

export interface PaneBox extends SeriesScales {
  top: number;
  height: number;
}

/** Values that set a pane's price range: visible series (with their bases), candles. */
export function paneValues(p: PaneItems, a: number, b: number): number[] {
  const out: number[] = [];
  const push = (v: number | null | undefined) => {
    if (v !== null && v !== undefined && Number.isFinite(v)) out.push(v);
  };
  for (const s of p.series) {
    if (s.hidden) continue;
    const off = s.offset ?? 0;
    for (let i = a; i <= b; i++) push(s.values[i - off]);
    if (["histogram", "columns", "area"].includes(s.style ?? "")) push(s.histbase ?? 0);
  }
  for (const c of p.candles)
    for (let i = a; i <= b; i++) {
      push(c.high[i]);
      push(c.low[i]);
    }
  return out;
}

/** Backgrounds go behind everything else of the pane (and behind the main candles). */
export function drawBackgrounds(
  ctx: CanvasRenderingContext2D,
  p: PaneItems,
  th: ChartTheme,
  box: PaneBox,
): void {
  for (const bg of p.backgrounds)
    for (let i = box.a; i <= box.b; i++) {
      const c = resolveColor(bg.colors[i], th);
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(box.x(i) - box.barWidth / 2, box.top, box.barWidth + 0.5, box.height);
    }
}

export function drawPane(
  ctx: CanvasRenderingContext2D,
  p: PaneItems,
  bars: { high: number; low: number }[] | null,
  th: ChartTheme,
  box: PaneBox,
): void {
  const { a, b, x, y } = box;
  for (const fl of p.fills) drawFill(ctx, fl, p.series, th, a, b, x, y);
  for (const c of p.candles) drawCandles(ctx, c, th, box);
  p.series.forEach((s, k) => drawSeries(ctx, s, th.series[k % th.series.length]!, th, box));
  for (const sh of p.shapes) drawShapes(ctx, sh, bars, th, a, b, x, y, box.top, box.height);
}

/** Extra candles or OHLC bars; body color per bar, theme blue/orange when none. */
function drawCandles(
  ctx: CanvasRenderingContext2D,
  c: CandleSeries,
  th: ChartTheme,
  box: PaneBox,
): void {
  const { a, b, x, y } = box;
  const bw = Math.max(1, box.barWidth * 0.7);
  for (let i = a; i <= b; i++) {
    const [o, h, l, cl] = [c.open[i], c.high[i], c.low[i], c.close[i]];
    if (o == null || h == null || l == null || cl == null) continue;
    const body = resolveColor(c.colors?.[i], th) ?? (cl >= o ? th.up : th.down);
    const cx = Math.round(x(i)) + 0.5;
    ctx.strokeStyle = resolveColor(c.wickColors?.[i], th) ?? body;
    ctx.beginPath();
    ctx.moveTo(cx, y(h));
    ctx.lineTo(cx, y(l));
    if (c.bars) {
      // OHLC bar: open tick left, close tick right.
      ctx.strokeStyle = body;
      ctx.moveTo(cx - bw / 2, y(o));
      ctx.lineTo(cx, y(o));
      ctx.moveTo(cx, y(cl));
      ctx.lineTo(cx + bw / 2, y(cl));
      ctx.stroke();
      continue;
    }
    ctx.stroke();
    const top = y(Math.max(o, cl));
    const hgt = Math.max(1, y(Math.min(o, cl)) - top);
    ctx.fillStyle = body;
    ctx.fillRect(cx - bw / 2, top, bw, hgt);
    const border = resolveColor(c.borderColors?.[i], th);
    if (border) {
      ctx.strokeStyle = border;
      ctx.strokeRect(cx - bw / 2, top, bw, hgt);
    }
  }
}

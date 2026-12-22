// A recording's plot columns as chart series (Glot draw.md §11; kinds and options from the
// engine's `launch` response): lines in their styles, `hline` levels, shapes and characters,
// fills (flat or gradient), extra candles and bars, backgrounds and bar colors. The shared
// target table is the engine's display coverage list.
import type {
  BackgroundSeries,
  CandleSeries,
  FillSeries,
  LineSeries,
  ShapeSeries,
  TradeMark,
} from "@glot-studio/chart";
import type { GlotReport } from "../backtest/report";
import type { RecordedPlot } from "./session";

export interface Drawn {
  series: LineSeries[];
  shapes: ShapeSeries[];
  fills: FillSeries[];
  candles: CandleSeries[];
  backgrounds: BackgroundSeries[];
  barColors: (string | null)[] | undefined;
}

/** Plots of one recording for the chart. With `overlay = false` everything goes to the lower
 * pane; with `overlay = true` a line far from price still goes there. */
export function drawing(
  plots: RecordedPlot[],
  bars: { low: number; high: number }[],
  overlay: boolean,
): Drawn {
  const lineLike = plots.filter((p) => p.kind === "line" || p.kind === "hline");
  const series = classify(lineLike, bars, overlay).map((s, k) => withOptions(s, lineLike[k]!));
  const pane = new Map(series.map((s) => [s.name, s.overlay]));
  const byName = new Map(plots.map((p) => [p.name, p]));
  const shapes = plots
    .filter((p) => p.kind === "shape")
    .map((p) => ({
      name: p.name,
      values: p.values.map((v) => v === 1),
      shape: p.shape ?? "circle",
      at: p.at ?? "above_bar",
      text: p.text,
      colors: p.colors,
      size: p.size,
      textColor: p.textColor ?? null,
      offset: p.offset ?? 0,
      char: p.char ?? null,
      overlay,
    }));
  const fills = plots
    .filter((p) => p.kind === "fill" && pane.has(p.a ?? "") && pane.get(p.a!) === pane.get(p.b!))
    .map((p) => {
      const stop = p.bottom ? byName.get(p.bottom) : undefined;
      const fill: FillSeries = { name: p.name, a: p.a!, b: p.b!, colors: p.colors };
      if (stop) fill.gradient = { top: p.values, bottom: stop.values, bottomColors: stop.colors };
      return fill;
    });
  return {
    series,
    shapes,
    fills,
    candles: candles(plots, overlay),
    backgrounds: plots
      .filter((p) => p.kind === "bgcolor")
      .map((p) => ({ colors: shift(p.colors, p.offset ?? 0), overlay })),
    barColors: barColors(plots),
  };
}

function withOptions(s: LineSeries, p: RecordedPlot): LineSeries {
  if (p.kind === "hline")
    return { ...s, style: "hline", lineStyle: p.style ?? "dashed", linewidth: p.linewidth ?? 1 };
  return {
    ...s,
    style: p.style ?? "line",
    linewidth: p.linewidth ?? 1,
    offset: p.offset ?? 0,
    histbase: p.histbase ?? 0,
    join: p.join ?? true,
    showLast: p.showLast ?? null,
    hidden: p.display === "none" || p.display === "data_window",
  };
}

/** Four `candle` columns per `plotcandle`/`plotbar` title become one candle series. */
function candles(plots: RecordedPlot[], overlay: boolean): CandleSeries[] {
  const groups = new Map<string, Partial<Record<string, RecordedPlot>>>();
  for (const p of plots) {
    if (p.kind !== "candle" || !p.group || !p.part) continue;
    const g = groups.get(p.group) ?? {};
    g[p.part] = p;
    groups.set(p.group, g);
  }
  const out: CandleSeries[] = [];
  for (const [name, g] of groups) {
    if (!g.open || !g.high || !g.low || !g.close) continue;
    out.push({
      name,
      open: g.open.values,
      high: g.high.values,
      low: g.low.values,
      close: g.close.values,
      colors: g.open.colors,
      wickColors: g.high.colors,
      borderColors: g.low.colors,
      bars: g.open.bars === true,
      overlay,
    });
  }
  return out;
}

/** `barcolor` calls merged per bar (a later call wins where it gives a color). */
function barColors(plots: RecordedPlot[]): (string | null)[] | undefined {
  const calls = plots.filter((p) => p.kind === "barcolor");
  if (!calls.length) return undefined;
  const out: (string | null)[] = new Array(calls[0]!.colors.length).fill(null);
  for (const p of calls) shift(p.colors, p.offset ?? 0).forEach((c, i) => c && (out[i] = c));
  return out;
}

function shift<T>(xs: (T | null)[], offset: number): (T | null)[] {
  if (!offset) return xs;
  return xs.map((_, i) => xs[i - offset] ?? null);
}

/** A plot goes on the price pane when the program says overlay and its values sit near price. */
export function classify(
  plots: { name: string; values: (number | null)[]; colors?: (string | null)[] }[],
  bars: { low: number; high: number }[],
  overlay: boolean,
): LineSeries[] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of bars) {
    lo = Math.min(lo, b.low);
    hi = Math.max(hi, b.high);
  }
  return plots.map((p) => {
    const vals = p.values.filter((v): v is number => v !== null).sort((a, b) => a - b);
    const median = vals[Math.floor(vals.length / 2)];
    const near = median !== undefined && median >= lo - (hi - lo) && median <= hi + (hi - lo);
    return { name: p.name, values: p.values, overlay: overlay && near, colors: p.colors };
  });
}

/** Backtest trades as chart marks. */
export function tradeMarks(r: GlotReport): TradeMark[] {
  return r.trades.map((tr) => ({
    side: tr.side,
    entryTime: tr.entry_time,
    entryPrice: Number(tr.entry_price),
    exitTime: tr.exit_time,
    exitPrice: Number(tr.exit_price),
  }));
}

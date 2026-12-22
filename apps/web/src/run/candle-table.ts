// Text of the candle data table (`ui/chart-side.ts`): times in UTC like the chart's axis, numbers
// in the international format, change against the previous close.
import { formatNumber, priceDecimals, signed, type Bar, type ChartData } from "@glot-studio/chart";

/** "2026-12-01 14:30" in UTC. */
export function barTime(time: number): string {
  return new Date(time).toISOString().slice(0, 16).replace("T", " ");
}

/** Sources without volume send none or zeros; the table then leaves the column out. */
export function hasVolume(bars: readonly Bar[]): boolean {
  return bars.some((b) => (b.volume ?? 0) > 0);
}

export function formatVolume(v: number | undefined): string {
  if (v === undefined) return "—";
  return formatNumber(v, v >= 1000 || Number.isInteger(v) ? 0 : 3);
}

export interface CandleRow {
  bar: number;
  time: string;
  open: string;
  high: string;
  low: string;
  close: string;
  /** Percent against the previous close; "—" for the first bar. */
  change: string;
  direction: "up" | "down" | "flat";
  volume: string;
}

export function candleRow(bars: readonly Bar[], i: number, decimals: number): CandleRow {
  const b = bars[i]!;
  const before = bars[i - 1]?.close;
  const pct = before ? ((b.close - before) / Math.abs(before)) * 100 : null;
  const p = (v: number) => formatNumber(v, decimals);
  return {
    bar: i,
    time: barTime(b.time),
    open: p(b.open),
    high: p(b.high),
    low: p(b.low),
    close: p(b.close),
    change: pct === null ? "—" : `${signed(pct, (v) => formatNumber(v, 2))}%`,
    direction: !pct ? "flat" : pct > 0 ? "up" : "down",
    volume: formatVolume(b.volume),
  };
}

/** The newest `limit` candles, newest first. */
export function candleRows(bars: readonly Bar[], limit: number): CandleRow[] {
  const decimals = priceDecimals([...bars]);
  const out: CandleRow[] = [];
  for (let i = bars.length - 1; i >= Math.max(0, bars.length - limit); i--)
    out.push(candleRow(bars, i, decimals));
  return out;
}

/** Every plotted value on a bar, hidden plots (`display = none`) included. */
export function plotValues(data: ChartData, bar: number): { name: string; value: string }[] {
  const decimals = Math.max(2, priceDecimals(data.bars));
  return data.series.map((s) => {
    const v = s.values[bar];
    return { name: s.name, value: v === null || v === undefined ? "—" : formatNumber(v, decimals) };
  });
}

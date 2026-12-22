// Bars and timeframes for the multi-timeframe grid (`ui/chart-grid.ts`). Pure functions.
import type { Bar } from "@glot-studio/chart";
import { TIMEFRAMES, TIMEFRAME_MS, barOpen, type Timeframe } from "@glot-studio/data-feed";
import type { GridCount } from "./chart-commands";

/** Timeframes of the extra charts until the person picks others: the usual step up from M5. */
export const DEFAULT_TIMEFRAMES: readonly Timeframe[] = ["M15", "H1", "H4"];

/** The smallest time between bars that follow each other: the timeframe of a price file. */
export function barStep(bars: readonly Bar[]): number {
  let step = Infinity;
  for (let i = 1; i < bars.length; i++) {
    const d = bars[i]!.time - bars[i - 1]!.time;
    if (d > 0 && d < step) step = d;
  }
  return step;
}

/** Candles of a price file joined into `tf` candles (open times in UTC, like the live feeds);
 * null when the file's own candles are longer than `tf` or do not fit into it. */
export function aggregateBars(bars: readonly Bar[], tf: Timeframe): Bar[] | null {
  const step = barStep(bars);
  if (Number.isFinite(step) && (step > TIMEFRAME_MS[tf] || TIMEFRAME_MS[tf] % step !== 0))
    return null;
  const out: Bar[] = [];
  for (const b of bars) {
    const time = barOpen(b.time, tf);
    const last = out[out.length - 1];
    if (last?.time !== time) {
      out.push({ ...b, time });
      continue;
    }
    last.high = Math.max(last.high, b.high);
    last.low = Math.min(last.low, b.low);
    last.close = b.close;
    if (b.volume !== undefined) last.volume = (last.volume ?? 0) + b.volume;
  }
  return out;
}

export function barsCsv(bars: readonly Bar[]): string {
  const rows = bars.map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume ?? 0].join(","));
  return ["time,open,high,low,close,volume", ...rows].join("\n");
}

/** The bar of `bars` open at `time`; null before the first bar or past the last one's end. */
export function barAtTime(bars: readonly Bar[], time: number): number | null {
  const n = bars.length;
  if (!n || time < bars[0]!.time) return null;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid]!.time <= time) lo = mid;
    else hi = mid - 1;
  }
  return lo === n - 1 && time >= bars[lo]!.time + barStep(bars) ? null : lo;
}

export interface GridChoice {
  count: GridCount;
  timeframes: Timeframe[];
}

const KEY = "glot-studio.chart.grid";

export function loadGrid(storage: Pick<Storage, "getItem"> = localStorage): GridChoice {
  const out: GridChoice = { count: 1, timeframes: [...DEFAULT_TIMEFRAMES] };
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? "{}") as Partial<GridChoice>;
    if (v.count === 2 || v.count === 4) out.count = v.count;
    if (Array.isArray(v.timeframes))
      out.timeframes = out.timeframes.map((tf, i) =>
        TIMEFRAMES.includes(v.timeframes![i]!) ? v.timeframes![i]! : tf,
      );
  } catch {
    // storage blocked or broken: one chart
  }
  return out;
}

export function saveGrid(g: GridChoice, storage: Pick<Storage, "setItem"> = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(g));
  } catch {
    // not remembered this time
  }
}

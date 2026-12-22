import type { Timeframe } from "./types";

const MIN = 60_000;

export const TIMEFRAME_MS: Record<Timeframe, number> = {
  M1: MIN,
  M5: 5 * MIN,
  M15: 15 * MIN,
  M30: 30 * MIN,
  H1: 60 * MIN,
  H4: 240 * MIN,
  D1: 1440 * MIN,
};

export const TIMEFRAMES = Object.keys(TIMEFRAME_MS) as Timeframe[];

/** Open time of the bar that contains `t` (intraday and D1 anchored at 00:00 UTC). */
export function barOpen(t: number, tf: Timeframe): number {
  const ms = TIMEFRAME_MS[tf];
  return Math.floor(t / ms) * ms;
}

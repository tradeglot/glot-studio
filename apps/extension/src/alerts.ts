// Alert rules without any browser API: when a price level or a Glot signal counts as reached.
import { TIMEFRAME_MS, type FeedBar, type Timeframe } from "@glot-studio/data-feed";
import type { RecordedPlot } from "@glot-studio/run";
import type { Market } from "./market";

interface AlertBase {
  id: string;
  market: Market;
  on: boolean;
  /** When the alert was last switched on (ms UTC); earlier prices never fire it. */
  since: number;
  /** When it last fired. */
  firedAt: number | null;
  /** The last check failed for this reason; cleared by the next good one. */
  problem: string | null;
}

export interface PriceAlert extends AlertBase {
  kind: "price";
  level: number;
  /** The side of the price the level was on when the alert was set. */
  side: "above" | "below";
}

export interface SignalAlert extends AlertBase {
  kind: "signal";
  timeframe: Timeframe;
  /** The indicator's title and its code when the alert was set. */
  title: string;
  source: string;
  /** Name of the plotshape or alertcondition. */
  signal: string;
  /** Open time of the last closed bar looked at; null before the first check. */
  lastBar: number | null;
}

export type Alert = PriceAlert | SignalAlert;

const MINUTE = TIMEFRAME_MS.M1;
/** The price sources answer at most this many one-minute bars at once. */
export const MAX_MINUTES = 1000;

/** One-minute bars needed to cover the time since `from`, the running bar included. */
export function minutesBack(from: number, now: number): number {
  return Math.min(MAX_MINUTES, Math.max(2, Math.ceil((now - from) / MINUTE) + 1));
}

/** The first bar that reached the level, or null. In the minute the alert was set, only the close
 * counts: that bar's high and low may be older than the alert. */
export function levelReached(a: PriceAlert, bars: readonly FeedBar[]): FeedBar | null {
  const hit = (b: FeedBar): boolean => {
    if (b.time + MINUTE <= a.since) return false;
    const whole = b.time >= a.since;
    return a.side === "above"
      ? Number(whole ? b.high : b.close) >= a.level
      : Number(whole ? b.low : b.close) <= a.level;
  };
  return bars.find(hit) ?? null;
}

/** Bars whose time is over; a running bar can still change its mind. */
export function closedBars(bars: readonly FeedBar[], tf: Timeframe, now: number): FeedBar[] {
  return bars.filter((b) => b.time + TIMEFRAME_MS[tf] <= now);
}

/** True when no bar has closed since the last look, so there is nothing to compute. */
export function nothingNew(a: SignalAlert, now: number): boolean {
  if (a.lastBar === null) return false;
  return now < a.lastBar + 2 * TIMEFRAME_MS[a.timeframe];
}

/** The named signals a program can give: its shape marks and its alert conditions. */
export function signalPlots(plots: readonly RecordedPlot[]): RecordedPlot[] {
  return plots.filter((p) => p.kind === "shape" || p.kind === "alert");
}

export function signalOn(plots: readonly RecordedPlot[], signal: string, bar: number): boolean {
  return signalPlots(plots).some((p) => p.name === signal && p.values[bar] === 1);
}

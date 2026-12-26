// Pure helpers for the ticket's one-press levels: a stop a number of ATRs from the entry, a target
// a number of times the risk away, and the risk choices the person's own rule allows.
import type { Side } from "@glot-studio/paper";

/** Stop distances offered, in ATRs of the chart's timeframe. */
export const STOP_ATRS = [1, 1.5, 2] as const;
/** The stop used when a risk or target is pressed before there is one. */
export const DEFAULT_ATR = 1.5;
/** Targets offered, in multiples of the distance to the stop. */
export const TARGET_RS = [1, 2, 3] as const;
export const ATR_BARS = 14;

export interface Range {
  high: number;
  low: number;
  close: number;
}

/** Average true range of the last `n` bars (simple mean), or null with too few bars. */
export function atrOf(bars: readonly Range[], n = ATR_BARS): number | null {
  if (bars.length < n + 1) return null;
  let sum = 0;
  for (let i = bars.length - n; i < bars.length; i++) {
    const b = bars[i]!;
    const prev = bars[i - 1]!.close;
    sum += Math.max(b.high, prev) - Math.min(b.low, prev);
  }
  const atr = sum / n;
  return Number.isFinite(atr) && atr > 0 ? atr : null;
}

const at = (x: number, scale: number) => Number(x.toFixed(Math.max(0, scale)));

/** Stop `distance` on the loss side of `entry`; null when it would not be a price or not differ. */
export function stopAt(side: Side, entry: number, distance: number, scale: number): number | null {
  const p = at(entry + (side === "BUY" ? -distance : distance), scale);
  return p > 0 && p !== at(entry, scale) ? p : null;
}

/**
 * Suggested price of a limit or stop order: one ATR from the market (0.1% without candles), on the
 * side where the order can wait. Limit: buy below, sell above. Stop: buy above, sell below.
 */
export function pendingAt(
  side: Side,
  type: "limit" | "stop",
  now: number,
  atr: number | null,
  scale: number,
): number | null {
  const below = (side === "BUY") === (type === "limit");
  const p = at(now + (atr ?? now * 0.001) * (below ? -1 : 1), scale);
  return p > 0 && p !== at(now, scale) ? p : null;
}

/** Target `r` times the stop distance on the profit side; null when the stop is on the wrong side. */
export function targetAt(
  side: Side,
  entry: number,
  sl: number,
  r: number,
  scale: number,
): number | null {
  const risk = side === "BUY" ? entry - sl : sl - entry;
  if (risk <= 0) return null;
  const p = at(entry + (side === "BUY" ? risk : -risk) * r, scale);
  return p > 0 ? p : null;
}

/** Risk choices: a quarter, half and all of the most the money rules allow per order. */
export function riskChoices(maxRiskPct: number): number[] {
  const all = [maxRiskPct / 4, maxRiskPct / 2, maxRiskPct].map((x) => Math.floor(x * 100) / 100);
  return [...new Set(all)].filter((x) => x > 0);
}

/** Reward for one unit of risk, or null when either is missing. */
export function rewardRatio(loss: number | null, gain: number | null): number | null {
  if (loss === null || gain === null || loss >= 0 || gain <= 0) return null;
  return gain / -loss;
}

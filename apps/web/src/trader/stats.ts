// Portfolio numbers: profit
// or loss over a period from the daily equity points, drawdown, results by who decided, open
// risk. Pure: the views pass the account's data and the time.
import {
  unitsPerLot,
  type Closed,
  type EquityDay,
  type Position,
  type Source,
} from "@glot-studio/paper";

const DAY = 86_400_000;
const round2 = (n: number): number => Math.round(n * 100) / 100;
export const dayKey = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export interface CurvePoint {
  /** UTC date, or "now" for the last point. */
  day: string;
  equity: number;
}

/** Daily points of the last `span` days (today included), then the equity now. */
export function equityCurve(
  days: readonly EquityDay[],
  equity: number,
  now: number,
  span: number,
): CurvePoint[] {
  const from = dayKey(now - (span - 1) * DAY);
  return [...days.filter((d) => d.day >= from), { day: "now", equity }];
}

export interface Change {
  amount: number;
  /** Percent of the starting equity (1 = 1%); 0 when it started at 0. */
  pct: number;
}

/** Change from `start` to `end`. */
export function change(start: number, end: number): Change {
  const amount = round2(end - start);
  return { amount, pct: start > 0 ? round2((amount / start) * 100) : 0 };
}

/** Change over the last `span` days: from the first point inside the period to now. */
export function periodChange(
  days: readonly EquityDay[],
  equity: number,
  now: number,
  span: number,
): Change {
  const first = equityCurve(days, equity, now, span)[0]!;
  return change(first.equity, equity);
}

/** Largest fall from a running peak, as a positive percent (3.1 = 3.1%). */
export function maxDrawdownPct(values: readonly number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    if (peak > 0) worst = Math.max(worst, ((peak - v) / peak) * 100);
  }
  return round2(worst);
}

export type Decider = "me" | "partner" | "bot";
export const DECIDERS: readonly Decider[] = ["me", "partner", "bot"];

/** Who decided: the assistant only fills the ticket the person sends, so it counts as "me". */
export const deciderOf = (s: Source): Decider => (s === "partner" || s === "bot" ? s : "me");

/** Closed profit or loss of the last `span` days by who decided. */
export function byDecider(
  history: readonly Closed[],
  now: number,
  span: number,
): Record<Decider, number> {
  const from = now - span * DAY;
  const out: Record<Decider, number> = { me: 0, partner: 0, bot: 0 };
  for (const c of history) if (c.closedAt >= from) out[deciderOf(c.source)] += c.pnl;
  for (const k of DECIDERS) out[k] = round2(out[k]);
  return out;
}

/** Closed trades of the UTC day of `now`. */
export function closedToday(history: readonly Closed[], now: number): Closed[] {
  const today = dayKey(now);
  return history.filter((c) => dayKey(c.closedAt) === today);
}

export interface OpenRisk {
  /** Money lost if every stop is hit, as a percent of equity. */
  pct: number;
  /** Open positions without a stop (their risk is unknown). */
  noStop: number;
}

export function openRisk(positions: readonly Position[], equity: number): OpenRisk {
  let money = 0;
  let noStop = 0;
  for (const p of positions) {
    const units = unitsPerLot(p.symbol);
    if (p.sl === null || units === null) noStop++;
    else money += Math.max(0, (p.entry - p.sl) * (p.side === "BUY" ? 1 : -1)) * p.lots * units;
  }
  return { pct: equity > 0 ? round2((money / equity) * 100) : 0, noStop };
}

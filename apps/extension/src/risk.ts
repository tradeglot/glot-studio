// Position size from the risk a person accepts. Sizes are rounded down, so the loss at the stop
// is never above the amount asked for (fees, spread and slippage come on top). Lens shows numbers
// to copy; it never sends an order or fills in a form.
import { unitsPerLot } from "@glot-studio/paper";
import type { Pair } from "./pair";

export interface RiskInput {
  /** Account size in USD. */
  balance: number;
  riskPct: number;
  entry: number;
  stop: number;
  /** Take profit; null when left empty. */
  target: number | null;
  pair: Pair;
  /** Worth of one unit of the quote currency in USD, for pairs Lens cannot convert itself. */
  quoteUsd: number | null;
}

export type RiskProblem =
  "balance" | "riskPct" | "entry" | "stop" | "stopEqual" | "quoteUsd" | "tooSmall";

export interface RiskResult {
  side: "buy" | "sell";
  /** The amount asked for, USD. */
  budget: number;
  units: number;
  /** Lots for metals and forex; null where size is counted in units. */
  lots: number | null;
  /** What the rounded size loses at the stop, USD. */
  loss: number;
  /** Position value, USD. */
  value: number;
  /** Position value divided by the balance. */
  leverage: number;
  /** Reward for one unit of risk; null without a target or with one on the wrong side. */
  reward: number | null;
  targetWrongSide: boolean;
}

const DOLLARS = ["USD", "USDT", "USDC", "FDUSD", "TUSD"];
const LOT_STEP = 0.01;

/** USD worth of one quote unit: 1 for dollars, from the entry for USD/JPY, else asked for. */
export function quoteWorth(pair: Pair, entry: number, asked: number | null): number | null {
  if (!pair.quote || DOLLARS.includes(pair.quote)) return 1;
  if (pair.base === "USD") return entry > 0 ? 1 / entry : null;
  return asked !== null && asked > 0 ? asked : null;
}

export const needsQuoteUsd = (pair: Pair): boolean => quoteWorth(pair, 1, null) === null;

/** Largest multiple of `step` not above `x`; the small slack absorbs binary fractions. */
function floorTo(x: number, step: number): number {
  const digits = Math.max(0, Math.round(-Math.log10(step)));
  return Number((Math.floor(x / step + 1e-9) * step).toFixed(digits));
}

const positive = (x: number): boolean => Number.isFinite(x) && x > 0;

export function sizePosition(i: RiskInput): RiskResult | RiskProblem {
  if (!positive(i.balance)) return "balance";
  if (!positive(i.riskPct) || i.riskPct > 100) return "riskPct";
  if (!positive(i.entry)) return "entry";
  if (!positive(i.stop)) return "stop";
  const distance = Math.abs(i.entry - i.stop);
  if (distance === 0) return "stopEqual";
  const worth = quoteWorth(i.pair, i.entry, i.quoteUsd);
  if (worth === null) return "quoteUsd";

  const side = i.stop < i.entry ? "buy" : "sell";
  const budget = (i.balance * i.riskPct) / 100;
  const raw = budget / (distance * worth);
  const perLot = unitsPerLot(i.pair.base + i.pair.quote);
  const inLots = perLot !== null && perLot > 1;
  const lots = inLots ? floorTo(raw / perLot, LOT_STEP) : null;
  const units = lots !== null ? lots * perLot! : floorTo(raw, i.pair.quote ? 1e-6 : 0.01);
  if (units <= 0) return "tooSmall";

  const gain = i.target === null ? 0 : side === "buy" ? i.target - i.entry : i.entry - i.target;
  const value = units * i.entry * worth;
  return {
    side,
    budget,
    units,
    lots,
    loss: units * distance * worth,
    value,
    leverage: value / i.balance,
    reward: gain > 0 ? gain / distance : null,
    targetWrongSide: i.target !== null && gain <= 0,
  };
}

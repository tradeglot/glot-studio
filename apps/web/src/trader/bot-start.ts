// What the start card suggests: three sizes a beginner can pick by one amount in dollars (how far the
// paper account may fall from its highest equity before the bot opens no more orders), each kept
// within the money rules, and the session form's values behind the choice. Pure: no DOM, no network.
import type { FormValues, Level } from "./auto-sessions";
import { RENEW_DAYS, type Caps } from "./mandates";

export const SIZES = ["low", "mid", "high"] as const;
export type Size = (typeof SIZES)[number];

export interface SizeLimits {
  riskPct: number;
  dailyLossPct: number;
  pauseDrawdownPct: number;
  maxPositions: number;
}

const BASE: Record<Size, SizeLimits> = {
  low: { riskPct: 0.25, dailyLossPct: 1, pauseDrawdownPct: 3, maxPositions: 1 },
  mid: { riskPct: 0.5, dailyLossPct: 2, pauseDrawdownPct: 6, maxPositions: 2 },
  high: { riskPct: 1, dailyLossPct: 3, pauseDrawdownPct: 8, maxPositions: 3 },
};

/** The paper account now: equity and the highest equity it had. */
export interface Funds {
  equity: number;
  peak: number;
}

/** A size's limits, never above the person's money rules. */
export function sizeLimits(size: Size, caps: Caps): SizeLimits {
  const b = BASE[size];
  return {
    riskPct: Math.min(b.riskPct, caps.maxRiskPct),
    dailyLossPct: Math.min(b.dailyLossPct, caps.dailyLossPct),
    pauseDrawdownPct: Math.min(b.pauseDrawdownPct, caps.pauseDrawdownPct),
    maxPositions: Math.min(b.maxPositions, caps.maxOpen),
  };
}

export interface Amount {
  size: Size;
  usd: number;
  /** The account is already that far below its highest equity: the bot could open nothing. */
  past: boolean;
}

/** The amounts to offer: one per different stop. */
export function amounts(caps: Caps, funds: Funds): Amount[] {
  const top = Math.max(funds.peak, funds.equity);
  const out: Amount[] = [];
  for (const size of SIZES) {
    const usd = (top * sizeLimits(size, caps).pauseDrawdownPct) / 100;
    if (out.some((a) => a.usd === usd)) continue;
    out.push({ size, usd, past: top - funds.equity >= usd - 1e-9 });
  }
  return out;
}

/** The person's pick while it can still open orders, else the smallest amount that can; null: none can. */
export function pickSize(list: Amount[], want: Size): Size | null {
  const ok = list.filter((a) => !a.past);
  return (ok.find((a) => a.size === want) ?? ok[0])?.size ?? null;
}

/** The sample bot on gold with a size's limits, as the session form's values. */
export function starterForm(name: string, size: Size, level: Level, caps: Caps): FormValues {
  const l = sizeLimits(size, caps);
  return {
    name,
    symbol: "XAUUSD",
    timeframe: "M15",
    strategy: "rule",
    fast: "9",
    slow: "21",
    source: "",
    riskPct: String(l.riskPct),
    maxPositions: String(l.maxPositions),
    stopPct: "0.5",
    targetPct: "1",
    dailyLossPct: String(l.dailyLossPct),
    pauseDrawdownPct: String(l.pauseDrawdownPct),
    days: RENEW_DAYS,
    level,
  };
}

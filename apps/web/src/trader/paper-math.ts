// Pure helpers for the paper ticket, positions and session: symbol names, number parsing and
// formatting, the lots/risk link, and a throttle. No DOM, no storage, no clock of their own.
import { formatDecimal } from "../backtest/format";

/**
 * Paper symbol of a live market: `TG:CR:BTCUSDT` → `BTCUSDT`, `XBT/USD` → `XBTUSD`. Kraken's pairs
 * carry its name (`BTCUSD.KRAKEN`), so a position is never priced by the TradeGlot pair of the same
 * name. Binance and TradeGlot keep the plain name, as in the phone app.
 */
export function paperSymbolOf(query: string, source?: string): string {
  const pair = query
    .replace(/^TG:[A-Z]+:/, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  return source === "kraken" ? `${pair}.KRAKEN` : pair;
}

/** A number typed by a person: "4,116.40", " 0.02 ", "−20" (U+2212). Empty or not a number: null. */
export function parseNum(text: string): number | null {
  const s = text
    .trim()
    .replace(/,/g, "")
    .replace(/\u2212/g, "-");
  if (s === "" || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Lots rounded down to 0.01, never below 0.01. */
export function roundLots(lots: number): number {
  const n = Math.floor(lots * 100 + 1e-9) / 100;
  return Math.max(0.01, n);
}

/** Percent of equity lost if the stop is hit (1 = 1%), or null when unknown. */
export function riskPctFor(
  entry: number | null,
  sl: number | null,
  lots: number | null,
  units: number | null,
  equity: number,
): number | null {
  if (entry === null || sl === null || lots === null || units === null || equity <= 0) return null;
  return (Math.abs(entry - sl) * lots * units * 100) / equity;
}

/** Lots that put `riskPct` of equity at risk between entry and stop (rounded down), or null. */
export function lotsForRisk(
  riskPct: number | null,
  entry: number | null,
  sl: number | null,
  units: number | null,
  equity: number,
): number | null {
  if (riskPct === null || entry === null || sl === null || units === null || riskPct <= 0)
    return null;
  const perLot = Math.abs(entry - sl) * units;
  if (perLot <= 0) return null;
  return roundLots((equity * riskPct) / 100 / perLot);
}

/** Money moved by a price change of `to - from` on `lots` of a side (BUY up is a gain). */
export function moneyAt(
  side: "BUY" | "SELL",
  from: number | null,
  to: number | null,
  lots: number | null,
  units: number | null,
): number | null {
  if (from === null || to === null || lots === null || units === null) return null;
  return (to - from) * (side === "BUY" ? 1 : -1) * lots * units;
}

/** Price at the market's decimals: 4116.4 at 2 → "4,116.40". */
export function fmtPrice(p: number | null | undefined, scale: number): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "–";
  return formatDecimal(p.toFixed(Math.max(0, scale)), 0);
}

/** Money with two decimals; `signed` adds "+" to gains (losses carry U+2212). */
export function fmtMoney(x: number | null | undefined, signed = false): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "–";
  const r = Math.round(x * 100) / 100;
  const body = formatDecimal(Math.abs(r).toFixed(2), 2);
  if (r < 0) return "\u2212" + body;
  return (signed && r > 0 ? "+" : "") + body;
}

/** Lots as typed in the ticket: 0.02 → "0.02". */
export function fmtLots(lots: number): string {
  return formatDecimal(lots.toFixed(2), 2);
}

/** Price difference with its sign: −20.8, +23.2 (at the market's decimals). */
export function fmtDistance(d: number | null, scale: number): string {
  if (d === null || !Number.isFinite(d)) return "";
  const body = fmtPrice(Math.abs(d), scale);
  return (d < 0 ? "\u2212" : "+") + body;
}

/**
 * Calls `fn` at most once per `ms`: the first call runs at once, later calls inside the window
 * run once at its end. `now` and `later` are injectable for tests.
 */
export function throttle(
  fn: () => void,
  ms: number,
  now: () => number = () => performance.now(),
  later: (f: () => void, ms: number) => unknown = setTimeout,
): () => void {
  let last = -Infinity;
  let queued = false;
  const run = () => {
    queued = false;
    last = now();
    fn();
  };
  return () => {
    const wait = last + ms - now();
    if (wait <= 0) run();
    else if (!queued) {
      queued = true;
      later(run, wait);
    }
  };
}

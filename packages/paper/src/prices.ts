// Small number helpers shared by the account: prices a position closes at, profit or loss, and
// the words of the English journal records.
import { unitsPerLot } from "./contracts";
import type { Pending, Position, Quote, Side } from "./types";

export const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
export const round2 = (x: number): number => Math.round(x * 100) / 100;
export const dir = (side: Side): number => (side === "BUY" ? 1 : -1);
export const word = (side: Side): string => (side === "BUY" ? "Buy" : "Sell");
export const money = (x: number): string =>
  x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pick = (o: Pending) => ({
  symbol: o.symbol,
  side: o.side,
  lots: o.lots,
  price: o.price,
});
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Price a position closes at: BUY sells at bid, SELL buys at ask, else the last price. */
export function exitPrice(side: Side, quote: Quote | undefined): number | null {
  if (!quote) return null;
  const p = side === "BUY" ? quote.bid : quote.ask;
  if (isNum(p)) return p;
  return isNum(quote.last) ? quote.last : null;
}

/** Profit or loss of a position at a price, in account currency. */
export function pnlAt(p: Pick<Position, "symbol" | "side" | "lots" | "entry">, price: number) {
  return (price - p.entry) * dir(p.side) * p.lots * (unitsPerLot(p.symbol) ?? 0);
}

// Shapes of the paper account. Prices and money are numbers inside this package;
// the UI turns them into decimal strings at its edge.

export type Side = "BUY" | "SELL";
export type OrderType = "market" | "limit" | "stop";
export type PendingType = Exclude<OrderType, "market">;
/** Who made the draft. Every source passes the same gate. */
export type Source = "me" | "assistant" | "partner" | "bot";
/** Authority level of an AI source; a person's own draft carries none. */
export type Level = "A0" | "A1" | "A2" | "A3";

/** An order draft before the gate. `price` is required for limit and stop orders. */
export interface Draft {
  symbol: string;
  side: Side;
  type: OrderType;
  lots: number;
  price?: number;
  sl?: number;
  tp?: number;
  source: Source;
  level?: Level;
}

/** "quote" when filled at bid or ask; "reference" when only a last price existed. */
export type FillBasis = "quote" | "reference";

export interface Position {
  id: number;
  symbol: string;
  side: Side;
  lots: number;
  entry: number;
  sl: number | null;
  tp: number | null;
  source: Source;
  openedAt: number;
  basis: FillBasis;
}

export interface Pending {
  id: number;
  symbol: string;
  side: Side;
  type: PendingType;
  lots: number;
  price: number;
  sl: number | null;
  tp: number | null;
  source: Source;
  placedAt: number;
}

export type CloseReason = "manual" | "partial" | "closeAll" | "stop" | "target";

export interface Closed extends Position {
  exit: number;
  pnl: number;
  closedAt: number;
  reason: CloseReason;
}

export type JournalKind =
  "fill" | "pending" | "blocked" | "close" | "modify" | "cancel" | "rules" | "reset";

/**
 * One journal line. `ref` is the order or position id it is about, or null. The optional facts
 * (side, lots, price, pnl, and `block`, the first failing gate line of a blocked draft) let a
 * view show columns without reading the English `text`.
 */
export interface JournalEntry {
  id: number;
  at: number;
  kind: JournalKind;
  source: Source;
  text: string;
  symbol?: string;
  ref: number | null;
  side?: Side;
  lots?: number;
  price?: number;
  pnl?: number;
  block?: string;
}

/** The person's money rules. */
export interface Rules {
  maxRiskPct: number;
  requireStop: boolean;
  maxLots: number;
  dailyLossPct: number;
  maxOpen: number;
  /** New orders pause once equity is this % below its peak. */
  pauseDrawdownPct: number;
}

/** Equity at the first quote of a trading day (`day` is the date, e.g. "2026-12-18"). */
export interface EquityDay {
  day: string;
  equity: number;
}

export interface Quote {
  bid: number | null;
  ask: number | null;
  last: number | null;
  at: number;
}

export const START_BALANCE = 10_000;

export const DEFAULT_RULES: Readonly<Rules> = Object.freeze({
  maxRiskPct: 1,
  requireStop: true,
  maxLots: 1,
  dailyLossPct: 3,
  maxOpen: 3,
  pauseDrawdownPct: 8,
});

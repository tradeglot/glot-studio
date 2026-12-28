// The one risk gate. Every order draft passes here, whatever made it. Pure: no storage, no clock.
// Lines carry a key, a reason code and numbers; the UI writes the words (i18n `trader.gate.*`).

import { unitsPerLot } from "./contracts";
import type { Draft, Pending, Position, Quote, Rules, Side } from "./types";

export type GateKey =
  "risk" | "stop" | "dayLoss" | "drawdown" | "lots" | "openCount" | "target" | "pendingPrice";

/** Order of the lines in every result. */
export const GATE_KEYS: readonly GateKey[] = [
  "risk",
  "stop",
  "dayLoss",
  "drawdown",
  "lots",
  "openCount",
  "target",
  "pendingPrice",
];

/**
 * Why a line passed or failed. `ok` passes; the rest explain:
 * viewOnly (symbol cannot trade on paper), noPrice, noStop (risk unknown), overCap, missing,
 * wrongSide, reached, paused, notPositive, overMax, atMax, notSet, market, badPrice.
 * free: over a money rule, let through because the person's own orders are free of them.
 */
export type GateReason =
  | "ok"
  | "viewOnly"
  | "noPrice"
  | "noStop"
  | "overCap"
  | "missing"
  | "wrongSide"
  | "reached"
  | "paused"
  | "notPositive"
  | "overMax"
  | "atMax"
  | "notSet"
  | "market"
  | "badPrice"
  | "free";

export interface GateLine {
  key: GateKey;
  ok: boolean;
  reason: GateReason;
  /** Numbers the UI puts in the sentence (amounts in account currency, percents as 1 = 1%). */
  values: Record<string, number>;
}

export interface GateContext {
  rules: Rules;
  equity: number;
  dayStartEquity: number;
  /** Highest equity the account has seen; without it the drawdown rule is not checked. */
  peakEquity?: number;
  /** Open positions; pending orders count toward `maxOpen` too. */
  open: readonly Position[];
  pending?: readonly Pending[];
  /** Latest quote of the draft's symbol, if any. */
  quote: Quote | null;
  /** The person's choice: orders they send by hand follow no money rule. Never frees a bot or the assistant. */
  free?: boolean;
}

export interface GateResult {
  ok: boolean;
  lines: GateLine[];
  /** Money lost if the stop is hit; null when unknown (no stop, no price or view-only symbol). */
  riskAmount: number | null;
  riskPct: number | null;
  /** Price the draft would enter at, or null. */
  entry: number | null;
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Price a market order fills at: BUY at ask, SELL at bid, else the last price. */
export function marketEntry(side: Side, quote: Quote | null): number | null {
  if (!quote) return null;
  const sidePrice = side === "BUY" ? quote.ask : quote.bid;
  if (isNum(sidePrice)) return sidePrice;
  return isNum(quote.last) ? quote.last : null;
}

/** Middle of bid and ask, else the last price. */
export function referencePrice(quote: Quote | null): number | null {
  if (!quote) return null;
  if (isNum(quote.bid) && isNum(quote.ask)) return (quote.bid + quote.ask) / 2;
  return isNum(quote.last) ? quote.last : null;
}

/** True when `level` lies on the loss side of `entry` for this side (where a stop belongs). */
export function onLossSide(side: Side, entry: number, level: number): boolean {
  return side === "BUY" ? level < entry : level > entry;
}

function line(key: GateKey, ok: boolean, reason: GateReason, values = {}): GateLine {
  return { key, ok, reason, values };
}

function draftEntry(draft: Draft, quote: Quote | null): number | null {
  if (draft.type === "market") return marketEntry(draft.side, quote);
  return isNum(draft.price) && draft.price > 0 ? draft.price : null;
}

function riskLine(draft: Draft, ctx: GateContext, entry: number | null) {
  const units = unitsPerLot(draft.symbol);
  const { maxRiskPct, requireStop } = ctx.rules;
  const capAmount = round2((ctx.equity * maxRiskPct) / 100);
  if (units === null) return { line: line("risk", false, "viewOnly"), amount: null };
  if (entry === null) return { line: line("risk", false, "noPrice"), amount: null };
  if (!isNum(draft.sl)) {
    return { line: line("risk", !requireStop, "noStop", { maxRiskPct, capAmount }), amount: null };
  }
  const amount = round2(Math.abs(entry - draft.sl) * draft.lots * units);
  const riskPct = ctx.equity > 0 ? round2((amount / ctx.equity) * 100) : Infinity;
  const ok = amount <= capAmount;
  const values = { riskAmount: amount, riskPct, maxRiskPct, capAmount };
  return { line: line("risk", ok, ok ? "ok" : "overCap", values), amount };
}

function stopLine(draft: Draft, rules: Rules, entry: number | null): GateLine {
  if (!isNum(draft.sl))
    return line("stop", !rules.requireStop, rules.requireStop ? "missing" : "notSet");
  if (entry === null) return line("stop", false, "noPrice", { sl: draft.sl });
  const ok = onLossSide(draft.side, entry, draft.sl);
  return line("stop", ok, ok ? "ok" : "wrongSide", { sl: draft.sl, entry });
}

function dayLossLine(ctx: GateContext): GateLine {
  const { dailyLossPct } = ctx.rules;
  const lossAmount = round2(Math.max(0, ctx.dayStartEquity - ctx.equity));
  const lossPct = ctx.dayStartEquity > 0 ? round2((lossAmount / ctx.dayStartEquity) * 100) : 0;
  const ok = ctx.equity >= ctx.dayStartEquity * (1 - dailyLossPct / 100);
  return line("dayLoss", ok, ok ? "ok" : "reached", { lossAmount, lossPct, dailyLossPct });
}

/** New orders pause once equity is `pauseDrawdownPct` below its peak. */
function drawdownLine(ctx: GateContext): GateLine {
  const limit = ctx.rules.pauseDrawdownPct;
  const peak = ctx.peakEquity;
  if (!isNum(peak) || peak <= 0 || !isNum(limit)) return line("drawdown", true, "notSet");
  const ddPct = round2((Math.max(0, peak - ctx.equity) / peak) * 100);
  const ok = ddPct < limit - 1e-9;
  return line("drawdown", ok, ok ? "ok" : "paused", { ddPct, pauseDrawdownPct: limit });
}

function lotsLine(draft: Draft, rules: Rules): GateLine {
  const values = { lots: draft.lots, maxLots: rules.maxLots };
  if (!isNum(draft.lots) || draft.lots <= 0) return line("lots", false, "notPositive", values);
  if (draft.lots > rules.maxLots) return line("lots", false, "overMax", values);
  return line("lots", true, "ok", values);
}

function openCountLine(ctx: GateContext): GateLine {
  const open = ctx.open.length + (ctx.pending?.length ?? 0);
  const ok = open < ctx.rules.maxOpen;
  return line("openCount", ok, ok ? "ok" : "atMax", { open, maxOpen: ctx.rules.maxOpen });
}

/** A target must lie on the profit side of the entry. */
export function targetLine(side: Side, tp: number | undefined | null, entry: number | null) {
  if (!isNum(tp)) return line("target", true, "notSet");
  if (entry === null) return line("target", false, "noPrice", { tp });
  const ok = side === "BUY" ? tp > entry : tp < entry;
  return line("target", ok, ok ? "ok" : "wrongSide", { tp, entry });
}

function pendingPriceLine(draft: Draft, quote: Quote | null): GateLine {
  if (draft.type === "market") return line("pendingPrice", true, "market");
  if (!isNum(draft.price) || draft.price <= 0) return line("pendingPrice", false, "badPrice");
  const now = referencePrice(quote);
  if (now === null) return line("pendingPrice", false, "noPrice", { price: draft.price });
  const above = draft.price > now;
  const buy = draft.side === "BUY";
  // Limit: buy below the price, sell above. Stop: buy above, sell below.
  const ok = draft.type === "limit" ? buy !== above : buy === above;
  return line("pendingPrice", ok, ok ? "ok" : "wrongSide", { price: draft.price, current: now });
}

/** What a money rule stops; a wrong price or an unknown symbol is never one of these. */
const RULE_REASONS: ReadonlySet<GateReason> = new Set<GateReason>([
  "noStop",
  "overCap",
  "missing",
  "reached",
  "paused",
  "overMax",
  "atMax",
]);

/** True when the money rules do not hold this draft back: sent by hand, with the choice made. */
export const isFree = (draft: Pick<Draft, "source">, free: boolean | undefined): boolean =>
  free === true && (draft.source === "me" || draft.source === "partner");

const letThrough = (l: GateLine): GateLine =>
  !l.ok && RULE_REASONS.has(l.reason) ? { ...l, ok: true, reason: "free" } : l;

/** Run every rule on a draft. One line per rule, in `GATE_KEYS` order. */
export function checkDraft(draft: Draft, ctx: GateContext): GateResult {
  const entry = draftEntry(draft, ctx.quote);
  const risk = riskLine(draft, ctx, entry);
  const all = [
    risk.line,
    stopLine(draft, ctx.rules, entry),
    dayLossLine(ctx),
    drawdownLine(ctx),
    lotsLine(draft, ctx.rules),
    openCountLine(ctx),
    targetLine(draft.side, draft.tp, entry),
    pendingPriceLine(draft, ctx.quote),
  ];
  const lines = isFree(draft, ctx.free) ? all.map(letThrough) : all;
  const riskPct =
    risk.amount === null || ctx.equity <= 0 ? null : round2((risk.amount / ctx.equity) * 100);
  return { ok: lines.every((l) => l.ok), lines, riskAmount: risk.amount, riskPct, entry };
}

/** English sentence for a failed line, for the journal. The UI uses its own i18n copy. */
export function describeLine(l: GateLine): string {
  const v = l.values;
  switch (l.reason) {
    case "ok":
    case "notSet":
    case "market":
    case "free":
      return `${l.key}: ok`;
    case "viewOnly":
      return "This symbol is view-only on paper";
    case "noPrice":
      return "No price yet";
    case "noStop":
      return "Risk unknown without a stop";
    case "overCap":
      return `Risk ${v.riskAmount} exceeds ${v.maxRiskPct}% of equity (${v.capAmount})`;
    case "missing":
      return "Money rules: the order needs a stop";
    case "wrongSide":
      return wrongSideText(l.key);
    case "reached":
      return `Daily loss over ${v.dailyLossPct}%; new orders paused for today`;
    case "paused":
      return `Equity ${v.ddPct}% below its peak (limit ${v.pauseDrawdownPct}%); new orders paused`;
    case "notPositive":
      return "Lots must be above 0";
    case "overMax":
      return `Lots above the maximum of ${v.maxLots}`;
    case "atMax":
      return `Already ${v.open} open orders (maximum ${v.maxOpen})`;
    case "badPrice":
      return "Order price must be above 0";
  }
}

function wrongSideText(key: GateKey): string {
  if (key === "stop") return "Stop is on the wrong side of the entry";
  if (key === "target") return "Target is on the wrong side of the entry";
  return "Limit: buy below, sell above the price. Stop: buy above, sell below";
}

/**
 * Check new stop and target levels of an open position against its current exit price.
 * Only the stop and target lines apply: moving protection is allowed even after the daily loss.
 */
export function checkProtect(
  side: Side,
  levels: { sl: number | null; tp: number | null },
  mark: number | null,
  rules: Rules,
): GateResult {
  const lines = [
    stopLine({ side, sl: levels.sl ?? undefined } as Draft, rules, mark),
    targetLine(side, levels.tp, mark),
  ];
  return { ok: lines.every((l) => l.ok), lines, riskAmount: null, riskPct: null, entry: mark };
}

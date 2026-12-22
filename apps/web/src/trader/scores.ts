// Partner scores for the Market table and the watchlist: pure helpers that read the hub's MCP tool results
// (`<partner>_list_symbols`, `<partner>_get_signals` through `/api/account/hub/:tool`), turn a signal and
// the last price into a state word, and size an order plan with the person's money rules. Scores
// are third-party analytics, not advice: nothing here places an order.
import type { Side } from "@glot-studio/paper";
import { lotsForRisk, riskPctFor } from "./paper-math";

/** Why scores are not shown; the table and prices still work. */
export type HiddenReason = "accountsOff" | "signedOut" | "notLinked" | "sharingOff" | "error";

export type ScoreState = "ready" | "waiting" | "ending" | "over";

export interface Signal {
  /** The partner's symbol, e.g. `BTCUSD`. */
  symbol: string;
  tf: string;
  side: Side;
  /** 0–100. */
  score: number;
  /** Bar time in seconds, on `timeBasis`. */
  time: number;
  /** "utc", or "broker_server" when the clock is the broker server's own. */
  timeBasis: string;
  entry: number;
  sl: number | null;
  /** First target. */
  tp: number | null;
  reasons: string[];
  strategy: string;
}

export interface ToolResult {
  content?: { type?: string; text?: string }[];
  isError?: boolean;
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Text blocks of an MCP tool result. */
export function toolTexts(result: unknown): string[] {
  const content = (result as ToolResult | null)?.content;
  if (!Array.isArray(content)) return [];
  return content.flatMap((c) => (c?.type === "text" && typeof c.text === "string" ? [c.text] : []));
}

/** The first text block parsed as JSON, or null. */
function firstJson(result: unknown): Record<string, unknown> | null {
  const text = toolTexts(result)[0];
  if (!text) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reason for a tool error result: not linked, sharing off, or anything else. */
export function reasonOfError(result: unknown): HiddenReason {
  const text = toolTexts(result).join(" ");
  if (/not linked/i.test(text)) return "notLinked";
  if (/sharing .* is off/i.test(text)) return "sharingOff";
  return "error";
}

/** Reason for an HTTP failure of the bridge (401 is a lost session). */
export function reasonOfStatus(status: number): HiddenReason {
  return status === 401 ? "signedOut" : "error";
}

/** Symbols the partner reads, from `<partner>_list_symbols`. */
export function parseSymbols(result: unknown): string[] {
  const list = firstJson(result)?.symbols;
  if (!Array.isArray(list)) return [];
  return list.flatMap((s) => {
    const sym = (s as { symbol?: unknown })?.symbol;
    return typeof sym === "string" && /^[A-Z0-9._]{2,20}$/.test(sym) ? [sym] : [];
  });
}

function parseSignal(raw: unknown, basis: string): Signal | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== "object") return null;
  const side = s.direction === "BUY" || s.direction === "SELL" ? s.direction : null;
  const score = num(s.score);
  const entry = num(s.price);
  const time = num(s.time);
  if (!side || score === null || entry === null || time === null || typeof s.symbol !== "string")
    return null;
  const tps = Array.isArray(s.tp) ? s.tp : [s.tp];
  return {
    symbol: s.symbol,
    tf: typeof s.tf === "string" ? s.tf : "",
    side,
    score: Math.max(0, Math.min(100, Math.round(score))),
    time,
    timeBasis: basis,
    entry,
    sl: num(s.sl),
    tp: num(tps[0]),
    reasons: Array.isArray(s.reasons)
      ? s.reasons.filter((r): r is string => typeof r === "string").slice(0, 6)
      : [],
    strategy: typeof s.strategy_code === "string" ? s.strategy_code : "",
  };
}

/** The newest signal of a `<partner>_get_signals` answer, or null. */
export function latestSignal(result: unknown): Signal | null {
  const body = firstJson(result);
  if (!body || !Array.isArray(body.signals)) return null;
  const basis = typeof body.time_basis === "string" ? body.time_basis : "broker_server";
  let best: Signal | null = null;
  for (const raw of body.signals) {
    const s = parseSignal(raw, basis);
    if (s && (!best || s.time > best.time)) best = s;
  }
  return best;
}

/** The partner's name for a paper symbol: exact, else `…USDT` read as `…USD`; null when not listed. */
export function partnerSymbolFor(paper: string, listed: readonly string[]): string | null {
  if (listed.includes(paper)) return paper;
  const usd = paper.replace(/USDT$/, "USD");
  return listed.includes(usd) ? usd : null;
}

/**
 * Where the price stands against the suggestion: `over` once the stop or the first target is
 * touched, `ready` within a quarter of the stop distance from the entry, `ending` when more than
 * half the way to the target is gone, else `waiting` for price.
 */
export function signalState(s: Signal, last: number | null): ScoreState {
  if (last === null) return "waiting";
  const dir = s.side === "BUY" ? 1 : -1;
  if (s.sl !== null && (last - s.sl) * dir <= 0) return "over";
  if (s.tp !== null && (last - s.tp) * dir >= 0) return "over";
  const risk = s.sl !== null ? Math.abs(s.entry - s.sl) : s.entry * 0.005;
  if (Math.abs(last - s.entry) <= risk * 0.25) return "ready";
  const run = (last - s.entry) * dir;
  if (s.tp !== null && run > 0 && run >= Math.abs(s.tp - s.entry) * 0.5) return "ending";
  return "waiting";
}

/** States listed under Opportunities. */
export const OPEN_STATES: readonly ScoreState[] = ["ready", "waiting", "ending"];

/** Ticket order type for a suggestion: market when ready, else a limit or stop at the entry. */
export function orderTypeFor(
  s: Signal,
  state: ScoreState,
  last: number | null,
): "market" | "limit" | "stop" {
  if (state === "ready" || last === null) return "market";
  const below = s.entry < last;
  return (s.side === "BUY") === below ? "limit" : "stop";
}

export interface Plan {
  lots: number | null;
  riskPct: number | null;
}

/** Lots that risk the money rules' largest risk per trade, capped at their largest size. */
export function planFor(
  s: Signal,
  rules: { maxRiskPct: number; maxLots: number },
  units: number | null,
  equity: number,
): Plan {
  const raw = lotsForRisk(rules.maxRiskPct, s.entry, s.sl, units, equity);
  if (raw === null) return { lots: null, riskPct: null };
  const lots = Math.min(raw, rules.maxLots);
  return { lots, riskPct: riskPctFor(s.entry, s.sl, lots, units, equity) };
}

/** Minutes since the signal's bar, or null when its clock is not UTC. */
export function ageMinutes(s: Signal, nowMs: number): number | null {
  if (s.timeBasis !== "utc") return null;
  return Math.max(0, Math.floor((nowMs / 1000 - s.time) / 60));
}

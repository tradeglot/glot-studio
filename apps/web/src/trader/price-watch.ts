// Price watch with a next step from the chat ("watch gold, at 4,080 buy, stop 4,070"): the hub's
// `plan_price_watch` card. A 1 s hold saves a server price alert in TradeGlot ID that carries the order
// draft (`POST /api/account/alerts` with `then`); when the price is reached ID turns the draft into a
// pending paper proposal (A2) that the person approves in the Inbox or Automation. Nothing is sent
// on its own; lots come from the risk at the trigger price and the stop.
import { accountApi, AccountError } from "../account/api";
import type { MessageKey } from "../i18n";

export interface PriceWatchPlan {
  symbol: string;
  op: "above" | "below";
  price: number;
  side: "BUY" | "SELL";
  sl: number;
  tp: number | null;
  riskPct: number | null;
  reason: string;
}

const pos = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

/** The plan from the hub's `{ kind: "price_watch" }` card, or null when a field is missing. */
export function priceWatchOf(c: Record<string, unknown>, symbol: string): PriceWatchPlan | null {
  const op = c.op === "below" ? "below" : c.op === "above" ? "above" : null;
  const side = c.side === "SELL" ? "SELL" : c.side === "BUY" ? "BUY" : null;
  const price = pos(c.price);
  const sl = pos(c.sl);
  if (!op || !side || !price || !sl) return null;
  const reason = typeof c.reason === "string" ? c.reason.slice(0, 200) : "";
  return { symbol, op, price, side, sl, tp: pos(c.tp), riskPct: pos(c.risk_pct), reason };
}

/** A price as the decimal string ID takes ("4080.5", never "4.08e3"). */
export function decimal(n: number): string {
  const s = String(n);
  return /^\d+(\.\d+)?$/.test(s) ? s : n.toFixed(8).replace(/\.?0+$/, "");
}

/** The alert body ID checks (alerts.mjs, price-watch.mjs). */
export function watchBody(p: PriceWatchPlan, lots: number): Record<string, unknown> {
  return {
    symbol: p.symbol,
    op: p.op,
    price: decimal(p.price),
    note: "Assistant price watch",
    then: {
      side: p.side.toLowerCase(),
      lots,
      stop: decimal(p.sl),
      ...(p.tp ? { target: decimal(p.tp) } : {}),
      ...(p.reason ? { reason: p.reason } : {}),
    },
  };
}

const REFUSALS: Record<string, MessageKey> = {
  too_many_alerts: "assistant.pwatch.tooMany",
  unknown_symbol: "assistant.pwatch.unknownSymbol",
  feed_unavailable: "assistant.pwatch.noFeed",
  stop_required: "assistant.pwatch.bad",
  invalid_lots: "assistant.pwatch.bad",
};

/** Saves the watch; `{ ok }` or the refusal as a message key. */
export async function startPriceWatch(
  p: PriceWatchPlan,
  lots: number,
  call: typeof accountApi = accountApi,
): Promise<{ ok: true } | { ok: false; key: MessageKey }> {
  try {
    await call("account/alerts", { method: "POST", body: watchBody(p, lots) });
    return { ok: true };
  } catch (e) {
    if (e instanceof AccountError && e.status === 401)
      return { ok: false, key: "assistant.watch.signIn" };
    const code = e instanceof AccountError ? e.code : "";
    return { ok: false, key: REFUSALS[code] ?? "assistant.pwatch.failed" };
  }
}

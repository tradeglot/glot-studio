// Real accounts at FxBookCopy opened with their ID and a pass, as in the phone app: TradeGlot ID's
// `/account/pass-accounts` and `/account/real/fxbookcopy/history` read into plain shapes, and the
// address of the page where one real order is reviewed and signed. Pure: no DOM, no network. The pass
// is never kept: it goes to TradeGlot ID once, from the form. Nothing here can send an order.
import type { MessageKey } from "../i18n";

export const PASS_VENUE = "fxbookcopy";

/** Error codes that have their own words (`acct.pass.err.*`); any other reads as `venue_unreachable`. */
const ERRORS = [
  "pass_wrong",
  "pass_limited",
  "pass_off",
  "pass_ended",
  "invalid_account",
  "invalid_pass",
  "too_many_accounts",
  "venue_unreachable",
  "signed_out",
] as const;

/** Money as decimal strings in USD; null when the venue did not say. */
export interface PassFigures {
  balance: string | null;
  equity: string | null;
  floating: string | null;
  marginFree: string | null;
}

export interface PassAccount extends PassFigures {
  no: string;
  kind: "view" | "trade";
  addedAt: number | null;
  /** Why it cannot be read now, or null. */
  error: string | null;
}

export interface PassOrder {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: string | null;
  entry: string | null;
  stop: string | null;
  target: string | null;
  exit: string | null;
  pnl: string | null;
  openedAt: number | null;
  closedAt: number | null;
}

export interface PassHistory {
  account: PassFigures;
  open: PassOrder[];
  closed: PassOrder[];
}

type Raw = Record<string, unknown>;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const NO = /^[\w-]{1,20}$/;
const decimal = (v: unknown): string | null =>
  typeof v === "string" && DECIMAL.test(v) ? v : null;
/** A stop or target of 0 means there is none. */
const level = (v: unknown): string | null => {
  const d = decimal(v);
  return d !== null && Number(d) > 0 ? d : null;
};
const time = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const figures = (a: Raw | null | undefined): PassFigures => ({
  balance: decimal(a?.balance),
  equity: decimal(a?.equity),
  floating: decimal(a?.floating),
  marginFree: decimal(a?.marginFree),
});

function parseAccount(a: Raw | null): PassAccount[] {
  if (!a || a.venue !== PASS_VENUE || typeof a.no !== "string" || !NO.test(a.no)) return [];
  return [
    {
      ...figures(a),
      no: a.no,
      // Anything that is not clearly a trade pass can only watch.
      kind: a.kind === "trade" ? "trade" : "view",
      addedAt: time(a.addedAt),
      error: typeof a.error === "string" ? a.error : null,
    },
  ];
}

/** `{ accounts }` from `GET /account/pass-accounts`, malformed rows left out. */
export function parsePassAccounts(body: unknown): PassAccount[] {
  const list = (body as { accounts?: unknown } | null)?.accounts;
  return Array.isArray(list) ? list.flatMap((a) => parseAccount(a as Raw | null)) : [];
}

function parseOrder(o: Raw | null): PassOrder[] {
  if (!o || typeof o.id !== "string" || typeof o.symbol !== "string") return [];
  if (o.side !== "BUY" && o.side !== "SELL") return [];
  return [
    {
      id: o.id,
      symbol: o.symbol,
      side: o.side,
      lots: decimal(o.lots),
      entry: decimal(o.entry),
      stop: level(o.stop),
      target: level(o.target),
      exit: decimal(o.exit),
      pnl: decimal(o.pnl),
      openedAt: time(o.openedAt),
      closedAt: time(o.closedAt),
    },
  ];
}

/** The answer of `GET /account/real/fxbookcopy/history`, or null when it is not one. */
export function parsePassHistory(body: unknown): PassHistory | null {
  const b = body as { account?: Raw; open?: unknown; closed?: unknown } | null;
  if (!b?.account || !Array.isArray(b.open) || !Array.isArray(b.closed)) return null;
  const list = (rows: unknown[]) => rows.flatMap((o) => parseOrder(o as Raw | null));
  return { account: figures(b.account), open: list(b.open), closed: list(b.closed) };
}

/** Message key for an error code of these routes. `not_linked` means the pass was changed or removed. */
export function passError(code: string): MessageKey {
  const c = code === "not_linked" || code === "venue_account" ? "pass_ended" : code;
  const known = (ERRORS as readonly string[]).includes(c);
  return `acct.pass.err.${known ? c : "venue_unreachable"}` as MessageKey;
}

/** What is wrong with the typed ID and pass before anything is sent, or null. */
export function passInputError(no: string, pass: string): MessageKey | null {
  if (!NO.test(no.trim())) return "acct.pass.err.invalid_account";
  return pass.trim() ? null : "acct.pass.err.invalid_pass";
}

/** Symbols the signing page accepts. */
const SYMBOL = /^[A-Z0-9][A-Z0-9._-]{1,19}$/;

/**
 * TradeGlot ID's page for one real order on account `no`: the person enters the stop loss there,
 * reviews the order at the venue's live price and signs it with a passkey. Opening it sends nothing.
 * Null when the symbol cannot be one.
 */
export function signOrderUrl(
  origin: string,
  o: {
    no: string;
    symbol: string;
    side: "BUY" | "SELL";
    lang: string;
    /** Levels and size to start the page with; the person checks them there. */
    price?: string | null;
    stop?: string | null;
    target?: string | null;
    lots?: string | null;
  },
): string | null {
  const symbol = o.symbol.trim().toUpperCase();
  if (!SYMBOL.test(symbol)) return null;
  const u = new URL("/sign/order", origin);
  const q = new URLSearchParams({ s: symbol, side: o.side, a: o.no });
  for (const [k, v] of [
    ["p", o.price],
    ["sl", o.stop],
    ["tp", o.target],
    ["l", o.lots],
  ] as const)
    if (v) q.set(k, v);
  q.set("lang", o.lang);
  u.search = q.toString();
  return u.toString();
}

/** Whether real orders are on in a country (`GET /countries/:CC`): its A2 level and the global switch. */
export function realOrdersIn(body: unknown): boolean {
  const b = (body ?? {}) as Raw;
  return b.realA2 === true && b.realOrders === true;
}

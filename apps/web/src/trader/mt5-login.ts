// MT5 accounts signed in to with their number and password: TradeGlot ID's `/account/mt5-accounts`
// answers read into plain shapes, the check of an order before it is sent, and the words for each
// outcome. Pure: no DOM, no network. The password is never kept here: it goes to TradeGlot ID once, from the form.
import type { MessageKey } from "../i18n";

export interface Mt5Account {
  id: string;
  server: string;
  no: string;
  kind: "view" | "trade";
  money: "demo" | "real";
}

export interface Mt5Login {
  /** False while the service is switched off: nothing can be added or traded. */
  on: boolean;
  servers: string[];
  /** Servers where a real account may be added; empty until TradeGlot opened one. */
  real: string[];
  accounts: Mt5Account[];
}

/** Prices, lots and money are decimal strings. */
export interface Mt5Position {
  ticket: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: string;
  entry: string;
  price: string;
  stop: string | null;
  target: string | null;
  profit: string;
}

/** A limit or stop order waiting for its price. */
export interface Mt5Waiting {
  ticket: string;
  symbol: string;
  side: "BUY" | "SELL";
  type: "limit" | "stop";
  lots: string;
  price: string;
  now: string | null;
  stop: string | null;
  target: string | null;
}

export interface Mt5Live {
  balance: string;
  equity: string;
  currency: string;
  positions: Mt5Position[];
  /** Orders waiting for their price: how many, and those the answer lists. */
  waiting: number;
  orders: Mt5Waiting[];
}

export interface Mt5Outcome {
  state: "done" | "refused" | "unknown";
  code: number | null;
}

type Raw = Record<string, unknown>;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const ERRORS = [
  "mt5_wrong_password",
  "mt5_not_demo",
  "mt5_off",
  "mt5_refused",
  "mt5_symbol",
  "mt5_symbol_closed",
  "mt5_lots",
  "mt5_no_position",
  "mt5_view_only",
  "mt5_unreachable",
  "mt5_no_order",
  "mt5_order_kind",
  "mt5_price",
  "mt5_not_real",
  "mt5_type_changed",
  "mt5_real_off",
  "mt5_sign",
  "mt5_history_busy",
  "invalid_account",
  "invalid_pass",
  "bad_request",
  "too_many_accounts",
  "too_many_tries",
  "vault_off",
  "signed_out",
] as const;
/** The server's own answers that have their own words. */
const CODES = [10014, 10015, 10016, 10017, 10018, 10019, 10021] as const;

const decimal = (v: unknown): string | null =>
  typeof v === "string" && DECIMAL.test(v) ? v : null;

function parseAccount(a: Raw | null): Mt5Account[] {
  if (!a || typeof a.id !== "string" || typeof a.server !== "string" || typeof a.no !== "string")
    return [];
  if (!/^mt5_[\w-]{1,40}$/.test(a.id)) return [];
  return [
    {
      id: a.id,
      server: a.server,
      no: a.no,
      // Anything that is not clearly a trade password can only watch.
      kind: a.kind === "trade" ? "trade" : "view",
      // Anything not said to be demo money is treated as real money.
      money: a.money === undefined || a.money === "demo" ? "demo" : "real",
    },
  ];
}

/** `GET /account/mt5-accounts`; a service that does not answer reads as off. */
export function parseMt5Login(body: unknown): Mt5Login {
  const b = (body ?? {}) as Raw;
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((s) => typeof s === "string") : []);
  return {
    on: b.on === true,
    servers: names(b.servers),
    real: names(b.real),
    accounts: Array.isArray(b.accounts)
      ? b.accounts.flatMap((a) => parseAccount(a as Raw | null))
      : [],
  };
}

function parsePosition(p: Raw | null): Mt5Position[] {
  const lots = decimal(p?.lots);
  const entry = decimal(p?.entry);
  const price = decimal(p?.price);
  const profit = decimal(p?.profit);
  if (!p || typeof p.ticket !== "string" || typeof p.symbol !== "string") return [];
  if (p.side !== "BUY" && p.side !== "SELL") return [];
  if (lots === null || entry === null || price === null || profit === null) return [];
  const { ticket, symbol, side } = p as { ticket: string; symbol: string; side: "BUY" | "SELL" };
  const stop = decimal(p.stop);
  const target = decimal(p.target);
  return [{ ticket, symbol, side, lots, entry, price, stop, target, profit }];
}

function parseWaiting(o: Raw | null): Mt5Waiting[] {
  const lots = decimal(o?.lots);
  const price = decimal(o?.price);
  if (!o || typeof o.ticket !== "string" || typeof o.symbol !== "string") return [];
  if (o.side !== "BUY" && o.side !== "SELL") return [];
  if ((o.type !== "limit" && o.type !== "stop") || lots === null || price === null) return [];
  const { ticket, symbol, side, type } = o as Pick<
    Mt5Waiting,
    "ticket" | "symbol" | "side" | "type"
  >;
  const [now, stop, target] = [decimal(o.now), decimal(o.stop), decimal(o.target)];
  return [{ ticket, symbol, side, type, lots, price, now, stop, target }];
}

/** `live` of `GET /account/mt5-accounts/:id`, or null when it is not one. */
export function parseMt5Live(body: unknown): Mt5Live | null {
  const l = (body as { live?: Raw } | null)?.live;
  const balance = decimal(l?.balance);
  const equity = decimal(l?.equity);
  if (!l || balance === null || equity === null || !Array.isArray(l.positions)) return null;
  return {
    balance,
    equity,
    currency: typeof l.currency === "string" ? l.currency : "",
    positions: l.positions.flatMap((p) => parsePosition(p as Raw | null)),
    waiting: typeof l.waiting === "number" ? l.waiting : 0,
    orders: Array.isArray(l.orders) ? l.orders.flatMap((o) => parseWaiting(o as Raw | null)) : [],
  };
}

/** The outcome of an order. Anything unclear reads as unknown, so nobody presses again without looking. */
export function parseMt5Outcome(body: unknown): Mt5Outcome {
  const o = (body as { order?: Raw } | null)?.order;
  const state = o?.state === "done" || o?.state === "refused" ? o.state : "unknown";
  return { state, code: typeof o?.code === "number" ? o.code : null };
}

export function mt5Error(code: string): MessageKey {
  const known = (ERRORS as readonly string[]).includes(code);
  return `acct.mt5login.err.${known ? code : "mt5_unreachable"}` as MessageKey;
}

/** Message key for an outcome; `{code}` is filled in for a refusal without its own words. */
export function outcomeKey(o: Mt5Outcome): MessageKey {
  if (o.state !== "refused") return `acct.mt5login.${o.state}`;
  const known = (CODES as readonly (number | null)[]).includes(o.code);
  return `acct.mt5login.refused.${known ? o.code : "other"}` as MessageKey;
}

export function loginInputError(no: string, pass: string): MessageKey | null {
  if (!/^[1-9]\d{0,11}$/.test(no.trim())) return "acct.mt5login.err.invalid_account";
  return pass && pass.length <= 32 ? null : "acct.mt5login.err.invalid_pass";
}

/** A typed price as sent (`1,234.5` allowed), null when empty, undefined when it is not a price. */
export function levelOf(text: string): string | null | undefined {
  const s = text.trim().replace(/,(?=\d{3}(\D|$))/g, "");
  if (!s) return null;
  return /^\d{1,9}(\.\d{1,8})?$/.test(s) && Number(s) > 0 ? s : undefined;
}

export interface Mt5Order {
  symbol: string;
  side: "BUY" | "SELL";
  lots: string;
  stop: string | null;
  target: string | null;
}

/** The order from its typed fields, or the message for what is wrong. */
export function readMt5Order(
  side: "BUY" | "SELL",
  f: { symbol: string; lots: string; stop: string; target: string },
): Mt5Order | MessageKey {
  const symbol = f.symbol.trim();
  const lots = f.lots.trim();
  const stop = levelOf(f.stop);
  const target = levelOf(f.target);
  if (!/^[\w.#&!+-]{1,31}$/.test(symbol)) return "acct.mt5login.err.mt5_symbol";
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(lots) || Number(lots) <= 0) return "acct.mt5login.err.mt5_lots";
  if (stop === undefined || target === undefined) return "acct.mt5login.err.bad_request";
  return { symbol, side, lots, stop, target };
}

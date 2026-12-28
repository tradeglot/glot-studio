// The person's own accounts at brokers and exchanges, in one shape: MT5 accounts signed in to by
// password, FxBookCopy accounts and venues connected by key. The same account picker, ticket, order
// lists and portfolio read this shape for every venue, so a new venue only adds a reader here. Also
// the addresses of the pages on TradeGlot ID where one real order is signed. Pure: no DOM, no network.
import type { MessageKey } from "../i18n";
import type { Mt5Account, Mt5Live } from "./mt5-login";
import { PASS_VENUE, type PassAccount, type PassHistory } from "./pass-accounts";

export type Money = "demo" | "real";
export type OwnVenue = "mt5" | "fxbookcopy" | "other";
export type Side = "BUY" | "SELL";

export interface OwnAccount {
  /** `mt5:<id>`, `fxbookcopy:<number>` or `venue:<id>`; kept in this browser as the account in use. */
  key: string;
  venue: OwnVenue;
  /** What its routes are asked with: the MT5 record id, the account number or the venue id. */
  id: string;
  name: string;
  /** Number shown beside the name; empty for a venue with one account. */
  no: string;
  /** Broker server, when there is one. */
  server: string;
  money: Money;
  trades: boolean;
  /** Equity when last read with the list; null when not known. */
  equity: string | null;
}

/** Prices, lots and money are decimal strings. */
export interface OwnPosition {
  id: string;
  symbol: string;
  side: Side;
  lots: string | null;
  entry: string | null;
  price: string | null;
  stop: string | null;
  target: string | null;
  pnl: string | null;
}

export interface OwnOrder {
  id: string;
  symbol: string;
  side: Side;
  type: "limit" | "stop";
  lots: string;
  price: string;
  now: string | null;
  stop: string | null;
  target: string | null;
}

export interface OwnClosed {
  id: string;
  symbol: string;
  side: Side;
  lots: string | null;
  entry: string | null;
  exit: string | null;
  pnl: string | null;
  at: number | null;
}

export interface OwnAsset {
  asset: string;
  free: string;
  locked: string;
  value: string | null;
}

export interface OwnLive {
  balance: string | null;
  equity: string | null;
  currency: string;
  /** Null when this venue does not say. */
  positions: OwnPosition[] | null;
  orders: OwnOrder[] | null;
  /** Null until read, or when this venue does not say. */
  closed: OwnClosed[] | null;
  /** Holdings of an exchange account; empty for a broker account. */
  assets: OwnAsset[];
}

type Raw = Record<string, unknown>;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const decimal = (v: unknown): string | null =>
  typeof v === "string" && DECIMAL.test(v) ? v : null;
const isSide = (v: unknown): v is Side => v === "BUY" || v === "SELL";

export const titleOf = (a: OwnAccount): string => (a.no ? `${a.name} ${a.no}` : a.name);

export function fromMt5(list: readonly Mt5Account[]): OwnAccount[] {
  return list.map((a) => ({
    key: `mt5:${a.id}`,
    venue: "mt5",
    id: a.id,
    name: "MT5",
    no: a.no,
    server: a.server,
    money: a.money,
    trades: a.kind === "trade",
    equity: null,
  }));
}

const fxAccount = (no: string, trades: boolean, equity: string | null): OwnAccount => ({
  key: `${PASS_VENUE}:${no}`,
  venue: "fxbookcopy",
  id: no,
  name: "FxBookCopy",
  no,
  server: "",
  money: "real",
  trades,
  equity,
});

export const fromPass = (list: readonly PassAccount[]): OwnAccount[] =>
  list.map((a) => fxAccount(a.no, a.kind === "trade", a.equity));

interface VenueValue {
  accounts: OwnAccount[];
  /** Holdings by account key. */
  assets: Map<string, OwnAsset[]>;
}

/** `GET /account/venue-values`: one account for each connected venue, or one for each number it names. */
export function fromVenues(body: unknown): VenueValue {
  const rows = (body as { venues?: unknown } | null)?.venues;
  const out: VenueValue = { accounts: [], assets: new Map() };
  for (const v of (Array.isArray(rows) ? rows : []) as (Raw | null)[]) {
    if (!v || typeof v.venue !== "string" || typeof v.name !== "string") continue;
    const list = (Array.isArray(v.balances) ? v.balances : []) as Raw[];
    if (v.venue === PASS_VENUE) {
      for (const b of list)
        if (typeof b.account === "string") {
          const value = decimal(b.value);
          out.accounts.push(fxAccount(b.account, true, value));
        }
      continue;
    }
    const key = `venue:${v.venue}`;
    out.assets.set(
      key,
      list.flatMap((b) => {
        const [free, locked] = [decimal(b.free), decimal(b.locked) ?? "0"];
        return typeof b.asset === "string" && free !== null
          ? [{ asset: b.asset, free, locked, value: decimal(b.value) }]
          : [];
      }),
    );
    out.accounts.push({
      key,
      venue: "other",
      id: v.venue,
      name: v.name,
      no: "",
      server: "",
      money: "real",
      trades: false,
      equity: decimal(v.equity),
    });
  }
  return out;
}

/** One list without repeats: the first entry of a key stays. Demo accounts come first. */
export function joinAccounts(...lists: readonly OwnAccount[][]): OwnAccount[] {
  const seen = new Map<string, OwnAccount>();
  for (const a of lists.flat()) if (!seen.has(a.key)) seen.set(a.key, a);
  const all = [...seen.values()];
  return [...all.filter((a) => a.money === "demo"), ...all.filter((a) => a.money === "real")];
}

export function liveFromMt5(l: Mt5Live, closed: OwnClosed[] | null): OwnLive {
  return {
    balance: l.balance,
    equity: l.equity,
    currency: l.currency,
    positions: l.positions.map(({ ticket, profit, ...p }) => ({ ...p, id: ticket, pnl: profit })),
    orders: l.orders.map(({ ticket, ...o }) => ({ ...o, id: ticket })),
    closed,
    assets: [],
  };
}

export function liveFromPass(h: PassHistory): OwnLive {
  return {
    balance: h.account.balance,
    equity: h.account.equity,
    currency: "USD",
    positions: h.open.map((o) => ({
      id: o.id,
      symbol: o.symbol,
      side: o.side,
      lots: o.lots,
      entry: o.entry,
      price: null,
      stop: o.stop,
      target: o.target,
      pnl: o.pnl,
    })),
    orders: null,
    closed: h.closed.map((o) => ({
      id: o.id,
      symbol: o.symbol,
      side: o.side,
      lots: o.lots,
      entry: o.entry,
      exit: o.exit,
      pnl: o.pnl,
      at: o.closedAt,
    })),
    assets: [],
  };
}

export const liveFromVenue = (a: OwnAccount, assets: OwnAsset[]): OwnLive => ({
  balance: null,
  equity: a.equity,
  currency: "USD",
  positions: null,
  orders: null,
  closed: null,
  assets,
});

/** `GET /account/mt5-accounts/:id/history`, newest first, or null when it is not one. */
export function parseMt5History(body: unknown): OwnClosed[] | null {
  const rows = (body as { closed?: unknown } | null)?.closed;
  if (!Array.isArray(rows)) return null;
  return (rows as (Raw | null)[])
    .flatMap((c) => {
      if (!c || typeof c.symbol !== "string" || !isSide(c.side)) return [];
      return [
        {
          id: String(c.ticket ?? ""),
          symbol: c.symbol,
          side: c.side,
          lots: decimal(c.lots),
          entry: decimal(c.entry),
          exit: decimal(c.exit),
          pnl: decimal(c.profit),
          at: typeof c.closedAt === "number" ? c.closedAt : null,
        },
      ];
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

export interface OwnQuote {
  symbol: string;
  bid: string | null;
  ask: string | null;
  at: number | null;
  /** Units of one lot, for sizing by risk. */
  unit: number | null;
}

/** `GET /account/mt5-accounts/:id/quotes`. */
export function parseQuotes(body: unknown): OwnQuote[] {
  const rows = (body as { quotes?: unknown } | null)?.quotes;
  return ((Array.isArray(rows) ? rows : []) as (Raw | null)[]).flatMap((q) =>
    q && typeof q.symbol === "string"
      ? [
          {
            symbol: q.symbol,
            bid: decimal(q.bid),
            ask: decimal(q.ask),
            at: typeof q.at === "number" ? q.at : null,
            unit: Number(q.unit) > 0 ? Number(q.unit) : null,
          },
        ]
      : [],
  );
}

/** Closed profit or loss since `from`, or null while the history is not known. */
export function closedSince(closed: readonly OwnClosed[] | null, from: number): number | null {
  if (!closed) return null;
  return closed.reduce((n, c) => ((c.at ?? 0) >= from ? n + Number(c.pnl ?? 0) : n), 0);
}

export const openSum = (l: OwnLive | null): number | null =>
  l?.positions ? l.positions.reduce((n, p) => n + Number(p.pnl ?? 0), 0) : null;

/** The chart's symbol as brokers write it: `BTCUSDT` and `XAUUSD.X` become `BTCUSD` and `XAUUSD`. */
export const brokerSymbol = (symbol: string): string =>
  symbol.split(".")[0]!.replace(/USDT$/, "USD");

/**
 * Lots that lose `pct` percent of `equity` at the stop, rounded down; null when that cannot be worked
 * out here: only for pairs priced in the account's dollars.
 */
export function lotsByRisk(o: {
  equity: number;
  pct: number;
  entry: number;
  stop: number;
  unit: number;
  symbol: string;
}): number | null {
  const per = Math.abs(o.entry - o.stop) * o.unit;
  if (!/USD$/i.test(brokerSymbol(o.symbol)) || !(o.equity > 0) || !(per > 0)) return null;
  const lots = Math.floor((o.equity * o.pct) / per + 1e-6) / 100;
  return lots >= 0.01 ? lots : null;
}

export type OwnAction = "open" | "place" | "change" | "cancel" | "close" | "levels";

/**
 * TradeGlot ID's page where the person reviews and signs one action on a real MT5 account. It carries
 * no secret, and opening it sends nothing.
 */
export function signMt5Url(
  origin: string,
  id: string,
  action: OwnAction,
  body: Record<string, string | null | undefined>,
  lang: string,
): string {
  const u = new URL("/sign/mt5", origin);
  u.searchParams.set("a", id);
  u.searchParams.set("do", action);
  for (const [k, v] of Object.entries(body)) if (v) u.searchParams.set(k, v);
  u.searchParams.set("lang", lang);
  return u.toString();
}

/** The account's name on the money-rules routes (`?account=`). */
export const rulesKey = (a: OwnAccount): string => `${a.venue}:${a.no}`;

/** Why nothing can be ordered on this account from here, or null when it can. */
export function whyNoOrders(a: OwnAccount, realOrders: boolean | null): MessageKey | null {
  if (!a.trades) return a.venue === "other" ? "own.why.balances" : "own.why.view";
  if (a.money === "real" && realOrders === false) return "own.why.realOff";
  return null;
}

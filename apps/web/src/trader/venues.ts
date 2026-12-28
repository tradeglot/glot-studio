// Account section data: the
// catalog of connections, the answers of TradeGlot ID's `/account/*` routes read into plain shapes,
// and the words for a key test. Pure: no DOM, no network. Every venue is read only (A0); nothing
// here can place an order or move funds.
import type { MessageKey } from "../i18n";
import { getPartner } from "../partner";

/** How a connection is made. */
export type VenueHow = "partner" | "key" | "oauth" | "ea" | "link" | "pass" | "login" | "webhook";

export interface CatalogEntry {
  id: string;
  name: string;
  how: VenueHow;
  /** `account.kind.*` key: what it is. */
  kind: string;
  /** False until TradeGlot can connect it at all. */
  available: boolean;
  /** External address for `link` and `pass` entries. */
  url?: string;
  /** Its API keys also have a passphrase. */
  passphrase?: boolean;
  /** Its own words for the key form (`acct.key.<words>.*`): it takes something other than a key pair. */
  words?: "oanda" | "ibkr";
}

/** The static catalog, matching TradeGlot ID's `venues.mjs`, `key-venues/` and partners. */
export const CATALOG: readonly CatalogEntry[] = [
  { id: "binance", name: "Binance", how: "key", kind: "crypto", available: true },
  { id: "coinbase", name: "Coinbase", how: "oauth", kind: "crypto", available: true },
  { id: "okx", name: "OKX", how: "key", kind: "crypto", available: true, passphrase: true },
  { id: "bybit", name: "Bybit", how: "key", kind: "crypto", available: true },
  { id: "kraken", name: "Kraken", how: "key", kind: "crypto", available: true },
  { id: "mexc", name: "MEXC", how: "key", kind: "crypto", available: true },
  { id: "htx", name: "HTX", how: "key", kind: "crypto", available: true },
  {
    id: "tradingview",
    name: "TradingView alerts",
    how: "webhook",
    kind: "alerts",
    available: true,
  },
  { id: "ctrader", name: "cTrader", how: "oauth", kind: "forex", available: true },
  { id: "oanda", name: "OANDA", how: "key", kind: "forex", available: true, words: "oanda" },
  {
    id: "ibkr",
    name: "Interactive Brokers",
    how: "key",
    kind: "broker",
    available: true,
    words: "ibkr",
  },
  { id: "alpaca", name: "Alpaca", how: "oauth", kind: "broker", available: true },
  { id: "mt5login", name: "MT5 demo", how: "login", kind: "mt5demo", available: true },
  { id: "mt5", name: "MT5 · GlotLink", how: "ea", kind: "mt5", available: true },
  {
    id: "fxbookcopy",
    name: "FxBookCopy",
    how: "pass",
    kind: "copy",
    available: true,
    url: "https://fxbookcopy.com/open",
  },
];

/** The catalog, led by the AI analytics partner when this Studio is set up with one. */
export function catalog(): readonly CatalogEntry[] {
  const p = getPartner();
  return p
    ? [{ id: p.id, name: p.name, how: "partner", kind: "partner", available: true }, ...CATALOG]
    : CATALOG;
}

/** Message key for how an entry is connected; a venue with its own form words has its own. */
export const howKey = (e: Pick<CatalogEntry, "how" | "words">): MessageKey =>
  `acct.how.${e.words ?? e.how}` as MessageKey;

/** One venue from `GET /account/venues`. */
export interface IdVenue {
  id: string;
  name: string;
  kind: "oauth" | "key";
  /** OAuth: the venue is set up; key venue: the vault is set up. */
  on: boolean;
  connected: boolean;
  level: string;
  /** The key form also asks for the passphrase the person set for the key (OKX). */
  passphrase: boolean;
  /** The address a person allows for a key that a bot trades with; null while bots cannot trade there. */
  tradeIp: string | null;
}

const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** `{ venues }` from ID, unknown or malformed rows left out. */
export function parseVenues(body: unknown): IdVenue[] {
  const list = (body as { venues?: unknown } | null)?.venues;
  if (!Array.isArray(list)) return [];
  return list.flatMap((v: Record<string, unknown>) => {
    if (!v || !str(v.id) || !str(v.name)) return [];
    const kind = v.kind === "oauth" ? "oauth" : v.kind === "key" ? "key" : null;
    if (!kind) return [];
    return [
      {
        id: v.id,
        name: v.name,
        kind,
        on: v.on === true,
        connected: v.connected === true,
        level: str(v.level) ? v.level : "A0",
        passphrase: v.passphrase === true,
        tradeIp: str(v.tradeIp) ? v.tradeIp : null,
      },
    ];
  });
}

/** Linked partner ids from `GET /account/partners`. */
export function parsePartners(body: unknown): string[] {
  const list = (body as { partners?: unknown } | null)?.partners;
  if (!Array.isArray(list)) return [];
  return list.flatMap((p: Record<string, unknown>) => (p && str(p.id) ? [p.id] : []));
}

export const SHARE_NAMES = ["balance", "rules", "lexicon", "history90d"] as const;
export type ShareName = (typeof SHARE_NAMES)[number];
export type Shares = Record<ShareName, boolean>;

/** The sharing switches from `GET /account/partners/:id/shares`; all off unless ID says true. */
export function parseShares(body: unknown): Shares {
  const src = (body as { shares?: Record<string, unknown> } | null)?.shares ?? {};
  return Object.fromEntries(SHARE_NAMES.map((n) => [n, src[n] === true])) as Shares;
}

/** Catalog plus any venue ID lists that the catalog does not know yet. */
export function catalogWith(venues: readonly IdVenue[]): CatalogEntry[] {
  const known = new Set(catalog().map((c) => c.id));
  const extra = venues
    .filter((v) => !known.has(v.id))
    .map((v) => ({ id: v.id, name: v.name, how: v.kind, kind: "crypto", available: true }));
  return [...catalog(), ...extra];
}

/** Lowercase without accents, for matching "san" to "sàn". */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

/** Entries whose name, id or kind words contain the query (accents ignored). */
export function filterCatalog(
  list: readonly CatalogEntry[],
  query: string,
  words: (e: CatalogEntry) => string = () => "",
): CatalogEntry[] {
  const q = fold(query);
  if (!q) return [...list];
  return list.filter((e) => fold(`${e.name} ${e.id} ${words(e)}`).includes(q));
}

/** Key and secret shapes ID accepts per key venue (`key-venues/*.mjs`). */
const KEY_SHAPES: Record<string, { key: RegExp; secret: RegExp }> = {
  binance: { key: /^[A-Za-z0-9]{64}$/, secret: /^[A-Za-z0-9]{64}$/ },
  okx: { key: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, secret: /^[0-9A-F]{32}$/i },
  bybit: { key: /^[A-Za-z0-9]{16,40}$/, secret: /^[A-Za-z0-9]{32,64}$/ },
  kraken: { key: /^[A-Za-z0-9+/]{40,80}={0,2}$/, secret: /^[A-Za-z0-9+/]{80,100}={0,2}$/ },
  mexc: { key: /^[A-Za-z0-9]{10,64}$/, secret: /^[A-Za-z0-9]{32,64}$/ },
  htx: { key: /^[A-Za-z0-9-]{20,64}$/, secret: /^[A-Za-z0-9-]{20,64}$/ },
  oanda: { key: /^\d{3}-\d{3}-\d{4,12}-\d{3}$/, secret: /^[A-Za-z0-9-]{40,100}$/ },
  ibkr: { key: /^\d{4,12}$/, secret: /^\d{15,40}$/ },
};
const ANY_KEY = /^\S{8,200}$/;

/** True when the key and secret have the venue's shape (checked again by ID). */
export function keyLooksValid(venue: string, apiKey: string, apiSecret: string): boolean {
  const shape = KEY_SHAPES[venue] ?? { key: ANY_KEY, secret: ANY_KEY };
  return shape.key.test(apiKey.trim()) && shape.secret.test(apiSecret.trim());
}

/** What the person sees after Test or Save: a message key, its tone and any refused fields. */
export interface KeyOutcome {
  tone: "ok" | "warn" | "problem";
  key: string;
  /** Permission names that made ID refuse the key (never the key itself). */
  refused: string[];
}

/** Error codes from `venue-keys.mjs` that have their own words in the Studio. */
export const KEY_ERRORS = [
  "vault_off",
  "invalid_key",
  "unsafe_permissions",
  "not_read_only",
  "account_not_supported",
  "nonce_conflict",
  "cannot_read",
  "unknown_permissions",
  "venue_refused",
  "rate_limited",
  "region_blocked",
  "venue_unreachable",
  "query_incomplete",
  "report_pending",
  "too_many_tests",
  "unknown_venue",
  "signed_out",
] as const;

/** Reads a test or save answer (`{ ok, canRead, canTrade, canWithdraw }` or `{ error, refused }`). */
export function keyOutcome(body: unknown, status: number, mode: "test" | "save"): KeyOutcome {
  const b = (body ?? {}) as Record<string, unknown>;
  const refused = Array.isArray(b.refused) ? b.refused.filter(str) : [];
  if (b.ok === true) {
    if (mode === "save") return { tone: "ok", key: "saved", refused };
    if (b.canWithdraw === true) return { tone: "problem", key: "unsafe_permissions", refused };
    return {
      tone: b.canTrade === true ? "warn" : "ok",
      key: b.canTrade ? "worksTrade" : "works",
      refused,
    };
  }
  let code = str(b.error) ? b.error : status === 401 ? "signed_out" : "failed";
  if (status === 503 && code !== "rate_limited") code = "vault_off";
  const known = (KEY_ERRORS as readonly string[]).includes(code);
  return { tone: "problem", key: known ? code : "failed", refused };
}

/** Plain words for venue permission names, e.g. "enableWithdrawals" → "withdrawals". */
export function permissionWords(names: readonly string[]): string {
  const words: Record<string, string> = {
    enableWithdrawals: "withdrawals",
    enableInternalTransfer: "internal transfer",
    permitsUniversalTransfer: "universal transfer",
    withdraw: "withdrawals",
    Withdraw: "withdrawals",
    "withdraw-funds": "withdrawals",
    "add-withdraw-address": "withdrawal addresses",
    "update-withdraw-address": "withdrawal addresses",
    AccountTransfer: "transfers",
    SubMemberTransfer: "transfers",
  };
  return [...new Set(names.map((n) => words[n] ?? n))].join(", ");
}

/** The two-letter country from `GET /account/profile`, or null. */
export function countryOf(body: unknown): string | null {
  const c = (body as { country?: unknown } | null)?.country;
  return typeof c === "string" && /^[A-Za-z]{2}$/.test(c) ? c.toUpperCase() : null;
}

/** True when `GET /countries/:CC` has any real-money level on. */
export function realOnIn(body: unknown): boolean {
  const b = (body ?? {}) as Record<string, unknown>;
  return b.realA01 === true || b.realA2 === true || b.realA3 === true;
}

/** True when `GET /account/mandates` lists an active mandate. */
export function hasMandate(body: unknown): boolean {
  const a = (body as { active?: unknown } | null)?.active;
  return Array.isArray(a) ? a.length > 0 : Boolean(a);
}

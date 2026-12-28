// Paper session: one
// `PaperAccount` for the whole app, saved in this browser, priced by the read-only live feeds.
// The feeds give bars, not bid and ask, so every quote is the last price and fills are marked
// "reference price" by the package. Money rules come from TradeGlot ID when signed in, else the
// package defaults. Nothing here can reach a venue or broker: the package has no such path.
import {
  PaperAccount,
  loadAccount as loadPaper,
  saveAccount,
  type Rules,
  type StorageLike,
} from "@glot-studio/paper";
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { LIVE_PREFIX, directMarkets, liveMarket, referenceMarkets } from "../run/live";
import { WatchFeeds } from "../run/watch-feeds";
import { paperSymbolOf } from "./paper-math";

/** Which live market prices each paper symbol (`BTCUSDT` → `live:binance:BTCUSDT`). */
export const SOURCES_KEY = "glot.paper.sources";
/** "1" when the person's own paper orders are free of the money rules, on this device. */
export const FREE_KEY = "glot.hand.free";

function browserStorage(): StorageLike | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Paper symbol of a chart data value, or null for project files and unknown markets. */
export function paperSymbol(value: string | null): string | null {
  if (!value?.startsWith(LIVE_PREFIX)) return null;
  const m = liveMarket(value);
  return m ? paperSymbolOf(m.query, m.source) : null;
}

/** Known rule fields of an ID answer, checked by type; anything else is dropped. */
export function rulesFromId(body: unknown): Partial<Rules> {
  const src = (body as { rules?: Record<string, unknown> } | null)?.rules ?? {};
  const out: Partial<Rules> = {};
  for (const k of [
    "maxRiskPct",
    "maxLots",
    "dailyLossPct",
    "maxOpen",
    "pauseDrawdownPct",
  ] as const) {
    const v = src[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = v;
  }
  if (typeof src.requireStop === "boolean") out.requireStop = src.requireStop;
  return out;
}

export class PaperSession {
  readonly account: PaperAccount;
  private readonly feeds = new WatchFeeds();
  private readonly sources: Map<string, string>;
  private readonly scales = new Map<string, number>();
  private readonly subs = new Set<() => void>();
  private focusValue: string | null = null;
  /** Symbols priced for a draft card or a price answer, newest last (at most 3). */
  private extra: string[] = [];
  /** Chart values kept priced for price alerts and the alert form. */
  private watched: string[] = [];
  private readonly quoteSubs = new Set<(value: string, last: number) => void>();
  /** "account" once the person's own money rules are in use. */
  rulesFrom: "default" | "account" = "default";

  constructor(private readonly storage: StorageLike | null = browserStorage()) {
    const state = storage ? loadPaper(storage) : undefined;
    this.account = new PaperAccount({ clock: () => Date.now(), state });
    this.account.setFree(this.readFree());
    this.sources = new Map(this.readSources());
    this.account.subscribe(() => {
      this.save();
      this.syncFeeds();
      this.emit();
    });
    this.feeds.onUpdate = (v) => this.quoteFrom(v);
    this.syncFeeds();
  }

  /** Called on every account change and every quote. */
  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** The chart's data value; the ticket trades its symbol. */
  focus(value: string | null): void {
    this.focusValue = value;
    const symbol = paperSymbol(value);
    if (symbol && value && !this.held(symbol)) this.sources.set(symbol, value);
    this.syncFeeds();
    this.emit();
  }

  /** Paper symbol the ticket shows, or null (a project file or an unknown market). */
  get ticketSymbol(): string | null {
    return paperSymbol(this.focusValue);
  }

  /** Chart data value that prices `symbol`, for selecting it on the chart. */
  valueOf(symbol: string): string | null {
    return this.sources.get(symbol) ?? this.guessValue(symbol);
  }

  /** Decimal places of the symbol's prices (2 until its feed resolves). */
  scale(symbol: string): number {
    return this.scales.get(symbol) ?? 2;
  }

  /** Re-runs the feeds once the relay's markets are known. */
  syncFeeds(): void {
    const want = new Set<string>();
    for (const s of this.heldSymbols()) {
      const v = this.valueOf(s);
      if (v) want.add(v);
    }
    for (const s of [this.ticketSymbol, ...this.extra]) {
      const v = s ? this.valueOf(s) : null;
      if (v) want.add(v);
    }
    for (const v of this.watched) want.add(v);
    this.feeds.sync([...want]);
  }

  /** Keeps feeds running for these chart values (price alerts), besides the account's own. */
  watch(values: readonly string[]): void {
    const next = [...new Set(values)];
    if (next.join("\n") === this.watched.join("\n")) return;
    this.watched = next;
    this.syncFeeds();
  }

  /** Called with the chart value and last price of every quote of every running feed. */
  onQuote(fn: (value: string, last: number) => void): () => void {
    this.quoteSubs.add(fn);
    return () => this.quoteSubs.delete(fn);
  }

  /** Keeps a price coming for `symbol` (a draft card or a price answer); false without a market. */
  price(symbol: string): boolean {
    if (!this.valueOf(symbol)) return false;
    this.extra = [...this.extra.filter((s) => s !== symbol), symbol].slice(-3);
    this.syncFeeds();
    return true;
  }

  /** The last price of `symbol`, waiting up to `ms` for its first quote; null without one. */
  whenQuoted(symbol: string, ms = 3000): Promise<number | null> {
    const now = () => this.account.quote(symbol)?.last ?? null;
    if (now() !== null || !this.price(symbol)) return Promise.resolve(now());
    return new Promise((done) => {
      const stop = this.subscribe(() => {
        if (now() === null) return;
        stop();
        clearTimeout(timer);
        done(now());
      });
      const timer = setTimeout(() => (stop(), done(now())), ms);
    });
  }

  /** Signed in: the person's money rules from TradeGlot ID. Failures keep the defaults. */
  async loadRules(): Promise<void> {
    try {
      const me = await loadAccount();
      if (!me.user) return;
      const rules = rulesFromId(await accountApi("account/money-rules"));
      if (!Object.keys(rules).length) return;
      this.rulesFrom = "account";
      const now = this.account.rules;
      const differs = (Object.keys(rules) as (keyof Rules)[]).some((k) => rules[k] !== now[k]);
      if (differs) this.account.setRules(rules);
      else this.emit();
    } catch {
      // not signed in or ID unreachable: package defaults stay
    }
  }

  /** Rules TradeGlot ID just confirmed (the Portfolio rules editor). */
  applyRules(rules: Partial<Rules>): void {
    this.rulesFrom = "account";
    this.account.setRules(rules);
  }

  /** Own orders free of the money rules, or by them again; kept on this device. Bots keep the rules. */
  setFree(free: boolean): void {
    try {
      this.storage?.setItem(FREE_KEY, free ? "1" : "0");
    } catch {
      // not remembered this time
    }
    this.account.setFree(free);
  }

  private readFree(): boolean {
    try {
      return this.storage?.getItem(FREE_KEY) === "1";
    } catch {
      return false;
    }
  }

  private held(symbol: string): boolean {
    return this.heldSymbols().has(symbol);
  }

  private heldSymbols(): Set<string> {
    const st = this.account.state();
    return new Set([...st.positions, ...st.pending].map((p) => p.symbol));
  }

  /** A live market for a held symbol whose source was not remembered; reference markets first. */
  private guessValue(symbol: string): string | null {
    const m = [...referenceMarkets, ...directMarkets()].find(
      (x) => paperSymbolOf(x.query, x.source) === symbol,
    );
    return m ? LIVE_PREFIX + m.id : null;
  }

  private quoteFrom(value: string): void {
    const symbol = paperSymbol(value);
    const last = this.feeds.bars(value).at(-1);
    if (!symbol || !last) return;
    const price = Number(last.close);
    if (!Number.isFinite(price)) return;
    for (const fn of this.quoteSubs) fn(value, price);
    // Orders placed before Kraken pairs carried the exchange's name keep their remembered source.
    const priced = [...new Set([symbol, ...this.heldSymbols()])].filter(
      (s) => this.valueOf(s) === value,
    );
    if (!priced.length) return;
    const scale = this.feeds.scale(value) || (last.close.split(".")[1]?.length ?? 2);
    for (const s of priced) {
      this.scales.set(s, scale);
      this.account.onQuote(s, { bid: null, ask: null, last: price, at: Date.now() });
    }
    this.emit();
  }

  private readSources(): [string, string][] {
    try {
      const raw = JSON.parse(this.storage?.getItem(SOURCES_KEY) ?? "{}") as Record<string, unknown>;
      return Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string");
    } catch {
      return [];
    }
  }

  private save(): void {
    if (!this.storage) return;
    try {
      saveAccount(this.storage, this.account.state());
      const held = this.heldSymbols();
      const keep = Object.fromEntries([...this.sources].filter(([s]) => held.has(s)));
      this.storage.setItem(SOURCES_KEY, JSON.stringify(keep));
    } catch {
      // storage full or blocked: the account lives on in memory for this visit
    }
  }

  private emit(): void {
    for (const fn of this.subs) fn();
  }
}

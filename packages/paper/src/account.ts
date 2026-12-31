// Paper account on live quotes: market and pending orders, stop and target, partial close.
// Never sends anything anywhere: there is no venue or broker path in this package.

import { checkDraft, checkProtect, describeLine, isFree, type GateResult } from "./gate";
import { Journal, mergeJournals, type NewEntry } from "./journal";
import { freshState, type PaperState } from "./store";
import { exitPrice, isNum, money, pick, pnlAt, round2, utcDay, word } from "./prices";
import type {
  Closed,
  CloseReason,
  Draft,
  EquityDay,
  Pending,
  Position,
  Quote,
  Rules,
} from "./types";

export { exitPrice, pnlAt } from "./prices";

/** Daily equity points kept in the state (about four months). */
export const MAX_EQUITY_DAYS = 120;

export interface AccountOptions {
  /** Milliseconds since the epoch; the account never reads the system clock itself. */
  clock: () => number;
  state?: PaperState;
  /** Trading-day key of a time; default: the UTC date. */
  dayOf?: (ms: number) => string;
}

export interface PlaceResult {
  ok: boolean;
  gate: GateResult;
  id: number | null;
}

export type CloseError = "notOpen" | "noPrice" | "tooSmall";
export interface CloseResult {
  ok: boolean;
  error: CloseError | null;
  closed: Closed | null;
}

export interface ModifyResult {
  ok: boolean;
  error: "notFound" | null;
  gate: GateResult | null;
}

export class PaperAccount {
  #state: PaperState;
  #journal: Journal;
  readonly #quotes = new Map<string, Quote>();
  readonly #subs = new Set<() => void>();
  #free = false;
  readonly #clock: () => number;
  readonly #dayOf: (ms: number) => string;

  constructor(options: AccountOptions) {
    this.#clock = options.clock;
    this.#dayOf = options.dayOf ?? utcDay;
    this.#state = structuredClone(options.state ?? freshState());
    this.#journal = new Journal(this.#state.journal);
  }

  /** A copy of the whole state, ready for `saveAccount`. */
  state(): PaperState {
    return structuredClone({ ...this.#state, journal: [...this.#journal.entries()] });
  }

  get rules(): Readonly<Rules> {
    return this.#state.rules;
  }

  /** Whether orders the person sends by hand are free of the money rules. */
  get free(): boolean {
    return this.#free;
  }

  /** The person's choice for this device; it is not part of the saved state. Bots keep the rules. */
  setFree(free: boolean): void {
    if (free === this.#free) return;
    this.#free = free;
    this.#emit();
  }

  journal() {
    return this.#journal.entries();
  }

  quote(symbol: string): Quote | null {
    return this.#quotes.get(symbol) ?? null;
  }

  subscribe(fn: () => void): () => void {
    this.#subs.add(fn);
    return () => this.#subs.delete(fn);
  }

  equity(): number {
    const open = this.#state.positions.reduce((sum, p) => {
      const price = exitPrice(p.side, this.#quotes.get(p.symbol));
      return price === null ? sum : sum + pnlAt(p, price);
    }, 0);
    return round2(this.#state.balance + open);
  }

  /**
   * Equity at the start of today. When the date changed a new day starts: the equity now without
   * what closed or opened today.
   */
  dayStartEquity(): number {
    const key = this.#dayOf(this.#clock());
    if (!this.#state.day || this.#state.day.key !== key) {
      const { history, positions, balance } = this.#state;
      const closed = history.reduce((s, h) => (this.#dayOf(h.closedAt) === key ? s + h.pnl : s), 0);
      const older = positions.reduce((s, p) => {
        const price = exitPrice(p.side, this.#quotes.get(p.symbol));
        return price === null || this.#dayOf(p.openedAt) === key ? s : s + pnlAt(p, price);
      }, 0);
      this.#state.day = { key, startEquity: round2(balance - closed + older) };
    }
    return this.#state.day.startEquity;
  }

  /** Highest equity seen, for the drawdown rule; raised to the equity now when that is higher. */
  peakEquity(): number {
    const e = this.equity();
    if (!(isNum(this.#state.peak) && this.#state.peak >= e)) this.#state.peak = e;
    return this.#state.peak;
  }

  /** Equity at the first quote of each trading day, oldest first (the Portfolio curve). */
  equityDays(): readonly EquityDay[] {
    return [...(this.#state.days ?? [])];
  }

  /**
   * Replace the state with one saved elsewhere (another device); subscribers hear it. Nothing
   * leaves the journal: entries this account has that `state` lacks stay, the others are added.
   * `keepRules` keeps the rules in use (they come from TradeGlot ID when signed in). `without`:
   * ids of lines never sent whose close did not count (`uncountedCloses`); only those go.
   */
  restore(state: PaperState, keepRules = false, without: ReadonlySet<number> = new Set()): void {
    const kept = this.#journal.entries().filter((e) => !without.has(e.id));
    const merged = mergeJournals(kept, state.journal);
    const rules = keepRules ? this.#state.rules : { ...this.#state.rules, ...state.rules };
    this.#state = { ...structuredClone(state), rules, journal: [] };
    this.#journal = new Journal(merged);
    this.#emit();
  }

  /** Run the gate on a draft without placing it. `except` leaves one pending order out. */
  check(draft: Draft, except?: number): GateResult {
    return checkDraft(draft, {
      rules: this.#state.rules,
      equity: this.equity(),
      dayStartEquity: this.dayStartEquity(),
      peakEquity: this.peakEquity(),
      open: this.#state.positions,
      pending: this.#state.pending.filter((o) => o.id !== except),
      quote: this.quote(draft.symbol),
      free: this.#free,
    });
  }

  place(draft: Draft): PlaceResult {
    const gate = this.check(draft);
    const label = `${word(draft.side)} ${draft.lots} ${draft.symbol}`;
    const facts = { side: draft.side, lots: draft.lots, symbol: draft.symbol };
    if (!gate.ok || gate.entry === null) {
      const failed = gate.lines.filter((l) => !l.ok);
      const reasons = failed.map(describeLine);
      const block = failed.find((l) => l.reason !== "noStop")?.key ?? failed[0]?.key ?? "price";
      this.#log(
        { kind: "blocked", source: draft.source, ...facts, block, ref: null },
        `Blocked: ${label}. ${reasons.join("; ")}`,
      );
      this.#emit();
      return { ok: false, gate, id: null };
    }
    const id = this.#state.seq++;
    const base = {
      id,
      symbol: draft.symbol,
      side: draft.side,
      lots: draft.lots,
      sl: draft.sl ?? null,
      tp: draft.tp ?? null,
      source: draft.source,
    };
    if (draft.type === "market") {
      const q = this.quote(draft.symbol);
      const sidePrice = draft.side === "BUY" ? q?.ask : q?.bid;
      const basis = isNum(sidePrice) ? "quote" : "reference";
      this.#state.positions.push({ ...base, entry: gate.entry, openedAt: this.#clock(), basis });
      const ref = basis === "reference" ? " (reference price)" : "";
      this.#log(
        { kind: "fill", source: draft.source, ...facts, price: gate.entry, ref: id },
        `Paper fill: ${label} @ ${gate.entry}${ref}`,
      );
    } else {
      this.#state.pending.push({
        ...base,
        type: draft.type,
        price: gate.entry,
        placedAt: this.#clock(),
      });
      this.#log(
        { kind: "pending", source: draft.source, ...facts, price: gate.entry, ref: id },
        `Paper ${draft.type} order: ${label} @ ${gate.entry}`,
      );
    }
    this.#emit();
    return { ok: true, gate, id };
  }

  /** A new quote: stops and targets of open positions first, then pending orders. */
  onQuote(symbol: string, quote: Quote): void {
    this.#quotes.set(symbol, quote);
    this.peakEquity();
    this.#snapshot();
    let changed = false;
    for (const p of this.#state.positions.filter((x) => x.symbol === symbol)) {
      const price = exitPrice(p.side, quote);
      if (price === null) continue;
      const b = p.side === "BUY";
      if (p.sl !== null && (b ? price <= p.sl : price >= p.sl))
        changed = this.#close(p, p.lots, "stop", p.sl, p.source) !== null || changed;
      else if (p.tp !== null && (b ? price >= p.tp : price <= p.tp))
        changed = this.#close(p, p.lots, "target", p.tp, p.source) !== null || changed;
    }
    for (const o of this.#state.pending.filter((x) => x.symbol === symbol)) {
      if (this.#triggered(o, quote)) {
        this.#fillPending(o);
        changed = true;
      }
    }
    if (changed) this.#emit();
  }

  /** Close a position, or `lots` of it (rounded to 0.01). The daily-loss rule never blocks a close. */
  close(id: number, lots?: number): CloseResult {
    const p = this.#state.positions.find((x) => x.id === id);
    if (!p) return { ok: false, error: "notOpen", closed: null };
    const price = exitPrice(p.side, this.#quotes.get(p.symbol));
    if (price === null) return { ok: false, error: "noPrice", closed: null };
    let part = lots === undefined ? p.lots : Math.round(lots * 100) / 100;
    if (part >= p.lots) part = p.lots;
    const rest = round2(p.lots - part);
    if (part < 0.01 || (rest > 0 && rest < 0.01))
      return { ok: false, error: "tooSmall", closed: null };
    const closed = this.#close(p, part, part === p.lots ? "manual" : "partial", price, "me");
    this.#emit();
    return { ok: true, error: null, closed };
  }

  /** Close every open position that has a price; returns how many closed. */
  closeAll(): number {
    let n = 0;
    for (const p of [...this.#state.positions]) {
      const price = exitPrice(p.side, this.#quotes.get(p.symbol));
      if (price !== null && this.#close(p, p.lots, "closeAll", price, "me")) n++;
    }
    this.#emit();
    return n;
  }

  cancel(id: number): boolean {
    const o = this.#state.pending.find((x) => x.id === id);
    if (!o) return false;
    this.#state.pending = this.#state.pending.filter((x) => x !== o);
    this.#log(
      { kind: "cancel", source: "me", ...pick(o), ref: id },
      `Cancelled paper ${o.type} order: ${word(o.side)} ${o.lots} ${o.symbol} @ ${o.price}`,
    );
    this.#emit();
    return true;
  }

  /** Change stop and target of a position, or price, stop and target of a pending order; the gate runs again. */
  modify(
    id: number,
    changes: { price?: number; sl?: number | null; tp?: number | null },
  ): ModifyResult {
    const p = this.#state.positions.find((x) => x.id === id);
    if (p) {
      const levels = {
        sl: changes.sl === undefined ? p.sl : changes.sl,
        tp: changes.tp === undefined ? p.tp : changes.tp,
      };
      const gate = checkProtect(
        p.side,
        levels,
        exitPrice(p.side, this.#quotes.get(p.symbol)),
        isFree(p, this.#free) ? { ...this.#state.rules, requireStop: false } : this.#state.rules,
      );
      if (!gate.ok) return { ok: false, error: null, gate };
      Object.assign(p, levels);
      this.#log(
        { kind: "modify", source: "me", symbol: p.symbol, ref: id },
        `Moved stop/target of ${word(p.side)} ${p.lots} ${p.symbol}: stop ${p.sl ?? "none"}, target ${p.tp ?? "none"}`,
      );
      this.#emit();
      return { ok: true, error: null, gate };
    }
    const o = this.#state.pending.find((x) => x.id === id);
    if (!o) return { ok: false, error: "notFound", gate: null };
    return this.#modifyPending(o, changes);
  }

  setRules(rules: Partial<Rules>): void {
    this.#state.rules = { ...this.#state.rules, ...rules };
    this.#log({ kind: "rules", source: "me", ref: null }, "Money rules changed");
    this.#emit();
  }

  /** Start again at 10,000.00 USD. The journal keeps its history and records the reset. */
  reset(): void {
    const next = freshState(this.#state.rules);
    this.#state = { ...next, seq: this.#state.seq };
    this.#log(
      { kind: "reset", source: "me", ref: null },
      `Paper account reset to ${money(next.balance)} USD`,
    );
    this.#emit();
  }

  #modifyPending(
    o: Pending,
    changes: { price?: number; sl?: number | null; tp?: number | null },
  ): ModifyResult {
    const next = {
      price: changes.price ?? o.price,
      sl: changes.sl === undefined ? o.sl : changes.sl,
      tp: changes.tp === undefined ? o.tp : changes.tp,
    };
    const draft: Draft = {
      symbol: o.symbol,
      side: o.side,
      type: o.type,
      lots: o.lots,
      price: next.price,
      sl: next.sl ?? undefined,
      tp: next.tp ?? undefined,
      source: o.source,
    };
    const gate = this.check(draft, o.id);
    if (!gate.ok) return { ok: false, error: null, gate };
    Object.assign(o, next);
    this.#log(
      { kind: "modify", source: "me", symbol: o.symbol, ref: o.id },
      `Changed paper ${o.type} order: ${word(o.side)} ${o.lots} ${o.symbol} @ ${o.price}`,
    );
    this.#emit();
    return { ok: true, error: null, gate };
  }

  #triggered(o: Pending, quote: Quote): boolean {
    // A buy fills against the ask, a sell against the bid; the last price when those are missing.
    const raw = o.side === "BUY" ? quote.ask : quote.bid;
    const p = isNum(raw) ? raw : isNum(quote.last) ? quote.last : null;
    if (p === null) return false;
    const b = o.side === "BUY";
    return o.type === "limit" ? (b ? p <= o.price : p >= o.price) : b ? p >= o.price : p <= o.price;
  }

  #fillPending(o: Pending): void {
    this.#state.pending = this.#state.pending.filter((x) => x !== o);
    // Fields only the server or the phone knows (the bot session, a phone order's mark) stay on it.
    const { price, ...rest } = o;
    const p = { ...rest, entry: price, openedAt: this.#clock(), basis: "quote" as const };
    Reflect.deleteProperty(p, "type");
    Reflect.deleteProperty(p, "placedAt");
    this.#state.positions.push(p);
    this.#log(
      { kind: "fill", source: o.source, ...pick(o), ref: o.id },
      `Paper ${o.type} order filled: ${word(o.side)} ${o.lots} ${o.symbol} @ ${price}`,
    );
  }

  #close(
    p: Position,
    lots: number,
    reason: CloseReason,
    price: number,
    source: Position["source"],
  ): Closed | null {
    const pnl = round2(pnlAt({ ...p, lots }, price));
    this.#state.balance = round2(this.#state.balance + pnl);
    const rest = round2(p.lots - lots);
    if (rest > 0) p.lots = rest;
    else this.#state.positions = this.#state.positions.filter((x) => x !== p);
    const closed: Closed = { ...p, lots, exit: price, pnl, closedAt: this.#clock(), reason };
    this.#state.history.push(closed);
    const sign = pnl >= 0 ? "+" : "";
    this.#log(
      { kind: "close", source, symbol: p.symbol, side: p.side, lots, price, pnl, ref: p.id },
      `Closed ${word(p.side)} ${lots} ${p.symbol} @ ${price} (${reason}): ${sign}${money(pnl)} USD`,
    );
    return closed;
  }

  /** The day's first equity point; saved with the next change. */
  #snapshot(): void {
    const day = this.#dayOf(this.#clock());
    const days = (this.#state.days ??= []);
    if (days.at(-1)?.day === day) return;
    days.push({ day, equity: this.equity() });
    if (days.length > MAX_EQUITY_DAYS) days.splice(0, days.length - MAX_EQUITY_DAYS);
  }

  #log(entry: Omit<NewEntry, "at" | "text">, text: string): void {
    this.#journal.append({ ...entry, at: this.#clock(), text });
  }

  #emit(): void {
    for (const fn of this.#subs) fn();
  }
}

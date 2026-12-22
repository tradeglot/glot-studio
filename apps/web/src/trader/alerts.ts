// Price alerts in the browser ported
// from the phone app's `alerts.js`): crosses above or below a price, checked on every quote the
// Studio already receives, only while it is open. One-shot by default; a repeating alert fires
// again each time the price crosses the level anew. Kept in this browser under `glot.alerts.v1`.
// No DOM, no clock of its own; an alert never places an order.

export const ALERTS_KEY = "glot.alerts.v1";
export const ALERTS_MAX = 100;

export type AlertDir = "above" | "below";

export interface PriceAlert {
  id: string;
  /** Paper symbol shown to the person (`BTCUSDT`). */
  symbol: string;
  /** Chart data value whose quotes it watches (`live:binance:BTCUSDT`). */
  value: string;
  dir: AlertDir;
  price: number;
  note: string;
  repeat: boolean;
  created: number;
  /** Last time it fired, or null. */
  hit: number | null;
  /** False once a one-shot alert has fired. */
  active: boolean;
  /**
   * Its copy in TradeGlot ID when signed in (`server-alerts.ts`): the ID alert id, null when it
   * stays in this browser only (refused, or a repeating alert), absent while not yet tried.
   */
  serverId?: string | null;
}

export interface NewAlert {
  symbol: string;
  value: string;
  dir: AlertDir;
  price: number;
  note?: string;
  repeat?: boolean;
}

export type AddError = "price" | "symbol" | "already";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** True when a move from `prev` to `last` crosses `price` in direction `dir`. */
export function crosses(dir: AlertDir, price: number, prev: number, last: number): boolean {
  return dir === "above" ? prev < price && last >= price : prev > price && last <= price;
}

/** The direction a level lies in from the current price; null when equal or unknown. */
export function dirFrom(price: number, current: number | null): AlertDir | null {
  if (current === null || price === current) return null;
  return price > current ? "above" : "below";
}

const isAlert = (a: unknown): a is PriceAlert => {
  const x = a as PriceAlert;
  return (
    Boolean(x) &&
    typeof x.id === "string" &&
    typeof x.symbol === "string" &&
    typeof x.value === "string" &&
    (x.dir === "above" || x.dir === "below") &&
    typeof x.price === "number" &&
    Number.isFinite(x.price)
  );
};

function normalize(a: PriceAlert): PriceAlert {
  return {
    ...a,
    note: typeof a.note === "string" ? a.note : "",
    repeat: a.repeat === true,
    created: typeof a.created === "number" ? a.created : 0,
    hit: typeof a.hit === "number" ? a.hit : null,
    active: a.active !== false,
    ...(typeof a.serverId === "string" || a.serverId === null ? { serverId: a.serverId } : {}),
  };
}

export class AlertBook {
  private alerts: PriceAlert[];
  /** Last quote seen per chart value; the next quote is compared with it. */
  private readonly prev = new Map<string, number>();
  private readonly subs = new Set<() => void>();
  private readonly hitSubs = new Set<(a: PriceAlert, price: number) => void>();
  private seq = 0;

  constructor(
    private readonly storage: StorageLike | null,
    private readonly clock: () => number = () => Date.now(),
  ) {
    this.alerts = this.load();
  }

  list(): readonly PriceAlert[] {
    return this.alerts;
  }

  /** Chart values with an active alert (their feeds should run). */
  values(): string[] {
    return [...new Set(this.alerts.filter((a) => a.active).map((a) => a.value))];
  }

  /** Active alerts of a chart value, for chart markers. */
  activeFor(value: string): PriceAlert[] {
    return this.alerts.filter((a) => a.active && a.value === value);
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  onHit(fn: (a: PriceAlert, price: number) => void): () => void {
    this.hitSubs.add(fn);
    return () => this.hitSubs.delete(fn);
  }

  /**
   * Adds an alert. `current` is the last price when known: a level the price is already beyond
   * is refused, and the current price becomes the first point a crossing is measured from.
   */
  add(n: NewAlert, current: number | null): PriceAlert | AddError {
    if (!n.symbol || !n.value) return "symbol";
    if (!Number.isFinite(n.price) || n.price <= 0) return "price";
    if (current !== null && (n.dir === "above" ? current >= n.price : current <= n.price))
      return "already";
    const now = this.clock();
    const a: PriceAlert = {
      id: `${now.toString(36)}-${(this.seq++).toString(36)}`,
      symbol: n.symbol,
      value: n.value,
      dir: n.dir,
      price: n.price,
      note: (n.note ?? "").trim().slice(0, 140),
      repeat: n.repeat === true,
      created: now,
      hit: null,
      active: true,
    };
    if (current !== null && !this.prev.has(n.value)) this.prev.set(n.value, current);
    this.alerts = [a, ...this.alerts].slice(0, ALERTS_MAX);
    this.save();
    return a;
  }

  remove(id: string): void {
    this.alerts = this.alerts.filter((a) => a.id !== id);
    this.save();
  }

  /** Takes an alert made on another device (its copy in TradeGlot ID is `serverId`). */
  adopt(n: NewAlert & { serverId: string; created: number }): void {
    const a = normalize({ ...n, id: n.serverId, note: n.note ?? "", hit: null } as PriceAlert);
    this.alerts = [a, ...this.alerts].slice(0, ALERTS_MAX);
    this.save();
  }

  /** The server saw the price cross while this Studio was closed. */
  markHit(id: string, at: number): void {
    const a = this.alerts.find((x) => x.id === id);
    if (!a?.active) return;
    a.active = false;
    a.hit = at;
    this.save();
  }

  /** Records the alert's copy in TradeGlot ID (`null`: this browser only). */
  setServerId(id: string, serverId: string | null): void {
    const a = this.alerts.find((x) => x.id === id);
    if (!a || a.serverId === serverId) return;
    a.serverId = serverId;
    this.save();
  }

  /** Turns a fired one-shot alert on again (the next crossing fires it). */
  rearm(id: string): void {
    const a = this.alerts.find((x) => x.id === id);
    if (!a || a.active) return;
    a.active = true;
    delete a.serverId; // the server copy fired once; a new one is made on the next sync
    this.save();
  }

  /** Checks the alerts of `value` against a new last price; returns the ones that fired. */
  onQuote(value: string, last: number): PriceAlert[] {
    if (!Number.isFinite(last)) return [];
    const prev = this.prev.get(value);
    this.prev.set(value, last);
    if (prev === undefined || prev === last) return [];
    const fired: PriceAlert[] = [];
    for (const a of this.alerts) {
      if (!a.active || a.value !== value || !crosses(a.dir, a.price, prev, last)) continue;
      a.hit = this.clock();
      if (!a.repeat) a.active = false;
      fired.push(a);
    }
    if (!fired.length) return fired;
    this.save();
    for (const a of fired) for (const fn of this.hitSubs) fn(a, last);
    return fired;
  }

  private load(): PriceAlert[] {
    try {
      const raw: unknown = JSON.parse(this.storage?.getItem(ALERTS_KEY) ?? "[]");
      return Array.isArray(raw) ? raw.filter(isAlert).map(normalize).slice(0, ALERTS_MAX) : [];
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(ALERTS_KEY, JSON.stringify(this.alerts));
    } catch {
      // storage full or blocked: alerts live on for this visit
    }
    for (const fn of this.subs) fn();
  }
}

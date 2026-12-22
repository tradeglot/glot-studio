// Price alerts mirrored in TradeGlot ID when signed in (K6: `/api/account/alerts`), so an alert can
// notify by push after this tab is closed. The browser book (`alerts.ts`) stays the source of what
// the person sees and keeps working signed out. Each active one-shot alert gets one server copy;
// repeating alerts stay in this browser (a server alert fires once). Removing an alert here
// removes its copy. Alerts made, removed or fired elsewhere (the phone app, the server's own check)
// arrive with `pull`, at the start and when the window gets focus. A symbol ID does not price (a direct exchange feed) stays local, quietly.
// Alerts only notify; nothing here places or drafts an order.
import { AccountError, type accountApi } from "../account/api";
import type { AlertBook, PriceAlert } from "./alerts";

/** Errors after which the alert stays in this browser only (no retry). */
const LOCAL_ONLY = new Set([
  "unknown_symbol",
  "invalid_symbol",
  "invalid_price",
  "too_many_alerts",
  "note_too_long",
]);

interface ServerAlert {
  id: string;
  name: string;
  op: "above" | "below";
  price: string;
  note: string;
  createdAt: number;
  firedAt: number | null;
}

export class ServerAlerts {
  /** Server ids seen on the book's alerts at the last sync. */
  private known = new Set<string>();
  private busy = false;
  private again = false;
  private on = false;

  constructor(
    private readonly book: AlertBook,
    private readonly api: typeof accountApi,
    /** Decimals of an alert's market, for the decimal string ID wants. */
    private readonly scale: (value: string) => number,
    /** Chart value for a symbol name of an alert made elsewhere; null when it has no market here. */
    private readonly valueOf: (symbol: string) => string | null = () => null,
  ) {
    for (const a of book.list()) if (a.serverId) this.known.add(a.serverId);
  }

  /** Starts mirroring (signed in). Returns a promise for the first pass, for tests. */
  start(): Promise<void> {
    this.on = true;
    this.book.subscribe(() => void this.sync());
    return this.pull();
  }

  /** Reads the account's alerts, then runs a pass. */
  async pull(): Promise<void> {
    if (this.on && !this.busy) {
      this.busy = true;
      try {
        const r = await this.api<{ alerts?: ServerAlert[] }>("account/alerts");
        if (Array.isArray(r.alerts)) this.take(r.alerts);
      } catch {
        // offline: what is here stays
      } finally {
        this.busy = false;
      }
    }
    await this.sync();
  }

  private take(remote: ServerAlert[]): void {
    const there = new Map(remote.map((a) => [a.id, a]));
    const held = new Set<string>();
    for (const a of [...this.book.list()]) {
      if (!a.serverId) continue;
      held.add(a.serverId);
      const s = there.get(a.serverId);
      if (s?.firedAt) this.book.markHit(a.id, s.firedAt);
      else if (!s && a.active) {
        this.known.delete(a.serverId);
        this.book.remove(a.id);
      }
    }
    for (const s of remote) {
      if (s.firedAt || held.has(s.id) || this.known.has(s.id)) continue;
      const value = this.valueOf(s.name);
      if (!value) continue;
      this.known.add(s.id);
      const { name: symbol, op: dir, note, createdAt: created, id: serverId } = s;
      this.book.adopt({ symbol, value, dir, price: Number(s.price), note, created, serverId });
    }
  }

  /** One pass: delete copies whose alert is gone, create copies for new one-shot alerts. */
  async sync(): Promise<void> {
    if (!this.on) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      const alerts = this.book.list();
      const live = new Set(alerts.map((a) => a.serverId).filter((x): x is string => Boolean(x)));
      for (const id of [...this.known].filter((x) => !live.has(x))) await this.remove(id);
      for (const a of alerts.filter((x) => x.serverId === undefined)) await this.create(a);
    } finally {
      this.busy = false;
    }
    if (this.again) {
      this.again = false;
      await this.sync();
    }
  }

  private async remove(id: string): Promise<void> {
    try {
      await this.api(`account/alerts/${encodeURIComponent(id)}`, { method: "DELETE" });
      this.known.delete(id);
    } catch (e) {
      // gone already: forget it; else try again at the next sync
      if (e instanceof AccountError && e.status === 404) this.known.delete(id);
    }
  }

  private async create(a: PriceAlert): Promise<void> {
    if (a.repeat || !a.active) {
      this.book.setServerId(a.id, null);
      return;
    }
    const body: Record<string, unknown> = {
      symbol: a.symbol,
      op: a.dir,
      price: a.price.toFixed(Math.max(0, this.scale(a.value))),
    };
    if (a.note) body.note = a.note.slice(0, 120);
    try {
      const r = await this.api<{ alert?: { id?: unknown } }>("account/alerts", {
        method: "POST",
        body,
      });
      const id = typeof r.alert?.id === "string" ? r.alert.id : null;
      if (id) this.known.add(id);
      this.book.setServerId(a.id, id);
    } catch (e) {
      if (e instanceof AccountError && LOCAL_ONLY.has(e.code)) this.book.setServerId(a.id, null);
      // other failures (offline, signed out, feed down): left untried for the next sync
    }
  }
}

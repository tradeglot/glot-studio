// One live chart series: history first, then streamed bar updates, with the status states of
// the Markets screen (`data-adapters.md` §3). On a gap or a reconnect it refills the missing
// span with `history`; it never invents bars. Everything it shows is kept in `bars`, so the
// Studio can save what it saw as a data file (the recorder of §4, in its simplest form).
import { TIMEFRAME_MS } from "./timeframes";
import {
  FeedError,
  type BarUpdate,
  type DataAdapter,
  type FeedBar,
  type StatusEvent,
  type Subscription,
  type SymbolEntry,
  type Timeframe,
} from "./types";

export interface LiveFeedOptions {
  /** Bars loaded before streaming (default 500). */
  historyBars?: number;
  /** Bars kept; older ones are dropped (default 2000). */
  maxBars?: number;
  /** No update for this long → `stale` (default 15 s). */
  staleMs?: number;
  /** Reconnect waits, in ms; the last one repeats. */
  backoffMs?: number[];
  now?: () => number;
  timers?: { set(fn: () => void, ms: number): unknown; clear(id: unknown): void };
}

export interface LiveChange {
  /** A new bar was added (the previous one is final). */
  newBar: boolean;
  /** The whole series was replaced or refilled. */
  reset: boolean;
}

const defaultTimers = {
  set: (fn: () => void, ms: number): unknown => setTimeout(fn, ms),
  clear: (id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

export class LiveFeed {
  bars: FeedBar[] = [];
  symbol: SymbolEntry | null = null;
  status: StatusEvent = { state: "connecting" };
  private sub: Subscription | null = null;
  private stopped = false;
  private attempt = 0;
  private lastUpdate = 0;
  private staleTimer: unknown;
  private retryTimer: unknown;
  /** While a gap is refilled, the newest update waits here. */
  private pending: BarUpdate | null = null;
  private refilling = false;
  private changeListeners: ((c: LiveChange) => void)[] = [];
  private statusListeners: ((s: StatusEvent) => void)[] = [];
  private readonly o: Required<LiveFeedOptions>;

  constructor(
    readonly adapter: DataAdapter,
    readonly query: string,
    readonly timeframe: Timeframe,
    opts: LiveFeedOptions = {},
  ) {
    this.o = {
      historyBars: 500,
      maxBars: 2000,
      staleMs: 15_000,
      backoffMs: [1000, 2000, 5000, 10_000, 30_000],
      now: () => Date.now(),
      timers: defaultTimers,
      ...opts,
    };
  }

  onChange(l: (c: LiveChange) => void): void {
    this.changeListeners.push(l);
  }

  onStatus(l: (s: StatusEvent) => void): void {
    this.statusListeners.push(l);
  }

  /** Resolves the symbol, loads history and starts streaming. Rejects with a `FeedError`. */
  async start(): Promise<void> {
    this.setStatus({ state: "connecting" });
    this.symbol = await this.adapter.resolve(this.query);
    if (this.stopped) return;
    const h = await this.adapter.history(this.symbol, this.timeframe, {
      countBack: this.o.historyBars,
    });
    if (this.stopped) return;
    this.bars = h.bars.slice(-this.o.maxBars);
    this.emit({ newBar: false, reset: true });
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.sub?.close();
    this.sub = null;
    this.o.timers.clear(this.staleTimer);
    this.o.timers.clear(this.retryTimer);
  }

  private connect(): void {
    if (this.stopped || !this.symbol) return;
    this.sub = this.adapter.subscribe(this.symbol, this.timeframe, {
      onBar: (u) => this.apply(u),
      onStatus: (s) => {
        if (s.state === "offline") this.retry(s);
        else if (s.state !== "live" || s.quality) this.setStatus(s);
        // `live` is announced on the first bar, so a silent socket stays `connecting`.
      },
    });
  }

  private retry(s: StatusEvent): void {
    this.sub = null;
    this.o.timers.clear(this.staleTimer);
    this.setStatus(s);
    if (this.stopped) return;
    const waits = this.o.backoffMs;
    const ms = waits[Math.min(this.attempt++, waits.length - 1)] ?? 30_000;
    this.retryTimer = this.o.timers.set(() => void this.refill().then(() => this.connect()), ms);
  }

  private apply(u: BarUpdate): void {
    this.attempt = 0;
    this.lastUpdate = this.o.now();
    this.armStale();
    if (this.refilling) {
      this.pending = u;
      return;
    }
    if (this.status.state !== "live" && this.status.state !== "gap")
      this.setStatus({ state: "live" });
    const last = this.bars[this.bars.length - 1];
    const step = TIMEFRAME_MS[this.timeframe];
    const b = u.bar;
    if (!last || b.time === last.time) {
      if (last) this.bars[this.bars.length - 1] = b;
      else this.bars.push(b);
      this.emit({ newBar: !last, reset: false });
    } else if (b.time === last.time + step) {
      this.push(b);
      this.emit({ newBar: true, reset: false });
    } else if (b.time > last.time + step) {
      this.setStatus({ state: "gap", from: last.time + step, to: b.time - step });
      this.refilling = true;
      void this.refill().then(() => {
        this.refilling = false;
        const latest = this.pending ?? u;
        this.pending = null;
        const end = this.bars[this.bars.length - 1];
        if (!end || latest.bar.time > end.time) this.push(latest.bar);
        else if (latest.bar.time === end.time) this.bars[this.bars.length - 1] = latest.bar;
        this.emit({ newBar: true, reset: true });
        this.setStatus({ state: "live" });
      });
    }
    // Older bars than the last one are late duplicates; ignore them.
  }

  /** Loads the bars from the last one held up to now, replacing the last (it may have moved). */
  private async refill(): Promise<void> {
    const last = this.bars[this.bars.length - 1];
    if (!this.symbol || !last) return;
    try {
      const h = await this.adapter.history(this.symbol, this.timeframe, { from: last.time });
      if (this.stopped) return;
      const keep = this.bars.filter((x) => x.time < last.time);
      this.bars = [...keep, ...h.bars.filter((x) => x.time >= last.time)].slice(-this.o.maxBars);
      this.emit({ newBar: false, reset: true });
    } catch (e) {
      if (!(e instanceof FeedError)) throw e;
      // Leave the gap visible; the next reconnect tries again.
    }
  }

  private push(b: FeedBar): void {
    this.bars.push(b);
    if (this.bars.length > this.o.maxBars) this.bars.splice(0, this.bars.length - this.o.maxBars);
  }

  private armStale(): void {
    this.o.timers.clear(this.staleTimer);
    this.staleTimer = this.o.timers.set(() => {
      if (!this.stopped) this.setStatus({ state: "stale", lastUpdate: this.lastUpdate });
    }, this.o.staleMs);
  }

  private setStatus(s: StatusEvent): void {
    this.status = s;
    for (const l of this.statusListeners) l(s);
  }

  private emit(c: LiveChange): void {
    for (const l of this.changeListeners) l(c);
  }
}

/** The bars as a CSV data file in the columns the engine reads (prices as decimal strings). */
export function barsToCsv(bars: FeedBar[]): string {
  const rows = ["time,open,high,low,close,volume"];
  for (const b of bars) rows.push(`${b.time},${b.open},${b.high},${b.low},${b.close},${b.volume}`);
  return rows.join("\n") + "\n";
}

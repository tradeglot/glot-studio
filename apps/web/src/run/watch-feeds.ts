// Live prices for the watchlist (`ui/watchlist.ts`): one small `LiveFeed` per symbol on 15-minute
// bars (about two days, so the bars reach back past 00:00 UTC for the day's open), started when a
// row is shown and stopped when it is removed or the list is hidden. Read-only market data, straight from the browser like the chart's own feed.
import {
  LiveFeed,
  liveAdapter,
  mockNet,
  type FeedBar,
  type StatusEvent,
} from "@glot-studio/data-feed";
import { liveMarket } from "./live";

const TF = "M15";
const BARS = 200;
/** Waits before a feed that could not start is tried again; the last one repeats. */
const RETRY_MS = [2000, 5000, 15_000, 30_000];

export class WatchFeeds {
  private feeds = new Map<string, LiveFeed>();
  private retries = new Map<string, ReturnType<typeof setTimeout>>();
  /** Called with a picker value whenever its bars or status change. */
  onUpdate: (value: string) => void = () => undefined;

  /** Runs exactly one feed for each value of `values` that is a known live market. */
  sync(values: readonly string[]): void {
    const want = new Set(values.filter((v) => liveMarket(v)));
    for (const [v, feed] of this.feeds)
      if (!want.has(v)) {
        feed.stop();
        this.feeds.delete(v);
        clearTimeout(this.retries.get(v));
        this.retries.delete(v);
      }
    for (const v of want) if (!this.feeds.has(v)) this.start(v);
  }

  stopAll(): void {
    this.sync([]);
  }

  /** Values with a running feed (tests and the panel's count). */
  get running(): string[] {
    return [...this.feeds.keys()];
  }

  bars(value: string): readonly FeedBar[] {
    return this.feeds.get(value)?.bars ?? [];
  }

  /** Decimal places of the market's prices, once resolved. */
  scale(value: string): number {
    return this.feeds.get(value)?.symbol?.priceScale ?? 0;
  }

  status(value: string): StatusEvent | null {
    return this.feeds.get(value)?.status ?? null;
  }

  /**
   * A feed reconnects by itself once it has started; one failed first request must not leave the
   * symbol without a price for the whole visit, so the start is tried again here.
   */
  private start(value: string, attempt = 0): void {
    const m = liveMarket(value)!;
    const mock = new URLSearchParams(location.search).get("feed") === "mock";
    const feed = new LiveFeed(liveAdapter(m.source, mock ? mockNet() : undefined), m.query, TF, {
      historyBars: BARS,
      maxBars: BARS,
    });
    this.feeds.set(value, feed);
    const ping = () => this.feeds.get(value) === feed && this.onUpdate(value);
    feed.onChange(ping);
    feed.onStatus(ping);
    feed.start().catch(() => {
      if (this.feeds.get(value) !== feed) return;
      feed.status = { state: "offline" };
      ping();
      const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)];
      this.retries.set(
        value,
        setTimeout(() => this.start(value, attempt + 1), wait),
      );
    });
  }
}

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

export class WatchFeeds {
  private feeds = new Map<string, LiveFeed>();
  /** Called with a picker value whenever its bars or status change. */
  onUpdate: (value: string) => void = () => undefined;

  /** Runs exactly one feed for each value of `values` that is a known live market. */
  sync(values: readonly string[]): void {
    const want = new Set(values.filter((v) => liveMarket(v)));
    for (const [v, feed] of this.feeds)
      if (!want.has(v)) {
        feed.stop();
        this.feeds.delete(v);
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

  private start(value: string): void {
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
    });
  }
}

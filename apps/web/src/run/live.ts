// Live chart data: public crypto feeds called straight from this browser, never
// through a TradeGlot server. The chart panel picks a market and timeframe; this keeps one
// `LiveFeed` running and hands the panel bars to draw and a CSV for the engine to run on.
import type { Bar } from "@glot-studio/chart";
import { t } from "../i18n";
import {
  LIVE_MARKETS,
  LiveFeed,
  barsToCsv,
  liveAdapter,
  tradeglotMarkets,
  tradeglotCatalog,
  mockNet,
  type FeedBar,
  type LiveChange,
  type LiveMarket,
  type StatusEvent,
  type Timeframe,
} from "@glot-studio/data-feed";

/** Data picker values for live markets start with this. */
export const LIVE_PREFIX = "live:";

export function isLiveValue(v: string): boolean {
  return v.startsWith(LIVE_PREFIX);
}

/** Reference-price markets the TradeGlot feed relay serves; empty until it is set up. */
export let referenceMarkets: LiveMarket[] = [];

/** Public exchange markets the relay's admin hid from the picker. */
let hiddenDirect = new Set<string>();

/** Public exchange markets offered straight from the browser, minus those the admin hid. */
export function directMarkets(): LiveMarket[] {
  return LIVE_MARKETS.filter((m) => !hiddenDirect.has(m.id));
}

/** Asks the relay (`/api/feed`) which reference symbols it serves and which public exchange
 * markets to hide. Never throws. */
export async function loadReferenceMarkets(): Promise<LiveMarket[]> {
  const q = new URLSearchParams(location.search);
  const mock = q.get("feed") === "mock";
  const { symbols, directHidden } = mock
    ? {
        // `refs=TG:FX:XAUUSD,...` adds reference symbols in tests.
        symbols: ["TG:CR:BTCUSDT", ...(q.get("refs") ?? "").split(",").filter(Boolean)].map(
          (symbol) => ({ symbol }),
        ),
        directHidden: (q.get("hideDirect") ?? "").split(",").filter(Boolean),
      }
    : await tradeglotCatalog();
  referenceMarkets = tradeglotMarkets(symbols);
  hiddenDirect = new Set(directHidden);
  return referenceMarkets;
}

/** The market a fresh Studio opens on, so the chart is never empty: Binance BTC/USDT, read
 * straight from the exchange. A saved pick or a picked file wins. Test and dev runs that name an
 * engine (`?engine=mock`) keep the offline sample data unless they ask with `?chart=live`. */
export const DEFAULT_LIVE_VALUE = `${LIVE_PREFIX}binance:BTCUSDT`;

export function defaultLiveValue(): string | null {
  const q = new URLSearchParams(location.search);
  if (q.has("engine") && q.get("chart") !== "live") return null;
  return liveMarket(DEFAULT_LIVE_VALUE) ? DEFAULT_LIVE_VALUE : null;
}

export function liveMarket(v: string): LiveMarket | undefined {
  return [...referenceMarkets, ...directMarkets()].find((m) => LIVE_PREFIX + m.id === v);
}

/** Engine-side file name of a live series; it never enters the project or browser storage. */
export function liveDataPath(m: LiveMarket, tf: Timeframe): string {
  return `live/${m.source}_${slug(m.query)}_${tf.toLowerCase()}.csv`;
}

/** File name for saving what the chart received, e.g. `data/binance_btcusdt_m1_20261204.csv`. */
export function liveSavePath(m: LiveMarket, tf: Timeframe, now = new Date()): string {
  const d = now.toISOString().slice(0, 16).replace(/[-:T]/g, "");
  return `data/${m.source}_${slug(m.query)}_${tf.toLowerCase()}_${d}.csv`;
}

/** `TG:CR:BTCUSDT` → `btcusdt`; venue symbols stay as they are, lower case. */
function slug(query: string): string {
  return query
    .replace(/^TG:[A-Z]+:/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
}

/** Display name of a market's source. */
export function sourceName(source: string): string {
  if (source === "tradeglot") return "TradeGlot";
  return source === "binance" ? "Binance" : "Kraken";
}

export function toChartBar(b: FeedBar): Bar {
  return {
    time: b.time,
    open: Number(b.open),
    high: Number(b.high),
    low: Number(b.low),
    close: Number(b.close),
    volume: Number(b.volume),
  };
}

export class LiveData {
  private feed: LiveFeed | null = null;
  private key = "";
  market: LiveMarket | null = null;
  timeframe: Timeframe = "M1";
  error: string | null = null;
  onChange: (c: LiveChange) => void = () => undefined;
  onStatus: (s: StatusEvent) => void = () => undefined;

  /** Starts (or keeps) the feed for this market and timeframe. */
  use(m: LiveMarket, tf: Timeframe): void {
    const key = `${m.id}|${tf}`;
    if (key === this.key && this.feed) return;
    this.stop();
    this.key = key;
    this.market = m;
    this.timeframe = tf;
    this.error = null;
    const mock = new URLSearchParams(location.search).get("feed") === "mock";
    const feed = new LiveFeed(liveAdapter(m.source, mock ? mockNet() : undefined), m.query, tf);
    this.feed = feed;
    feed.onChange((c) => this.feed === feed && this.onChange(c));
    feed.onStatus((s) => this.feed === feed && this.onStatus(s));
    feed.start().catch((e: unknown) => {
      if (this.feed !== feed) return;
      this.error = e instanceof Error ? e.message : String(e);
      this.onStatus({ state: "offline", reason: this.error });
    });
  }

  stop(): void {
    this.feed?.stop();
    this.feed = null;
    this.key = "";
    this.market = null;
  }

  get active(): boolean {
    return this.feed !== null;
  }

  get sourceName(): string {
    return this.feed?.adapter.describe().name ?? "";
  }

  get status(): StatusEvent {
    return this.feed?.status ?? { state: "offline" };
  }

  /** Canonical symbol (`TG:CR:BTCUSDT`) once resolved. */
  get symbol(): string {
    return this.feed?.symbol?.symbol ?? `TG:CR:${this.market?.query ?? "UNKNOWN"}`;
  }

  get bars(): FeedBar[] {
    return this.feed?.bars ?? [];
  }

  csv(): string {
    return barsToCsv(this.bars);
  }
}

/** Forex from partner brokers' MT5 terminals through the relay, not a cross-check. */
export function isBrokerFx(m: LiveMarket | null | undefined): boolean {
  return Boolean(m?.query.startsWith("TG:FX:"));
}

/** Badge text: the feed state, or for the reference price how many venues agreed. */
export function liveBadgeText(s: StatusEvent, m?: LiveMarket | null): string {
  if (!s.quality || s.state !== "live") return t(`live.state.${s.state}`);
  if (isBrokerFx(m)) return t("live.quality.broker", { n: s.quality.sources });
  const q = s.quality.status;
  const key = q === "ok" ? "ok" : q === "degraded" ? "degraded" : "single";
  return t(`live.quality.${key}`, { n: s.quality.sources });
}

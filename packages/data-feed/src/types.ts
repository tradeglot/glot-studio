// The read-only data adapter contract (// §3), TypeScript binding. Planned to move to `@tradeglot/engine-protocol-client` (§8); keep the
// shapes in step with that document. No order, account, position or credential operation exists
// here, by design.

/** Bar timeframes the Studio streams (GCF: `M1` and above). */
export type Timeframe = "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1";

export type Capability = "history" | "bars" | "ticks" | "subscribe";

export interface SourceInfo {
  sourceId: string;
  /** Shown on the source badge. */
  name: string;
  /** SPDX id or `LicenseRef-*`. */
  license: string;
  /** May TradeGlot serve this data to others? Direct browser feeds: always false. */
  redistribute: boolean;
  capabilities: Capability[];
  /**
   * `reference` is the TradeGlot reference price; every other source shows its own venue's
   * price and says `broker` (for an exchange: the exchange's own traded price).
   */
  priceSource: "reference" | "broker";
}

/** GCF manifest symbol entry (subset the Studio needs). */
export interface SymbolEntry {
  /** Canonical symbol, for example `TG:CR:BTCUSDT`. */
  symbol: string;
  /** The venue's own name for it, for example `BTCUSDT` or `XBT/USD`. */
  venueSymbol: string;
  priceBasis: "bid" | "last";
  /** Decimal places of the price (GCF `priceScale`). */
  priceScale: number;
  /** Decimal string. */
  tickSize: string;
  currency: string;
  /** Crypto trades around the clock. */
  session: string;
  timeZone: string;
}

/**
 * One bar. Times are Unix ms UTC (bar open time). Prices and volume are decimal strings, never
 * floats (§3); the chart converts them to numbers for drawing only.
 */
export interface FeedBar {
  time: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

export interface HistoryRequest {
  /** First bar open time wanted (ms UTC), inclusive. */
  from?: number;
  /** Last bar open time wanted (ms UTC), inclusive. */
  to?: number;
  /** How many bars back from `to` (or now). */
  countBack?: number;
}

export interface HistoryResult {
  bars: FeedBar[];
  noData: boolean;
}

/** One running or closed bar from a stream. Running updates keep the same open `time`. */
export interface BarUpdate {
  bar: FeedBar;
  /** True once the venue says the bar is final. */
  closed: boolean;
  /** Per-stream sequence number, starting at 1. */
  seq: number;
}

export type FeedState = "connecting" | "live" | "stale" | "offline" | "gap";

export interface StatusEvent {
  state: FeedState;
  /** `stale`: time of the last update (ms UTC). */
  lastUpdate?: number;
  /** `gap`: the missing span of bar open times (ms UTC). */
  from?: number;
  to?: number;
  /** `offline`: why, in plain words. */
  reason?: string;
  /** Reference price only: the composite's quality (`ok`, `degraded`, `single`, `stale`) and how
   * many venues agreed (data-adapters.md §5.3). */
  quality?: { status: string; sources: number };
}

export type FeedErrorCode =
  | "symbol_unknown"
  | "license_restricted"
  | "rate_limited"
  | "source_unavailable"
  | "range_unavailable";

export class FeedError extends Error {
  constructor(
    readonly code: FeedErrorCode,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "FeedError";
  }
}

export interface Subscription {
  close(): void;
}

export interface SubscribeHandlers {
  onBar(u: BarUpdate): void;
  onStatus(e: StatusEvent): void;
}

export interface DataAdapter {
  describe(): SourceInfo;
  resolve(query: string): Promise<SymbolEntry>;
  history(symbol: SymbolEntry, timeframe: Timeframe, req: HistoryRequest): Promise<HistoryResult>;
  subscribe(symbol: SymbolEntry, timeframe: Timeframe, h: SubscribeHandlers): Subscription;
}

/** What adapters use from the browser, so tests can pass fakes. */
export interface Net {
  fetch(url: string): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
  socket(url: string): SocketLike;
}

export interface SocketLike {
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(): void;
}

export const browserNet: Net = {
  fetch: (url) => fetch(url),
  socket: (url) => new WebSocket(url) as unknown as SocketLike,
};

// Binance public market data, called straight from the viewer's browser (
// direct feeds never pass through a TradeGlot server, so `redistribute` is false). Uses the
// market-data-only hosts `data-api.binance.vision` and `data-stream.binance.vision`: no key,
// no account, nothing but prices.
import { scaleOf, trimDecimal } from "./decimal";
import { TIMEFRAME_MS } from "./timeframes";
import {
  FeedError,
  browserNet,
  type DataAdapter,
  type FeedBar,
  type HistoryRequest,
  type HistoryResult,
  type Net,
  type SourceInfo,
  type SubscribeHandlers,
  type Subscription,
  type SymbolEntry,
  type Timeframe,
} from "./types";

const REST = "https://data-api.binance.vision/api/v3";
const STREAM = "wss://data-stream.binance.vision/ws";
const MAX_LIMIT = 1000;

const INTERVAL: Record<Timeframe, string> = {
  M1: "1m",
  M5: "5m",
  M15: "15m",
  M30: "30m",
  H1: "1h",
  H4: "4h",
  D1: "1d",
};

interface ExchangeInfo {
  symbols?: {
    symbol: string;
    status: string;
    quoteAsset: string;
    filters: { filterType: string; tickSize?: string }[];
  }[];
}

type Kline = [number, string, string, string, string, string, ...unknown[]];

export class BinanceAdapter implements DataAdapter {
  constructor(private readonly net: Net = browserNet) {}

  describe(): SourceInfo {
    return {
      sourceId: "binance-public",
      name: "Binance",
      license: "LicenseRef-binance-api-terms",
      redistribute: false,
      capabilities: ["history", "bars", "subscribe"],
      priceSource: "broker",
    };
  }

  async resolve(query: string): Promise<SymbolEntry> {
    const venue = query.replace(/^TG:CR:/i, "").toUpperCase();
    if (!/^[A-Z0-9]{2,20}$/.test(venue)) throw new FeedError("symbol_unknown", query);
    const info = (await this.get(`/exchangeInfo?symbol=${venue}`, query)) as ExchangeInfo;
    const s = info.symbols?.find((x) => x.symbol === venue);
    if (!s) throw new FeedError("symbol_unknown", query);
    const tick = s.filters.find((f) => f.filterType === "PRICE_FILTER")?.tickSize ?? "0.01";
    return {
      symbol: `TG:CR:${venue}`,
      venueSymbol: venue,
      priceBasis: "last",
      priceScale: scaleOf(tick),
      tickSize: trimDecimal(tick),
      currency: s.quoteAsset,
      session: "24x7",
      timeZone: "UTC",
    };
  }

  async history(sym: SymbolEntry, tf: Timeframe, req: HistoryRequest): Promise<HistoryResult> {
    const limit = Math.min(MAX_LIMIT, Math.max(1, req.countBack ?? MAX_LIMIT));
    let q = `/klines?symbol=${sym.venueSymbol}&interval=${INTERVAL[tf]}&limit=${limit}`;
    if (req.from !== undefined) q += `&startTime=${req.from}`;
    // endTime is inclusive of bars that open at or before it.
    if (req.to !== undefined) q += `&endTime=${req.to + TIMEFRAME_MS[tf] - 1}`;
    const rows = (await this.get(q, sym.symbol)) as Kline[];
    const bars = rows.map(barFromKline).filter((b) => req.to === undefined || b.time <= req.to);
    return { bars, noData: bars.length === 0 };
  }

  subscribe(sym: SymbolEntry, tf: Timeframe, h: SubscribeHandlers): Subscription {
    const ws = this.net.socket(`${STREAM}/${sym.venueSymbol.toLowerCase()}@kline_${INTERVAL[tf]}`);
    let seq = 0;
    let closed = false;
    h.onStatus({ state: "connecting" });
    ws.onopen = () => h.onStatus({ state: "live" });
    ws.onmessage = (ev) => {
      const k = parseKlineEvent(ev.data);
      if (k) h.onBar({ ...k, seq: ++seq });
    };
    ws.onerror = () => undefined; // followed by onclose
    ws.onclose = () => {
      if (!closed) h.onStatus({ state: "offline", reason: "connection closed" });
    };
    return {
      close() {
        closed = true;
        ws.close();
      },
    };
  }

  private async get(path: string, what: string): Promise<unknown> {
    let r;
    try {
      r = await this.net.fetch(REST + path);
    } catch (e) {
      throw new FeedError("source_unavailable", e instanceof Error ? e.message : String(e));
    }
    if (r.status === 429 || r.status === 418) throw new FeedError("rate_limited", what, 60);
    if (r.status === 400) throw new FeedError("symbol_unknown", what);
    if (r.status === 451 || r.status === 403)
      throw new FeedError("license_restricted", `Binance is not available here (${r.status})`);
    if (!r.ok) throw new FeedError("source_unavailable", `Binance answered ${r.status}`);
    return r.json();
  }
}

function barFromKline(k: Kline): FeedBar {
  return {
    time: k[0],
    open: trimDecimal(k[1]),
    high: trimDecimal(k[2]),
    low: trimDecimal(k[3]),
    close: trimDecimal(k[4]),
    volume: trimDecimal(k[5]),
  };
}

/** A `<symbol>@kline_<interval>` message, or null for anything else. */
export function parseKlineEvent(data: unknown): { bar: FeedBar; closed: boolean } | null {
  let m: { e?: string; k?: Record<string, unknown> };
  try {
    m = JSON.parse(String(data)) as typeof m;
  } catch {
    return null;
  }
  const k = m.k;
  if (m.e !== "kline" || !k) return null;
  return {
    bar: {
      time: Number(k.t),
      open: trimDecimal(String(k.o)),
      high: trimDecimal(String(k.h)),
      low: trimDecimal(String(k.l)),
      close: trimDecimal(String(k.c)),
      volume: trimDecimal(String(k.v)),
    },
    closed: k.x === true,
  };
}

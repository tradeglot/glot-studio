// Kraken public market data, called straight from the viewer's browser (
// `redistribute` false). History from the REST `OHLC` endpoint (decimal strings, last 720
// bars); live bars from the WebSocket v2 `ohlc` channel. Kraken is reachable in regions where
// Binance is not, so the Studio offers both.
import { numberToDecimal, scaleOf, trimDecimal } from "./decimal";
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

const REST = "https://api.kraken.com/0/public";
const STREAM = "wss://ws.kraken.com/v2";
const VOLUME_SCALE = 8;

interface PairInfo {
  altname: string;
  wsname: string;
  quote: string;
  pair_decimals: number;
  tick_size?: string;
  status?: string;
}

type OhlcRow = [number, string, string, string, string, string, string, number];

/** Kraken's legacy asset codes in v1 names; WebSocket v2 uses the common ones. */
const V2_ASSET: Record<string, string> = { XBT: "BTC", XDG: "DOGE" };
const QUOTE: Record<string, string> = { ZUSD: "USD", ZEUR: "EUR", ZGBP: "GBP", ZJPY: "JPY" };

export class KrakenAdapter implements DataAdapter {
  constructor(private readonly net: Net = browserNet) {}

  describe(): SourceInfo {
    return {
      sourceId: "kraken-public",
      name: "Kraken",
      license: "LicenseRef-kraken-api-terms",
      redistribute: false,
      capabilities: ["history", "bars", "subscribe"],
      priceSource: "broker",
    };
  }

  async resolve(query: string): Promise<SymbolEntry> {
    const q = query
      .replace(/^TG:CR:/i, "")
      .replace("/", "")
      .toUpperCase();
    const pair = q.replace(/^BTC/, "XBT").replace(/^DOGE/, "XDG");
    if (!/^[A-Z0-9]{4,20}$/.test(pair)) throw new FeedError("symbol_unknown", query);
    const body = (await this.get(`/AssetPairs?pair=${pair}`, query)) as Record<string, PairInfo>;
    const info = Object.values(body)[0];
    if (!info) throw new FeedError("symbol_unknown", query);
    const [base = "", quote = ""] = info.wsname.split("/");
    const v2 = `${V2_ASSET[base] ?? base}/${V2_ASSET[quote] ?? quote}`;
    const tick =
      info.tick_size ?? (info.pair_decimals ? `0.${"0".repeat(info.pair_decimals - 1)}1` : "1");
    return {
      symbol: `TG:CR:${v2.replace("/", "")}`,
      venueSymbol: v2,
      priceBasis: "last",
      priceScale: Math.max(info.pair_decimals, scaleOf(tick)),
      tickSize: trimDecimal(tick),
      currency: QUOTE[info.quote] ?? quote,
      session: "24x7",
      timeZone: "UTC",
    };
  }

  async history(sym: SymbolEntry, tf: Timeframe, req: HistoryRequest): Promise<HistoryResult> {
    const pair = sym.venueSymbol.replace("/", "").replace(/^BTC/, "XBT").replace(/^DOGE/, "XDG");
    let q = `/OHLC?pair=${pair}&interval=${TIMEFRAME_MS[tf] / 60_000}`;
    if (req.from !== undefined) q += `&since=${Math.floor(req.from / 1000) - 1}`;
    const body = (await this.get(q, sym.symbol)) as Record<string, OhlcRow[] | number>;
    const rows = Object.entries(body).find(([k]) => k !== "last")?.[1];
    let bars = Array.isArray(rows) ? rows.map(barFromRow) : [];
    if (req.from !== undefined) bars = bars.filter((b) => b.time >= req.from!);
    if (req.to !== undefined) bars = bars.filter((b) => b.time <= req.to!);
    if (req.countBack !== undefined) bars = bars.slice(-req.countBack);
    return { bars, noData: bars.length === 0 };
  }

  subscribe(sym: SymbolEntry, tf: Timeframe, h: SubscribeHandlers): Subscription {
    const ws = this.net.socket(STREAM);
    let seq = 0;
    let closed = false;
    let running: FeedBar | null = null;
    h.onStatus({ state: "connecting" });
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          method: "subscribe",
          params: {
            channel: "ohlc",
            symbol: [sym.venueSymbol],
            interval: TIMEFRAME_MS[tf] / 60_000,
            snapshot: false,
          },
        }),
      );
      h.onStatus({ state: "live" });
    };
    ws.onmessage = (ev) => {
      for (const bar of parseOhlcMessage(ev.data, sym)) {
        // Kraken has no "final" flag: a bar is closed when the next one starts.
        if (running && bar.time > running.time) h.onBar({ bar: running, closed: true, seq: ++seq });
        running = bar;
        h.onBar({ bar, closed: false, seq: ++seq });
      }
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
    if (r.status === 429) throw new FeedError("rate_limited", what, 60);
    if (!r.ok) throw new FeedError("source_unavailable", `Kraken answered ${r.status}`);
    const body = (await r.json()) as { error?: string[]; result?: unknown };
    const err = body.error?.[0];
    if (err) {
      if (/Unknown asset pair/i.test(err)) throw new FeedError("symbol_unknown", what);
      if (/Too many requests|Rate limit/i.test(err)) throw new FeedError("rate_limited", what, 60);
      throw new FeedError("source_unavailable", err);
    }
    return body.result;
  }
}

function barFromRow(r: OhlcRow): FeedBar {
  return {
    time: r[0] * 1000,
    open: trimDecimal(r[1]),
    high: trimDecimal(r[2]),
    low: trimDecimal(r[3]),
    close: trimDecimal(r[4]),
    volume: trimDecimal(r[6]),
  };
}

/** Bars of a v2 `ohlc` message for this symbol (prices arrive as JSON numbers). */
export function parseOhlcMessage(data: unknown, sym: SymbolEntry): FeedBar[] {
  let m: { channel?: string; data?: Record<string, unknown>[] };
  try {
    m = JSON.parse(String(data)) as typeof m;
  } catch {
    return [];
  }
  if (m.channel !== "ohlc" || !Array.isArray(m.data)) return [];
  const p = (v: unknown) => numberToDecimal(Number(v), sym.priceScale);
  return m.data
    .filter((d) => d.symbol === sym.venueSymbol)
    .map((d) => ({
      time: Date.parse(String(d.interval_begin)),
      open: p(d.open),
      high: p(d.high),
      low: p(d.low),
      close: p(d.close),
      volume: numberToDecimal(Number(d.volume), VOLUME_SCALE),
    }))
    .filter((b) => Number.isFinite(b.time));
}

// The TradeGlot reference price (`tradeglot-ref`): one cross-checked
// composite of several venues, served by TradeGlot's feed relay
// at `/api/feed` on the Studio's own origin. The relay streams M1 bars; other timeframes are
// folded here from M1 updates on top of the relay's current bar for that timeframe.
import { compareDecimal } from "./decimal";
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

interface RelaySymbol {
  symbol: string;
  priceScale: number;
  tickSize: string;
  /** Forex symbols from MT5 sources: `24x5` and the quote currency. */
  session?: string;
  currency?: string;
  venues: string[];
}

interface RelayBar {
  time: number;
  open: string;
  high: string;
  low: string;
  close: string;
}

const toBar = (b: RelayBar): FeedBar => ({
  time: b.time,
  open: b.open,
  high: b.high,
  low: b.low,
  close: b.close,
  volume: "0",
});

/** Lists the reference symbols the relay serves; empty when it is not set up. */
export async function tradeglotSymbols(
  base = "/api/feed",
  net: Net = browserNet,
): Promise<RelaySymbol[]> {
  return (await tradeglotCatalog(base, net)).symbols;
}

/** The relay's symbols plus the public exchange markets its admin hid from the picker
 * (`directHidden`, market ids such as `binance:BTCUSDT`). Empty lists when there is no relay. */
export async function tradeglotCatalog(
  base = "/api/feed",
  net: Net = browserNet,
): Promise<{ symbols: RelaySymbol[]; directHidden: string[] }> {
  try {
    const r = await net.fetch(`${base}/v1/symbols`);
    if (!r.ok) return { symbols: [], directHidden: [] };
    const body = (await r.json()) as { symbols?: RelaySymbol[]; directHidden?: unknown };
    const hidden = Array.isArray(body.directHidden) ? body.directHidden : [];
    return {
      symbols: Array.isArray(body.symbols) ? body.symbols : [],
      directHidden: hidden.filter((x): x is string => typeof x === "string"),
    };
  } catch {
    return { symbols: [], directHidden: [] };
  }
}

export class TradeGlotAdapter implements DataAdapter {
  /** @param base the relay path on this origin; `wsBase` the same as a ws(s):// URL */
  constructor(
    private readonly net: Net = browserNet,
    private readonly base = "/api/feed",
    private readonly wsBase = defaultWsBase(),
  ) {}

  describe(): SourceInfo {
    return {
      sourceId: "tradeglot-ref",
      name: "TradeGlot reference",
      license: "LicenseRef-tradeglot-ref",
      redistribute: true,
      capabilities: ["history", "bars", "subscribe"],
      priceSource: "reference",
    };
  }

  async resolve(query: string): Promise<SymbolEntry> {
    const want = query.startsWith("TG:") ? query : `TG:CR:${query.toUpperCase()}`;
    const s = (await tradeglotSymbols(this.base, this.net)).find((x) => x.symbol === want);
    if (!s) throw new FeedError("symbol_unknown", query);
    return {
      symbol: s.symbol,
      venueSymbol: s.symbol,
      priceBasis: "last",
      priceScale: s.priceScale,
      tickSize: s.tickSize,
      currency: s.currency ?? (s.symbol.endsWith("USDT") ? "USDT" : "USD"),
      session: s.session ?? "24x7",
      timeZone: "UTC",
    };
  }

  async history(sym: SymbolEntry, tf: Timeframe, req: HistoryRequest): Promise<HistoryResult> {
    const count = req.countBack ?? 1000;
    const url = `${this.base}/v1/bars?symbol=${encodeURIComponent(sym.symbol)}&tf=${tf}&count=${count}`;
    let r;
    try {
      r = await this.net.fetch(url);
    } catch (e) {
      throw new FeedError("source_unavailable", e instanceof Error ? e.message : String(e));
    }
    if (r.status === 404) throw new FeedError("symbol_unknown", sym.symbol);
    if (r.status === 429) throw new FeedError("rate_limited", sym.symbol, 60);
    if (!r.ok) throw new FeedError("source_unavailable", `TradeGlot feed answered ${r.status}`);
    const body = (await r.json()) as { bars?: RelayBar[] };
    let bars = (body.bars ?? []).map(toBar);
    if (req.from !== undefined) bars = bars.filter((b) => b.time >= req.from!);
    if (req.to !== undefined) bars = bars.filter((b) => b.time <= req.to!);
    return { bars, noData: bars.length === 0 };
  }

  subscribe(sym: SymbolEntry, tf: Timeframe, h: SubscribeHandlers): Subscription {
    const step = TIMEFRAME_MS[tf];
    let current: FeedBar | null = null;
    let seq = 0;
    let closed = false;
    // Seed the running higher-timeframe bar so a mid-bucket start keeps its open, high and low.
    const seeded =
      step > TIMEFRAME_MS.M1
        ? this.history(sym, tf, { countBack: 1 }).then(
            (r) => (current = r.bars.at(-1) ?? null),
            () => null,
          )
        : Promise.resolve(null);
    const ws = this.net.socket(`${this.wsBase}/v1/stream?symbol=${encodeURIComponent(sym.symbol)}`);
    h.onStatus({ state: "connecting" });
    ws.onopen = () => h.onStatus({ state: "live" });
    ws.onmessage = (ev) => {
      let m: { type?: string; status?: string; sources?: number; bar?: RelayBar; closed?: boolean };
      try {
        m = JSON.parse(String(ev.data)) as typeof m;
      } catch {
        return;
      }
      if (m.type === "tick" && m.status)
        h.onStatus({
          state: m.status === "stale" ? "stale" : "live",
          quality: { status: m.status, sources: m.sources ?? 0 },
        });
      if (m.type !== "bar" || !m.bar) return;
      const b = toBar(m.bar);
      void seeded.then(() => {
        const bucket = Math.floor(b.time / step) * step;
        if (current && bucket === current.time) {
          if (compareDecimal(b.high, current.high) > 0) current.high = b.high;
          if (compareDecimal(b.low, current.low) < 0) current.low = b.low;
          current.close = b.close;
        } else if (!current || bucket > current.time) {
          current = { ...b, time: bucket };
        } else return;
        h.onBar({ bar: { ...current }, closed: false, seq: ++seq });
      });
    };
    ws.onerror = () => undefined;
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
}

function defaultWsBase(): string {
  if (typeof location === "undefined") return "ws://localhost/api/feed";
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/feed`;
}

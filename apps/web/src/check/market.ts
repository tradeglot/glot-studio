// Market data for a strategy check: Binance public klines, fetched straight from the browser
// and paged back in 1,000-bar steps, then stored as a project CSV.
import {
  BinanceAdapter,
  TIMEFRAME_MS,
  barsToCsv,
  mockNet,
  type DataAdapter,
  type FeedBar,
  type SymbolEntry,
  type Timeframe,
} from "@glot-studio/data-feed";

export const CHECK_TIMEFRAMES: Timeframe[] = ["M15", "H1", "H4", "D1"];
export const MAX_CHECK_BARS = 5000;
const PAGE = 1000;

export interface MarketData {
  symbol: SymbolEntry;
  timeframe: Timeframe;
  bars: FeedBar[];
  csv: string;
}

/** Last `count` closed-or-running bars, oldest first; stops early when the venue has no more. */
export async function fetchHistory(
  query: string,
  timeframe: Timeframe,
  count: number,
  adapter: DataAdapter = new BinanceAdapter(),
): Promise<MarketData> {
  const want = Math.max(100, Math.min(MAX_CHECK_BARS, Math.round(count)));
  const symbol = await adapter.resolve(query);
  const byTime = new Map<number, FeedBar>();
  let to: number | undefined;
  while (byTime.size < want) {
    const req = { countBack: Math.min(PAGE, want - byTime.size), ...(to ? { to } : {}) };
    const { bars } = await adapter.history(symbol, timeframe, req);
    const before = byTime.size;
    for (const b of bars) byTime.set(b.time, b);
    const oldest = Math.min(...bars.map((b) => b.time));
    if (byTime.size === before || !Number.isFinite(oldest)) break;
    to = oldest - TIMEFRAME_MS[timeframe];
  }
  const bars = [...byTime.values()].sort((a, b) => a.time - b.time).slice(-want);
  if (bars.length < 100) throw new Error(`only ${bars.length} bars of ${symbol.venueSymbol}`);
  return { symbol, timeframe, bars, csv: barsToCsv(bars) };
}

/** `data/binance-btcusdt-h1.csv`. */
export function marketFile(m: Pick<MarketData, "symbol" | "timeframe">): string {
  return `data/binance-${m.symbol.venueSymbol.toLowerCase()}-${m.timeframe.toLowerCase()}.csv`;
}

/** Slippage in price units from a share of the median close (the engine takes price units). */
export function slippageUnits(bars: FeedBar[], pct: number, tick: string): number {
  const closes = bars.map((b) => Number(b.close)).sort((a, b) => a - b);
  const median = closes[Math.floor(closes.length / 2)] ?? 0;
  const step = Number(tick) || 0.01;
  const decimals = (tick.split(".")[1] ?? "").length;
  return Math.max(0, Number((Math.round((median * pct) / 100 / step) * step).toFixed(decimals)));
}

/** `?feed=mock` (tests) serves synthetic klines instead of calling Binance. */
export function historySource(): typeof fetchHistory {
  const mock = new URLSearchParams(location.search).get("feed") === "mock";
  return mock ? (q, tf, n) => fetchHistory(q, tf, n, new BinanceAdapter(mockNet())) : fetchHistory;
}

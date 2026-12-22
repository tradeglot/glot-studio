// Markets the Studio offers live, all public crypto feeds called from the viewer's browser.
// Forex and CFD live quotes come later from user-side sources only.
import { BinanceAdapter } from "./binance";
import { KrakenAdapter } from "./kraken";
import { TradeGlotAdapter } from "./tradeglot";
import type { DataAdapter, Net } from "./types";

export interface LiveMarket {
  /** Stable id used in the data picker: `<source>:<venue symbol>`. */
  id: string;
  source: "binance" | "kraken" | "tradeglot";
  /** Venue symbol passed to `resolve`. */
  query: string;
  /** Shown in the picker. */
  label: string;
}

export const LIVE_MARKETS: LiveMarket[] = [
  { id: "binance:BTCUSDT", source: "binance", query: "BTCUSDT", label: "BTC/USDT" },
  { id: "binance:ETHUSDT", source: "binance", query: "ETHUSDT", label: "ETH/USDT" },
  { id: "binance:SOLUSDT", source: "binance", query: "SOLUSDT", label: "SOL/USDT" },
  { id: "binance:BNBUSDT", source: "binance", query: "BNBUSDT", label: "BNB/USDT" },
  { id: "binance:XRPUSDT", source: "binance", query: "XRPUSDT", label: "XRP/USDT" },
  { id: "kraken:BTCUSD", source: "kraken", query: "BTCUSD", label: "BTC/USD" },
  { id: "kraken:ETHUSD", source: "kraken", query: "ETHUSD", label: "ETH/USD" },
];

/** `net` replaces the browser's network (tests); with it every market uses Binance shapes. */
export function liveAdapter(source: LiveMarket["source"], net?: Net): DataAdapter {
  if (net) return new BinanceAdapter(net);
  if (source === "tradeglot") return new TradeGlotAdapter();
  return source === "binance" ? new BinanceAdapter() : new KrakenAdapter();
}

/** Picker entries for the reference symbols the relay serves (`TG:CR:BTCUSDT` → `BTC/USDT`). */
export function tradeglotMarkets(symbols: { symbol: string }[]): LiveMarket[] {
  return symbols.map(({ symbol }) => ({
    id: `tradeglot:${symbol}`,
    source: "tradeglot" as const,
    query: symbol,
    label: referenceLabel(symbol),
  }));
}

/** `TG:CR:BTCUSDT` → `BTC/USDT`; `TG:FX:EURUSD` → `EUR/USD`; other forex names stay as they are. */
function referenceLabel(symbol: string): string {
  if (symbol.startsWith("TG:FX:")) {
    const name = symbol.slice(6);
    return /^[A-Z]{6}$/.test(name) ? `${name.slice(0, 3)}/${name.slice(3)}` : name;
  }
  const pair = symbol.replace(/^TG:CR:/, "");
  const quote = pair.endsWith("USDT") ? "USDT" : "USD";
  return `${pair.slice(0, -quote.length)}/${quote}`;
}

// Where the price of a pair comes from: the TradeGlot reference price when it covers the pair,
// else Binance's public market data, both read by this browser.
import {
  BinanceAdapter,
  LIVE_MARKETS,
  TradeGlotAdapter,
  tradeglotCatalog,
  type DataAdapter,
  type Timeframe,
} from "@glot-studio/data-feed";
import { isFiat, isMetal, isUsdCoin, pairLabel, splitTicker, type Pair } from "./pair";
import type { PageMarket } from "./sites";

export const STUDIO = "https://studio-preview.tradeglot.com";
const FEED = `${STUDIO}/api/feed`;

export interface Market extends Pair {
  source: "binance" | "tradeglot";
  /** The adapter's name for the symbol. */
  query: string;
  label: string;
}

export interface Catalog {
  /** Symbols the reference price covers. */
  reference: ReadonlySet<string>;
  /** Binance pairs Glot Studio offers. */
  studio: ReadonlySet<string>;
}

export const marketId = (m: Pick<Market, "source" | "query">): string => `${m.source}:${m.query}`;

export async function loadCatalog(): Promise<Catalog> {
  const c = await tradeglotCatalog(FEED);
  const hidden = new Set(c.directHidden);
  return {
    reference: new Set(c.symbols.map((s) => s.symbol)),
    studio: new Set(
      LIVE_MARKETS.filter((m) => m.source === "binance" && !hidden.has(m.id)).map((m) => m.query),
    ),
  };
}

/** The price source for a pair, or null when Lens has none. */
export function marketFor(p: Pair, catalog: Catalog): Market | null {
  const market = (source: Market["source"], query: string, quote = p.quote): Market => ({
    source,
    query,
    base: p.base,
    quote,
    label: pairLabel({ base: p.base, quote }),
  });
  if (isFiat(p.base) || isMetal(p.base)) {
    const ref = `TG:FX:${p.base}${p.quote}`;
    return catalog.reference.has(ref) ? market("tradeglot", ref) : null;
  }
  if (!p.quote) return null;
  if (p.quote === "USD" && !isUsdCoin(p.base)) return null;
  const quote = p.quote === "USD" ? "USDT" : p.quote;
  const ref = `TG:CR:${p.base}${quote}`;
  if (catalog.reference.has(ref)) return market("tradeglot", ref, quote);
  return market("binance", `${p.base}${quote}`, quote);
}

/** A pair typed by hand: `btc`, `BTC/USDT`, `xauusd`. */
export function typedPair(text: string): Pair | null {
  const s = text.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,12}([/ _-]?[A-Z0-9]{2,6})?$/.test(s)) return null;
  const parts = s.split(/[/ _-]/);
  if (parts.length === 2) return { base: parts[0]!, quote: parts[1]! };
  if (s === "GOLD") return { base: "XAU", quote: "USD" };
  const p = splitTicker(s);
  if (p.quote) return p;
  return isMetal(s) ? { base: s, quote: "USD" } : { base: s, quote: "USDT" };
}

export function adapterFor(m: Market): DataAdapter {
  return m.source === "tradeglot"
    ? new TradeGlotAdapter(undefined, FEED, FEED.replace(/^http/, "ws"))
    : new BinanceAdapter();
}

/** What a person should know when the shown price is not the page's own instrument. */
export function mismatch(page: PageMarket, m: Market): "perp" | "quote" | null {
  if (page.quote !== m.quote) return "quote";
  return page.perp ? "perp" : null;
}

/** Glot Studio on this pair, or null when the Studio does not have it yet. */
export function studioLink(m: Market, tf: Timeframe, catalog: Catalog): string | null {
  if (m.source === "binance" && !catalog.studio.has(m.query)) return null;
  return `${STUDIO}/?${new URLSearchParams({ market: marketId(m), tf })}`;
}

// Splits a ticker into the asset and what it is priced in.
export interface Pair {
  base: string;
  /** Empty when the ticker names one asset only (a stock, an index). */
  quote: string;
}

/** Longest first, so BTCUSDT ends in USDT, not in a shorter code. */
const QUOTES = [
  "FDUSD",
  "USDT",
  "USDC",
  "TUSD",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "TRY",
  "BTC",
  "ETH",
  "BNB",
];
export const FIAT = ["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF", "CNH", "SGD", "HKD"];
const METALS = ["XAU", "XAG"];

export const isFiat = (code: string): boolean => FIAT.includes(code);
export const isMetal = (code: string): boolean => METALS.includes(code);

/** Coins priced in plain USD that Lens may show from a USDT market. A list, not a guess: tickers
 * such as SPXUSD are an index on one venue and a coin on another. */
const USD_COINS = ["BTC", "ETH", "SOL", "XRP", "BNB", "ADA", "DOGE", "LTC", "DOT", "AVAX", "LINK"];
export const isUsdCoin = (code: string): boolean => USD_COINS.includes(code);

export function splitTicker(ticker: string): Pair {
  const s = ticker.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length === 6) {
    const [a, b] = [s.slice(0, 3), s.slice(3)];
    if ((isFiat(a) || isMetal(a)) && isFiat(b)) return { base: a, quote: b };
  }
  const quote = QUOTES.find((q) => s.endsWith(q) && s.length >= q.length + 2);
  return quote ? { base: s.slice(0, -quote.length), quote } : { base: s, quote: "" };
}

export const pairLabel = (p: Pair): string => (p.quote ? `${p.base}/${p.quote}` : p.base);

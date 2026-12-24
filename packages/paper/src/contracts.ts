// Contract sizes for paper trading. Same table as the phone prototype, plus crypto quoted in USD.

/** Six-letter crypto pairs quoted in USD (BTCUSD) trade one coin per lot, never as forex. */
const CRYPTO = /^(BTC|ETH|SOL|XRP|BNB|ADA|DOGE|LTC|DOT|AVAX|LINK)(USD|USDC)$/;

/** Units per lot of a pair, with or without its exchange (`BTCUSD.KRAKEN`), or null when the symbol is view-only on paper. */
export function unitsPerLot(symbol: string): number | null {
  const s = symbol.toUpperCase().replace(/\.[A-Z]+$/, "");
  if (s.startsWith("XAU")) return 100;
  if (s.startsWith("XAG")) return 5_000;
  if (s.endsWith("USDT") || CRYPTO.test(s)) return 1;
  if (/^[A-Z]{6}$/.test(s)) return 100_000;
  return null;
}

// Which pair a trading page shows, read from the tab's address and title only. Lens puts no code
// into any page: it never sees balances, orders, forms or anything else on it.
import type { Timeframe } from "@glot-studio/data-feed";
import { pairLabel, splitTicker, type Pair } from "./pair";
import { titlePrice, titleTicker } from "./title";

export interface PageMarket extends Pair {
  /** `BTC/USDT`, or the ticker when it has no quote. */
  label: string;
  /** The page shows a perpetual or futures contract. */
  perp: boolean;
  /** The page's timeframe, when the address tells. */
  timeframe: Timeframe | null;
  /** The price in the page title, when there is one. */
  price: number | null;
}

export interface Site {
  id: string;
  name: string;
  /** The optional host permission Lens asks for, once, when the person allows this site. */
  origin: string;
  host: RegExp;
  read(url: URL, title: string): PageMarket | null;
}

const TV_INTERVALS: Record<string, Timeframe> = {
  "1": "M1",
  "5": "M5",
  "15": "M15",
  "30": "M30",
  "60": "H1",
  "240": "H4",
  "1H": "H1",
  "4H": "H4",
  D: "D1",
  "1D": "D1",
};

function page(p: Pair, title: string, rest: Partial<PageMarket> = {}): PageMarket {
  return {
    ...p,
    label: pairLabel(p),
    perp: false,
    timeframe: null,
    price: titlePrice(title),
    ...rest,
  };
}

/** `BINANCE:BTCUSDT.P` and the like. */
function tradingViewSymbol(symbol: string): (Pair & { perp: boolean }) | null {
  const [venue, name] = symbol.includes(":") ? symbol.toUpperCase().split(":", 2) : ["", symbol];
  let ticker = (name ?? "").toUpperCase();
  const perp = /(\.P|PERP)$/.test(ticker);
  ticker = ticker.replace(/(\.P|PERP)$/, "");
  if (!/^[A-Z0-9._!-]{1,30}$/.test(ticker)) return null;
  // GOLD and SILVER are spot metals on these feeds; elsewhere GOLD can be a company's share.
  if (["TVC", "CAPITALCOM"].includes(venue ?? "")) {
    if (ticker === "GOLD") return { base: "XAU", quote: "USD", perp };
    if (ticker === "SILVER") return { base: "XAG", quote: "USD", perp };
  }
  return { ...splitTicker(ticker), perp };
}

function readTradingView(url: URL, title: string): PageMarket | null {
  const inPath = /^\/symbols\/([^/]+)/.exec(url.pathname)?.[1];
  if (!inPath && !url.pathname.startsWith("/chart")) return null;
  const fromUrl = url.searchParams.get("symbol") ?? inPath?.replace("-", ":") ?? "";
  // Picking another symbol on the chart changes the title at once and the address later or never.
  const shown = inPath ? null : titleTicker(title);
  const ticker = fromUrl.toUpperCase().split(":").pop();
  const same = shown && (ticker === shown || ticker === `${shown}.P`);
  const s = tradingViewSymbol(shown && !same ? shown : decodeURIComponent(fromUrl));
  if (!s) return null;
  const { perp, ...pair } = s;
  const timeframe = TV_INTERVALS[(url.searchParams.get("interval") ?? "").toUpperCase()] ?? null;
  return page(pair, title, { perp, timeframe });
}

function readBinance(url: URL, title: string): PageMarket | null {
  const spot = /\/trade\/([A-Z0-9]+)_([A-Z0-9]+)/i.exec(url.pathname);
  if (spot) return page({ base: spot[1]!.toUpperCase(), quote: spot[2]!.toUpperCase() }, title);
  const futures = /\/(?:futures|delivery)\/([A-Z0-9]+)/i.exec(url.pathname);
  return futures ? page(splitTicker(futures[1]!), title, { perp: true }) : null;
}

function readBybit(url: URL, title: string): PageMarket | null {
  const spot = /\/trade\/spot\/([A-Z0-9]+)\/([A-Z0-9]+)/i.exec(url.pathname);
  if (spot) return page({ base: spot[1]!.toUpperCase(), quote: spot[2]!.toUpperCase() }, title);
  const perp = /\/trade\/(?:usdt|usdc|inverse)\/([A-Z0-9]+)/i.exec(url.pathname);
  return perp ? page(splitTicker(perp[1]!), title, { perp: true }) : null;
}

function readOkx(url: URL, title: string): PageMarket | null {
  const m = /\/trade-(spot|margin|swap|futures)\/([a-z0-9]+)-([a-z0-9]+)/i.exec(url.pathname);
  if (!m) return null;
  const pair = { base: m[2]!.toUpperCase(), quote: m[3]!.toUpperCase() };
  return page(pair, title, { perp: /swap|futures/i.test(m[1]!) });
}

export const SITES: readonly Site[] = [
  {
    id: "tradingview",
    name: "TradingView",
    origin: "https://*.tradingview.com/*",
    host: /(^|\.)tradingview\.com$/,
    read: readTradingView,
  },
  {
    id: "binance",
    name: "Binance",
    origin: "https://www.binance.com/*",
    host: /^www\.binance\.com$/,
    read: readBinance,
  },
  {
    id: "bybit",
    name: "Bybit",
    origin: "https://www.bybit.com/*",
    host: /^www\.bybit\.com$/,
    read: readBybit,
  },
  {
    id: "okx",
    name: "OKX",
    origin: "https://www.okx.com/*",
    host: /^www\.okx\.com$/,
    read: readOkx,
  },
];

export function readPage(
  address: string,
  title: string,
): { host: string; site: Site | null; market: PageMarket | null } | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const site = SITES.find((s) => s.host.test(url.hostname)) ?? null;
  let market: PageMarket | null = null;
  try {
    market = site?.read(url, title) ?? null;
  } catch {
    // An address with broken escapes names no pair.
  }
  return { host: url.hostname, site, market };
}

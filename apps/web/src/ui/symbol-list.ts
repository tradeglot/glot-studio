// Symbols the trader bar and the Ctrl/Cmd+K search offer (`trader-bar.ts`): the live markets of
// the data-feed adapters (public exchanges and TradeGlot reference prices) plus the project's
// price files. Matching ignores case, accents and separators, and knows common names in English
// and Vietnamese ("bitcoin", "vàng"), so a trader can type what they would say.
import type { LiveMarket, Timeframe } from "@glot-studio/data-feed";

export interface SymbolEntry {
  /** Chart data picker value: `live:<market id>` or a project file path. */
  value: string;
  /** What the trader reads first, e.g. `BTC/USDT`. */
  symbol: string;
  /** Longer name, e.g. `Bitcoin / Tether`, or the file path. */
  name: string;
  /** Where the bars come from, e.g. `Binance` or `Project file`. */
  source: string;
  kind: "live" | "file";
  /** Extra words that find this entry (asset names, nicknames). */
  aliases: readonly string[];
}

/** Timeframe buttons in the trader bar, in the order shown. */
export const BAR_TIMEFRAMES: readonly { tf: Timeframe; label: string }[] = [
  { tf: "M1", label: "1m" },
  { tf: "M5", label: "5m" },
  { tf: "M15", label: "15m" },
  { tf: "M30", label: "30m" },
  { tf: "H1", label: "1h" },
  { tf: "H4", label: "4h" },
  { tf: "D1", label: "1D" },
];

/** Asset codes the Studio knows by name; anything else shows its code only. */
const ASSETS: Record<string, { name: string; aliases: string[] }> = {
  BTC: { name: "Bitcoin", aliases: ["bitcoin", "bit", "xbt"] },
  ETH: { name: "Ether", aliases: ["ethereum", "ether"] },
  SOL: { name: "Solana", aliases: ["solana"] },
  BNB: { name: "BNB", aliases: ["binance coin"] },
  XRP: { name: "XRP", aliases: ["ripple"] },
  USDT: { name: "Tether", aliases: ["tether"] },
  USD: { name: "US Dollar", aliases: ["dollar", "đô"] },
  EUR: { name: "Euro", aliases: ["euro"] },
  GBP: { name: "British Pound", aliases: ["pound", "bảng anh"] },
  JPY: { name: "Japanese Yen", aliases: ["yen", "yên"] },
  XAU: { name: "Gold", aliases: ["gold", "vàng"] },
  XAG: { name: "Silver", aliases: ["silver", "bạc"] },
};

/** Lower case, no accents (đ becomes d), letters and digits only. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** `BTC/USDT` → `["BTC", "USDT"]`; a name without a slash is one part. */
function assetParts(label: string): string[] {
  return label.split("/").map((p) => p.trim().toUpperCase());
}

export function marketEntry(m: LiveMarket, prefix: string, source: string): SymbolEntry {
  const parts = assetParts(m.label);
  const known = parts.map((p) => ASSETS[p]);
  const name = known.every(Boolean) ? known.map((a) => a!.name).join(" / ") : m.label;
  return {
    value: prefix + m.id,
    symbol: m.label,
    name,
    source,
    kind: "live",
    aliases: [m.query, ...known.flatMap((a) => (a ? [a.name, ...a.aliases] : []))],
  };
}

export function fileEntry(path: string, symbol: string, source: string): SymbolEntry {
  return { value: path, symbol, name: path, source, kind: "file", aliases: [] };
}

/** How well `q` (normalized) matches an entry: lower is better, null is no match. */
function rank(e: SymbolEntry, q: string): number | null {
  const symbol = normalize(e.symbol);
  if (symbol === q) return 0;
  if (symbol.startsWith(q)) return 1;
  const words = [e.name, ...e.aliases].map(normalize);
  if (words.some((w) => w.startsWith(q))) return 2;
  if (symbol.includes(q)) return 3;
  if (words.some((w) => w.includes(q)) || normalize(e.source).startsWith(q)) return 4;
  return null;
}

/** Entries matching `query`, best first (ties keep the given order); all of them when empty.
 * Every word of the query must match ("bitcoin usd"); the weakest word sets the rank. */
export function filterSymbols(
  entries: readonly SymbolEntry[],
  query: string,
  limit = 50,
): SymbolEntry[] {
  const words = query.split(/\s+/).map(normalize).filter(Boolean);
  if (!words.length) return entries.slice(0, limit);
  const score = (e: SymbolEntry): number | null => {
    let worst = 0;
    for (const w of words) {
      const r = rank(e, w);
      if (r === null) return null;
      worst = Math.max(worst, r);
    }
    return worst;
  };
  return entries
    .map((e, i) => ({ e, i, r: score(e) }))
    .filter((x): x is { e: SymbolEntry; i: number; r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}

/** The highlighted row after a key press in a list of `count` rows (-1: none); wraps around.
 * Returns undefined for keys the list does not handle. */
export function moveActive(active: number, key: string, count: number): number | undefined {
  if (count === 0) return -1;
  switch (key) {
    case "ArrowDown":
      return active < 0 || active >= count - 1 ? 0 : active + 1;
    case "ArrowUp":
      return active <= 0 ? count - 1 : active - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "PageDown":
      return Math.min(count - 1, Math.max(active, 0) + 10);
    case "PageUp":
      return Math.max(0, active - 10);
    default:
      return undefined;
  }
}

/** True for Ctrl+K, or Cmd+K on a Mac. */
export function isSearchShortcut(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
}

const SYMBOL_KEY = "glot-studio.trader.symbol";
const TF_KEY = "glot-studio.trader.timeframe";

/** The last symbol (data picker value) and timeframe the trader chose, if any. */
export function loadPick(): { data: string | null; timeframe: Timeframe | null } {
  try {
    const tf = localStorage.getItem(TF_KEY);
    return {
      data: localStorage.getItem(SYMBOL_KEY),
      timeframe: BAR_TIMEFRAMES.some((b) => b.tf === tf) ? (tf as Timeframe) : null,
    };
  } catch {
    return { data: null, timeframe: null };
  }
}

export function savePick(data: string, timeframe: Timeframe): void {
  try {
    if (data) localStorage.setItem(SYMBOL_KEY, data);
    localStorage.setItem(TF_KEY, timeframe);
  } catch {
    // not remembered this time
  }
}

/**
 * The market a link asks for: `?market=<source>:<symbol>&tf=<timeframe>`, as the TradeGlot Lens
 * browser extension opens the Studio. `data` is a data picker value; the caller checks that the
 * Studio knows it. An unknown timeframe is left out.
 */
export function linkedPick(
  search: string,
  prefix: string,
): { data: string; timeframe: Timeframe | null } | null {
  const q = new URLSearchParams(search);
  const market = q.get("market");
  if (!market) return null;
  const tf = BAR_TIMEFRAMES.find((b) => b.tf === q.get("tf"))?.tf ?? null;
  return { data: prefix + market, timeframe: tf };
}

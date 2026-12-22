// Watchlist data (`watchlist.ts`): the list of chart picker values the trader follows, kept in
// localStorage, and the numbers each row shows. Prices stay the feed's decimal strings and only
// gain thousands separators (4,116.40); the change % is display math on those strings.
import type { FeedBar } from "@glot-studio/data-feed";

/** Most symbols the list holds, each with its own live stream. */
export const WATCH_LIMIT = 20;

const KEY = "glot-studio.watchlist";
const OPEN_KEY = "glot-studio.watchlist.open";

/** `list` plus `value` at the end, unless it is already there or the list is full. */
export function addSymbol(list: readonly string[], value: string): string[] {
  if (!value || list.includes(value) || list.length >= WATCH_LIMIT) return [...list];
  return [...list, value];
}

export function removeSymbol(list: readonly string[], value: string): string[] {
  return list.filter((v) => v !== value);
}

/** `list` with the row at `from` moved to `to` (clamped to the list). */
export function moveSymbol(list: readonly string[], from: number, to: number): string[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const dest = Math.max(0, Math.min(out.length - 1, to));
  const [item] = out.splice(from, 1);
  out.splice(dest, 0, item!);
  return out;
}

/** Defaults: up to three reference markets, then a few public exchange markets, as known now. */
export function defaultList(known: readonly string[], reference: readonly string[]): string[] {
  const wanted = [
    ...reference.slice(0, 3),
    "live:binance:BTCUSDT",
    "live:binance:ETHUSDT",
    "live:binance:SOLUSDT",
    "live:kraken:BTCUSD",
  ];
  return wanted
    .filter((v, i) => known.includes(v) && wanted.indexOf(v) === i)
    .slice(0, WATCH_LIMIT);
}

/** The saved list, or null when nothing (valid) is saved yet. */
export function loadList(storage: Pick<Storage, "getItem"> = localStorage): string[] | null {
  try {
    const raw = storage.getItem(KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const out = parsed.filter((v): v is string => typeof v === "string");
    return out.filter((v, i) => v && out.indexOf(v) === i).slice(0, WATCH_LIMIT);
  } catch {
    return null;
  }
}

export function saveList(
  list: readonly string[],
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  try {
    storage.setItem(KEY, JSON.stringify(list.slice(0, WATCH_LIMIT)));
  } catch {
    // not remembered this time
  }
}

/** Whether the wide-screen column is open (default: open). */
export function loadOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

export function saveOpen(open: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    // not remembered this time
  }
}

/** 00:00 UTC of the day that holds `t`. */
export function dayStart(t: number): number {
  return Math.floor(t / 86_400_000) * 86_400_000;
}

export interface Change {
  /** Last close, the feed's decimal string. */
  last: string;
  /** Price the change is measured from. */
  base: string;
  /** Percent change; null when the base is zero. */
  pct: number | null;
  /** `day`: from the open of the first bar at or after 00:00 UTC today; `first`: from the open
   * of the first bar loaded, because the bars loaded do not reach back to the day's start. */
  basis: "day" | "first";
  /** Open time of the bar the base comes from. */
  since: number;
  /** Closes from the base bar on, for the sparkline. */
  closes: number[];
}

/** Last price and change for `bars` (oldest first) at time `now`; null with no bars. */
export function changeOf(bars: readonly FeedBar[], now: number): Change | null {
  const last = bars[bars.length - 1];
  if (!last) return null;
  const start = dayStart(Math.max(now, last.time));
  const i = bars.findIndex((b) => b.time >= start);
  // The day's open is known only when a bar from before 00:00 UTC is loaded too.
  const hasDay = i > 0;
  const from = hasDay ? i : 0;
  const baseBar = bars[from]!;
  const base = Number(baseBar.open);
  const pct = base ? ((Number(last.close) - base) / base) * 100 : null;
  return {
    last: last.close,
    base: baseBar.open,
    pct,
    basis: hasDay ? "day" : "first",
    since: baseBar.time,
    closes: bars.slice(from).map((b) => Number(b.close)),
  };
}

/** `4116.4` → `4,116.4`; with `scale` 2 → `4,116.40` (pads, never cuts digits); `-97412.50` →
 * `-97,412.50`. Works on the string, never through a float. */
export function formatPrice(price: string, scale = 0): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(price.trim());
  if (!m) return price;
  const frac = (m[3] ?? "").padEnd(scale, "0");
  return m[1]! + m[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : "");
}

/** `+0.42%`, `-1.18%`, `0.00%`; an en dash when unknown. */
export function formatPct(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return "\u2013";
  const fixed = Math.abs(pct).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (fixed === "0.00") return "0.00%";
  return `${pct > 0 ? "+" : "-"}${fixed}%`;
}

/** Direction for coloring: up blue, down orange, flat neither. */
export function direction(pct: number | null): "up" | "down" | "flat" {
  if (pct === null || Math.abs(pct) < 0.005) return "flat";
  return pct > 0 ? "up" : "down";
}

/** SVG polyline points for `values` in a `w` × `h` box (at most `max` points, newest last). */
export function sparkPoints(values: readonly number[], w: number, h: number, max = 48): string {
  const v = values.slice(-max);
  if (v.length < 2) return "";
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const span = hi - lo || 1;
  const step = w / (v.length - 1);
  return v
    .map((y, i) => `${(i * step).toFixed(1)},${(h - 1 - ((y - lo) / span) * (h - 2)).toFixed(1)}`)
    .join(" ");
}

// Everything Lens remembers, in chrome.storage.local on this computer only. Alerts are written by
// the background worker alone (see background.ts), and so are `account`, `partner` and `watches`
// (signal-worker.ts; the sign-in itself stays in hub/sign-in.ts), so the panel and a check never overwrite
// each other.
import type { Timeframe } from "@glot-studio/data-feed";
import type { Alert } from "./alerts";
import type { Lang } from "./i18n";
import type { Pair } from "./pair";
import type { Account, Partner, Watch } from "./signals";

export interface SavedIndicator {
  id: string;
  /** Glot code; for a sample, the copy that came with this version is used instead. */
  source: string;
  sample: boolean;
  on: boolean;
}

export interface Saved {
  /** The language chosen in Lens; unset follows the browser. */
  lang: Lang | null;
  timeframe: Timeframe;
  balance: string;
  riskPct: string;
  indicators: SavedIndicator[];
  alerts: Alert[];
  /** Pairs picked by hand, by site address, for pages Lens cannot read a pair from. */
  picks: Record<string, Pair>;
  lastPair: Pair | null;
  account: Account;
  /** The signal partner last read from TradeGlot. */
  partner: Partner | null;
  watches: Watch[];
}

export const DEFAULTS: Saved = {
  lang: null,
  timeframe: "H1",
  balance: "10000",
  riskPct: "1",
  indicators: [
    { id: "ema-cross", source: "", sample: true, on: true },
    { id: "rsi", source: "", sample: true, on: false },
  ],
  alerts: [],
  picks: {},
  lastPair: null,
  account: "out",
  partner: null,
  watches: [],
};

export async function load(): Promise<Saved> {
  return (await chrome.storage.local.get({ ...DEFAULTS })) as unknown as Saved;
}

export async function save(change: Partial<Saved>): Promise<void> {
  await chrome.storage.local.set(change);
}

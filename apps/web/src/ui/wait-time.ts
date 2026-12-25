// How long an AI answer usually takes: the range the wait line shows (`wait-line.ts`). It comes from
// the last answers of the same kind in this browser, or from measured defaults before there are any.
import { t } from "../i18n";

const KEY = "glot.ai.waits.v1";
const KEEP = 10;
const MIN_SAMPLES = 3;

/** Seconds: the answer is likely between `low` and `high`. */
export interface WaitRange {
  low: number;
  high: number;
}

/** Before this browser has its own numbers. Measured on 2026-12-25 (live hub, free code model). */
export const WAITS = {
  /** Trader chat: 80% of live answers took 6 to 14 s. */
  chat: { low: 6, high: 20 },
  /** Code drawer: 13 to 26 s for one short step; writing a strategy took up to 2 minutes. */
  code: { low: 15, high: 180 },
  /** A model on the user's own computer: depends on that computer. */
  local: { low: 30, high: 300 },
} satisfies Record<string, WaitRange>;

type Store = Pick<Storage, "getItem" | "setItem">;

function browserStore(): Store | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function readAll(store: Store | null): Record<string, number[]> {
  try {
    const v = JSON.parse(store?.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number[]>) : {};
  } catch {
    return {};
  }
}

function samples(all: Record<string, number[]>, key: string): number[] {
  const v = all[key];
  return Array.isArray(v) ? v.filter((x) => Number.isFinite(x) && x > 0) : [];
}

/** Keeps how long one finished answer took. */
export function recordWait(key: string, seconds: number, store = browserStore()): void {
  if (!(seconds > 0)) return;
  const all = readAll(store);
  all[key] = [...samples(all, key), Math.round(seconds * 10) / 10].slice(-KEEP);
  try {
    store?.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: the defaults stay
  }
}

/** The range for the next answer: most of the last ones, with room above the slowest usual one. */
export function expectedWait(key: string, fallback: WaitRange, store = browserStore()): WaitRange {
  const v = samples(readAll(store), key).sort((a, b) => a - b);
  if (v.length < MIN_SAMPLES) return fallback;
  const at = (p: number) => v[Math.round(p * (v.length - 1))]!;
  return { low: at(0.2), high: Math.max(at(0.9) * 1.2, at(0.2) + 5) };
}

/** "about 10 to 30 seconds", "under 2 minutes", "about 2 to 5 minutes". */
export function rangeText(r: WaitRange): string {
  const high = Math.max(5, Math.ceil(r.high / 5) * 5);
  if (high < 60) {
    const low = Math.floor(r.low / 5) * 5;
    return low > 0 && low < high
      ? t("wait.seconds", { low, high })
      : t("wait.underSeconds", { high });
  }
  const minutes = Math.ceil(r.high / 60);
  const low = Math.floor(r.low / 60);
  if (low >= 1 && low < minutes) return t("wait.minutes", { low, high: minutes });
  return minutes === 1 ? t("wait.underMinute") : t("wait.underMinutes", { high: minutes });
}

/** Elapsed time as a clock: 0:07, 1:05. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

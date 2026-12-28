// Partner signals without any browser API: what the hub's answers hold, and which signals are new
// to a watch. Third-party analytics, not advice: a signal is shown or announced, never acted on.
import { TIMEFRAME_MS, TIMEFRAMES, type Timeframe } from "@glot-studio/data-feed";
import { splitTicker, type Pair } from "./pair";

export interface Partner {
  id: string;
  name: string;
}

/** `ended`: TradeGlot no longer accepts the sign-in, and the person has not signed in again yet. */
export type Account = "out" | "in" | "ended";

export interface Signal {
  id: string;
  side: "BUY" | "SELL";
  /** Open time of the signal's bar in seconds, on UTC or on the broker server's own clock. */
  time: number;
  utc: boolean;
  entry: number;
  stop: number | null;
  targets: number[];
  /** Out of 100, when the partner sends them. */
  score: number | null;
  aiScore: number | null;
  strategy: string;
  reasons: string[];
  /** False while the bar is still running: such a signal can still disappear. */
  closed: boolean;
  /** Minutes the partner holds signals back. */
  delay: number;
}

export interface Offer {
  symbols: string[];
  timeframes: Timeframe[];
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {};
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const text = (x: unknown): x is string => typeof x === "string" && x !== "";

export function parseOffer(symbols: unknown, strategies: unknown): Offer {
  const frames = new Set(list(obj(strategies).strategies).flatMap((s) => list(obj(s).tfs)));
  return {
    symbols: list(obj(symbols).symbols)
      .map((s) => obj(s).symbol)
      .filter((s): s is string => text(s) && /^[A-Z0-9._]{2,20}$/i.test(s)),
    timeframes: TIMEFRAMES.filter((tf) => frames.has(tf)),
  };
}

/** The signals of an answer, newest first. One Lens cannot read in full is left out. */
export function parseSignals(answer: unknown): Signal[] {
  const body = obj(answer);
  if (!Array.isArray(body.signals)) throw new Error("no signals in the answer");
  const utc = body.time_basis === "utc";
  const delay = num(body.delay_min) ?? 0;
  return body.signals
    .flatMap((raw): Signal[] => {
      const s = obj(raw);
      const [time, entry] = [num(s.time), num(s.price)];
      const side = s.direction;
      if (time === null || entry === null || (side !== "BUY" && side !== "SELL")) return [];
      const strategy = text(s.strategy_code) ? s.strategy_code : "";
      return [
        {
          id: text(s.id) ? s.id : `${strategy}:${time}:${side}`,
          side,
          time,
          utc,
          entry,
          stop: num(s.sl),
          targets: (Array.isArray(s.tp) ? s.tp : [s.tp])
            .map(num)
            .filter((n) => n !== null)
            .slice(0, 3),
          score: num(s.score),
          aiScore: num(obj(s.ai).score),
          strategy,
          reasons: list(s.reasons).filter(text).slice(0, 6),
          closed: s.closed !== false,
          delay,
        },
      ];
    })
    .sort((a, b) => b.time - a.time);
}

/** The partner's symbol without the ending a broker may add (XAUUSD.a). */
const bare = (symbol: string): string => symbol.split(".")[0]!.toUpperCase();

/** The partner's symbol for a pair, or null. Exact only: a signal worked out on one market's price
 * is never shown for another (BTC/USDT is not BTC/USD). */
export function symbolFor(p: Pair, symbols: readonly string[]): string | null {
  return symbols.find((s) => bare(s) === `${p.base}${p.quote}`) ?? null;
}

export const pairOf = (symbol: string): Pair => splitTicker(bare(symbol));

/** Notifications for one pair and timeframe. */
export interface Watch {
  id: string;
  symbol: string;
  label: string;
  timeframe: Timeframe;
  /** Signals of the last answer, and the newest bar among them; null before the first look. */
  seen: string[] | null;
  newest: number;
  /** When the last good look was (ms UTC). */
  checkedAt: number | null;
  problem: string | null;
}

export const watchId = (symbol: string, tf: Timeframe): string => `${symbol}|${tf}`;
/** The hub allows a person 60 calls a minute across all their apps; Lens stays far below. */
export const MAX_WATCHES = 6;
const LONG_PAUSE_MS = 15 * 60_000;

/**
 * Signals to announce after a look, and the watch as it stands now. Only signals on closed bars
 * count. The first look, and the first one after a long pause (Chrome closed, computer asleep), only
 * notes what is there: announcing an old signal could send someone into a move that is over.
 */
export function look(w: Watch, answer: readonly Signal[], now: number) {
  const closed = answer.filter((s) => s.closed);
  const pause = Math.max(LONG_PAUSE_MS, TIMEFRAME_MS[w.timeframe]);
  const quiet = w.seen === null || w.checkedAt === null || now - w.checkedAt > pause;
  const fresh = quiet
    ? []
    : closed.filter((s) => s.time >= w.newest && !w.seen!.includes(s.id)).reverse();
  const watch: Watch = {
    ...w,
    seen: closed.map((s) => s.id),
    newest: Math.max(w.newest, ...closed.map((s) => s.time)),
    checkedAt: now,
    problem: null,
  };
  return { watch, fresh };
}

/** `09:15 28/12`, on the clock the signal's time was given in. */
export function barTime(s: Pick<Signal, "time" | "utc">): string {
  const d = new Date(s.time * 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  return s.utc
    ? `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}`
    : `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} ${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}`;
}

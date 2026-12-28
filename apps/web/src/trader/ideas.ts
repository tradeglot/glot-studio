// TradeGlot's multi-timeframe ideas (public `GET /ideas` of TradeGlot ID, scanned there on closed candles of
// the TradeGlot reference price), read into plain shapes, with the same rules as the phone app: an idea
// stays for 5 candles of its frame, and goes once price left its entry by more than half the stop
// distance or touched the stop or target. Fixed rules, no model, not shown to be profitable.
// Pure: no DOM, no network.
export const TREND_FRAMES = ["M1", "M5", "M15", "H1", "H4"] as const;
export const IDEA_FRAMES = ["M1", "M5", "M15", "H1"] as const;
export type TrendFrame = (typeof TREND_FRAMES)[number];
export type IdeaFrame = (typeof IDEA_FRAMES)[number];
export type Sort = "new" | "score" | "near";
type Dir = 1 | 0 | -1 | null;

const FRAME_MS: Record<IdeaFrame, number> = { M1: 6e4, M5: 3e5, M15: 9e5, H1: 36e5 };
/** Candles of its own frame an idea stays valid. */
const WINDOW = 5;
/** How far price may leave the entry, either way, in parts of the stop distance. */
export const MAX_R = 0.5;
/** Past the entry by more than this, the order waits at the entry instead of chasing the price. */
const CHASE_R = 0.25;
/** Points when the partner's signal is on the same side. */
export const PARTNER_POINTS = 20;

export interface Trends {
  symbol: string;
  frames: Record<TrendFrame, Dir>;
}

export interface Idea {
  id: string;
  symbol: string;
  tf: IdeaFrame;
  side: "BUY" | "SELL";
  at: number;
  until: number;
  price: number;
  sl: number;
  tp: number;
  score: number;
  /** Frames on the idea's side, clear trend, London or New York hours. */
  agree: number;
  strong: boolean;
  active: boolean;
}

export interface Ideas {
  at: number | null;
  trends: Trends[];
  ideas: Idea[];
}

/** An idea that still stands at the price now. */
export interface LiveIdea extends Idea {
  last: number;
  /** Distance from the entry in R, plus = in the order's favor. */
  off: number;
  chase: boolean;
  /** Reward for one unit of risk. */
  ratio: number;
  partner: boolean;
  left: number;
}

type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const rows = (v: unknown): Raw[] =>
  Array.isArray(v) ? v.filter((x): x is Raw => typeof x === "object" && x !== null) : [];

function ideaOf(i: Raw): Idea[] {
  const tf = IDEA_FRAMES.find((f) => f === i.tf);
  const [at, price, sl, tp] = [num(i.at), num(i.price), num(i.sl), num(i.tp)];
  if (!tf || typeof i.symbol !== "string" || (i.side !== "BUY" && i.side !== "SELL")) return [];
  if (at === null || price === null || sl === null || tp === null) return [];
  const buy = i.side === "BUY";
  // Levels on the wrong side would fill a ticket the gate refuses.
  if (buy ? !(sl < price && price < tp) : !(tp < price && price < sl)) return [];
  return [
    {
      id: String(i.id ?? `${i.symbol}|${tf}|${at}|${i.side}`),
      symbol: i.symbol,
      tf,
      side: i.side,
      at,
      until: num(i.expiresAt) ?? at + WINDOW * FRAME_MS[tf],
      price,
      sl,
      tp,
      score: num(i.score) ?? 0,
      agree: num(i.agree) ?? 0,
      strong: i.strong === true,
      active: i.active === true,
    },
  ];
}

/** `GET /ideas`, or null when the answer is not one. */
export function parseIdeas(body: unknown): Ideas | null {
  const b = body as Raw | null;
  if (!b || !Array.isArray(b.symbols)) return null;
  const trends = rows(b.symbols).flatMap((s) => {
    if (typeof s.symbol !== "string") return [];
    const t = (s.trends ?? {}) as Raw;
    const dir = (v: unknown): Dir => (v === 1 || v === 0 || v === -1 ? v : null);
    const frames = Object.fromEntries(TREND_FRAMES.map((f) => [f, dir(t[f])]));
    return [{ symbol: s.symbol, frames: frames as Trends["frames"] }];
  });
  return { at: num(b.at), trends, ideas: rows(b.ideas).flatMap(ideaOf) };
}

/** The idea at the price now, or null once it no longer stands. */
export function liveIdea(
  i: Idea,
  last: number | null,
  now: number,
  partnerSide: "BUY" | "SELL" | null,
): LiveIdea | null {
  if (last === null || now >= i.until) return null;
  const d = i.side === "BUY" ? 1 : -1;
  const r = Math.abs(i.price - i.sl);
  const off = ((last - i.price) * d) / r;
  if (Math.abs(off) > MAX_R || (last - i.sl) * d <= 0 || (i.tp - last) * d <= 0) return null;
  const partner = partnerSide === i.side;
  return {
    ...i,
    last,
    off,
    chase: off > CHASE_R,
    ratio: Math.abs(i.tp - i.price) / r,
    partner,
    score: i.score + (partner ? PARTNER_POINTS : 0),
    left: i.until - now,
  };
}

const ORDER: Record<Sort, (a: LiveIdea, b: LiveIdea) => number> = {
  new: (a, b) => b.at - a.at || b.score - a.score,
  score: (a, b) => b.score - a.score || b.at - a.at,
  near: (a, b) => Math.abs(a.off) - Math.abs(b.off) || b.score - a.score,
};

export const sortIdeas = (list: readonly LiveIdea[], by: Sort): LiveIdea[] =>
  [...list].sort(ORDER[by]);

/** A time left in words of its own: `4:05` under an hour, `1:02:09` above. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const [hh, mm, ss] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
  return hh ? `${hh}:${two(mm)}:${two(ss)}` : `${mm}:${two(ss)}`;
}

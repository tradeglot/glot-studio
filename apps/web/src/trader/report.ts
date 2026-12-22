// Morning report: four tiles and a
// short paragraph built from data only, no model. Pure: the view passes the numbers and turns
// the returned message keys into words. Paper only today, so "all accounts" is the paper account.
import { SESSIONS, localTime, openSessions, type SessionId } from "./market-sessions";

export interface ReportInput {
  equity: number;
  dayStartEquity: number;
  /** Open positions plus pending orders. */
  openOrders: number;
  /** The daily loss rule, percent of the day's starting equity. */
  dailyLossPct: number;
  /** Change since the UTC day's open of each watchlist symbol that has prices. */
  movers: { symbol: string; pct: number }[];
  /** Partner suggestions, when signed in and known; null otherwise. */
  partnerBuys: number | null;
  now: number;
  timeZone?: string;
}

export interface ReportTiles {
  equity: number;
  todayPnl: number;
  openOrders: number;
  /** What may still be lost today under the daily loss rule; never below 0. */
  lossLeft: number;
}

export interface Part {
  key: string;
  vars: Record<string, string | number>;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function reportTiles(r: ReportInput): ReportTiles {
  const todayPnl = round2(r.equity - r.dayStartEquity);
  const allowed = (r.dailyLossPct / 100) * r.dayStartEquity;
  const lost = Math.max(0, -todayPnl);
  return {
    equity: round2(r.equity),
    todayPnl,
    openOrders: r.openOrders,
    lossLeft: round2(Math.max(0, allowed - lost)),
  };
}

/** The watchlist symbol that moved most today (by absolute percent), or null. */
export function biggestMover(movers: ReportInput["movers"]): ReportInput["movers"][number] | null {
  let best: ReportInput["movers"][number] | null = null;
  for (const m of movers)
    if (Number.isFinite(m.pct) && (!best || Math.abs(m.pct) > Math.abs(best.pct))) best = m;
  return best;
}

/** The next session to open after `now` (today or tomorrow) and its local opening time. */
export function nextOpen(now: number, timeZone?: string): { id: SessionId; at: string } {
  const DAY = 86_400_000;
  const minute = Math.floor((((now % DAY) + DAY) % DAY) / 60_000);
  const open = new Set(openSessions(now).map((s) => s.id));
  const later = SESSIONS.find((s) => s.from > minute && !open.has(s.id));
  const s = later ?? SESSIONS[0]!;
  const day = later ? now : now + DAY;
  return { id: s.id, at: localTime(s.from, day, timeZone) };
}

/** The paragraph as message keys: mover, partner count when known, next session. */
export function reportParts(r: ReportInput): Part[] {
  const parts: Part[] = [];
  const m = biggestMover(r.movers);
  if (!m) parts.push({ key: "trader.report.text.noPrices", vars: {} });
  else if (Math.abs(m.pct) < 0.05)
    parts.push({ key: "trader.report.text.flat", vars: { symbol: m.symbol } });
  else
    parts.push({
      key: m.pct > 0 ? "trader.report.text.up" : "trader.report.text.down",
      vars: { symbol: m.symbol, pct: Math.abs(m.pct).toFixed(2) },
    });
  if (r.partnerBuys !== null)
    parts.push({ key: "trader.report.text.partner", vars: { n: r.partnerBuys } });
  const next = nextOpen(r.now, r.timeZone);
  parts.push({ key: `trader.report.text.next.${next.id}`, vars: { time: next.at } });
  return parts;
}

/** "07:30" while it is morning (07:30 to 12:00 local), else null (the card says "Today"). */
export function reportTime(now: Date): string | null {
  const min = now.getHours() * 60 + now.getMinutes();
  return min >= 7 * 60 + 30 && min < 12 * 60 ? "07:30" : null;
}

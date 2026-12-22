// Profit and loss calendar (one cell per day of a month): the closed profit or loss of each UTC
// day, the month's weeks for the grid, and the month summary. Pure: the view passes the closed
// trades and the month. Any account that can list closed results by time can feed it (paper
// today, read-only venues later).

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A closed result: its profit or loss and when it closed (ms since epoch). */
export interface ClosedResult {
  pnl: number;
  closedAt: number;
}

/** One day of the month: closed profit or loss and how many results closed that day. */
export interface CalendarDay {
  /** UTC date, e.g. "2026-12-18". */
  day: string;
  pnl: number;
  trades: number;
}

/** "2026-12" for the UTC month of `ms`. */
export const monthKey = (ms: number): string => new Date(ms).toISOString().slice(0, 7);

/** The month `delta` months from `month` ("2026-12", -1 → "2026-11"). */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return monthKey(Date.UTC(y, m - 1 + delta, 1));
}

/** Closed profit or loss per UTC day of `month`, keyed by date; days with nothing are left out. */
export function dailyPnl(
  results: readonly ClosedResult[],
  month: string,
): Map<string, CalendarDay> {
  const out = new Map<string, CalendarDay>();
  for (const r of results) {
    const day = new Date(r.closedAt).toISOString().slice(0, 10);
    if (!day.startsWith(month)) continue;
    const cur = out.get(day) ?? { day, pnl: 0, trades: 0 };
    cur.pnl += r.pnl;
    cur.trades += 1;
    out.set(day, cur);
  }
  for (const d of out.values()) d.pnl = round2(d.pnl);
  return out;
}

/** Weeks of `month`, Sunday first; null fills the days outside the month. */
export function monthWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first }, () => null);
  for (let d = 1; d <= count; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export interface MonthSummary {
  net: number;
  trades: number;
  upDays: number;
  downDays: number;
  /** Best and worst day, or null when no day closed anything. */
  best: CalendarDay | null;
  worst: CalendarDay | null;
}

export function monthSummary(days: ReadonlyMap<string, CalendarDay>): MonthSummary {
  let net = 0;
  let trades = 0;
  let upDays = 0;
  let downDays = 0;
  let best: CalendarDay | null = null;
  let worst: CalendarDay | null = null;
  for (const d of days.values()) {
    net += d.pnl;
    trades += d.trades;
    if (d.pnl > 0) upDays++;
    if (d.pnl < 0) downDays++;
    if (d.pnl > 0 && (!best || d.pnl > best.pnl)) best = d;
    if (d.pnl < 0 && (!worst || d.pnl < worst.pnl)) worst = d;
  }
  return { net: round2(net), trades, upDays, downDays, best, worst };
}

/** A daily value of a read-only venue (TradeGlot ID `/account/venues/:venue/days`). */
export interface EquityPoint {
  /** UTC date of the point, taken soon after the day began. */
  day: string;
  /** USD value as a decimal string, e.g. "1876.69". */
  equity: string;
}

const CENTS = /^(\d{1,15})(?:\.(\d{1,2})\d*)?$/;

/** A decimal string as whole cents (extra digits cut), or null. */
export function cents(s: string): bigint | null {
  const m = CENTS.exec(s);
  return m ? BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0")) : null;
}

const nextDay = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Day results of a venue from its daily values: a day's change is the next day's value minus its
 * own, and today's is the value now minus today's point. Days with a gap after them are left out
 * (no value to compare with). The change is exact in cents; only the result becomes a number.
 */
export function venueDayResults(
  points: readonly EquityPoint[],
  live: string | null,
  now: number,
): ClosedResult[] {
  const today = new Date(now).toISOString().slice(0, 10);
  const byDay = new Map(points.map((p) => [p.day, cents(p.equity)]));
  const out: ClosedResult[] = [];
  for (const [day, value] of byDay) {
    const after = day === today ? (live === null ? null : cents(live)) : byDay.get(nextDay(day));
    if (value === null || after === null || after === undefined) continue;
    out.push({ pnl: Number(after - value) / 100, closedAt: Date.parse(`${day}T12:00:00Z`) });
  }
  return out;
}

/** Change from the first point of the last `span` days (today included) to `live`, or null. */
export function venueChange(
  points: readonly EquityPoint[],
  live: string | null,
  now: number,
  span: number,
): { amount: number; pct: number } | null {
  const from = new Date(now - (span - 1) * 86_400_000).toISOString().slice(0, 10);
  const first = points.find((p) => p.day >= from);
  const start = first ? cents(first.equity) : null;
  const end = live === null ? null : cents(live);
  if (start === null || end === null) return null;
  const amount = Number(end - start) / 100;
  return {
    amount,
    pct: start > 0n ? Math.round((amount / (Number(start) / 100)) * 10_000) / 100 : 0,
  };
}

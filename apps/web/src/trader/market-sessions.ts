// Market sessions for the badge under the chart: fixed UTC hours, shown in the person's time zone. Overlapping sessions are all listed.
export type SessionId = "asia" | "europe" | "us";

export interface MarketSession {
  id: SessionId;
  /** Minutes after 00:00 UTC. */
  from: number;
  to: number;
}

export const SESSIONS: readonly MarketSession[] = [
  { id: "asia", from: 0, to: 8 * 60 },
  { id: "europe", from: 8 * 60, to: 16 * 60 },
  { id: "us", from: 13 * 60 + 30, to: 21 * 60 },
];

const DAY = 86_400_000;

/** Sessions open at `now` (ms since the epoch), in the order above. */
export function openSessions(now: number): MarketSession[] {
  const min = Math.floor((((now % DAY) + DAY) % DAY) / 60_000);
  return SESSIONS.filter((s) => min >= s.from && min < s.to);
}

/** "HH:MM" of `minute` after 00:00 UTC on the day of `now`, in `timeZone` (default: the browser's). */
export function localTime(minute: number, now: number, timeZone?: string): string {
  const at = Math.floor(now / DAY) * DAY + minute * 60_000;
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(at);
}

/** Start and end of a session in local time: ["15:00", "23:00"]. */
export function sessionHours(s: MarketSession, now: number, timeZone?: string): [string, string] {
  return [localTime(s.from, now, timeZone), localTime(s.to, now, timeZone)];
}

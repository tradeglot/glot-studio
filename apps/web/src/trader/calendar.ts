// Economic calendar data (the feed relay, GET /api/feed/v1/calendar): official release
// dates of US, euro area, UK and Japan statistics and central bank decisions. Public, no sign-in.
// Dates and times only: there are no forecasts or results. Pure helpers plus one cached reader.
export const CURRENCIES = ["USD", "EUR", "GBP", "JPY"] as const;
export type Impact = "low" | "medium" | "high";

export interface CalendarEvent {
  id: string;
  kind: string;
  /** English name, shown when this version has no text of its own for `kind`. */
  title: string;
  period?: string;
  currency: string;
  impact: Impact;
  /** The publisher's day, YYYY-MM-DD. */
  day: string;
  /** UTC, or null when the publisher gives no fixed time. */
  time: string | null;
  source: string;
  url: string;
}

export interface CalendarSource {
  id: string;
  name: string;
  url: string;
  license: string;
}

export interface CalendarFilter {
  /** Every impact, else high only. */
  all: boolean;
  /** Currencies switched off. */
  off: readonly string[];
}

const DAY = 86_400_000;
const REFRESH_MS = 30 * 60_000;
export const DAYS_AHEAD = 30;

const pad = (n: number) => String(n).padStart(2, "0");
/** Day in the browser's time zone, YYYY-MM-DD. */
export function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const eventDay = (e: CalendarEvent): string =>
  e.time ? localDay(Date.parse(e.time)) : e.day;

export const isPast = (e: CalendarEvent, now: number): boolean =>
  e.time ? Date.parse(e.time) < now : e.day < localDay(now);

/** Events from the start of today that pass the filter, in the order received. */
export function pickEvents(
  events: readonly CalendarEvent[],
  f: CalendarFilter,
  now: number,
): CalendarEvent[] {
  const today = localDay(now);
  return events.filter(
    (e) => (f.all || e.impact === "high") && !f.off.includes(e.currency) && eventDay(e) >= today,
  );
}

/** The next event with a fixed time, or null. */
export const nextEvent = (events: readonly CalendarEvent[], now: number): CalendarEvent | null =>
  events.find((e) => e.time !== null && Date.parse(e.time) >= now) ?? null;

/** Time left as days, hours and minutes. */
export function timeLeft(ms: number): { d: number; h: number; m: number } {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60), m: m % 60 };
}

const isEvent = (v: unknown): v is CalendarEvent => {
  const e = v as CalendarEvent;
  return Boolean(
    e &&
    typeof e.id === "string" &&
    typeof e.title === "string" &&
    typeof e.day === "string" &&
    (e.time === null || Number.isFinite(Date.parse(e.time))) &&
    ["low", "medium", "high"].includes(e.impact) &&
    /^https:\/\//.test(e.url),
  );
};

/** Reads the calendar at most every 30 minutes; a failed read keeps the last events. */
export class CalendarFeed {
  events: CalendarEvent[] = [];
  sources: CalendarSource[] = [];
  status: "loading" | "ready" | "error" = "loading";
  private readAt = -Infinity;
  private busy = false;
  private readonly subs = new Set<() => void>();

  constructor(
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
    private readonly now: () => number = Date.now,
  ) {}

  subscribe(fn: () => void): void {
    this.subs.add(fn);
  }

  async refresh(force = false): Promise<void> {
    if (this.busy || (!force && this.now() - this.readAt < REFRESH_MS)) return;
    this.busy = true;
    this.readAt = this.now();
    const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    try {
      const q = `from=${day(this.now() - DAY)}&to=${day(this.now() + (DAYS_AHEAD + 1) * DAY)}`;
      const r = await this.fetcher(`/api/feed/v1/calendar?${q}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`calendar ${r.status}`);
      const body = (await r.json()) as { events?: unknown; sources?: unknown };
      if (!Array.isArray(body.events)) throw new Error("calendar: no events");
      this.events = body.events.filter(isEvent);
      this.sources = (Array.isArray(body.sources) ? body.sources : []).filter(
        (s: CalendarSource) => typeof s?.name === "string" && /^https:\/\//.test(s.url),
      );
      this.status = "ready";
    } catch {
      this.status = "error";
    }
    this.busy = false;
    for (const fn of this.subs) fn();
  }
}

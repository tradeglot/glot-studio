// Economic calendar data (the feed relay, GET /api/feed/v1/calendar): official release
// dates of US, euro area, UK and Japan statistics and central bank decisions. Public, no sign-in.
// Published figures come with a release once the agency has them; there are no forecasts. Pure
// helpers plus one cached reader.
export const CURRENCIES = ["USD", "EUR", "GBP", "JPY"] as const;
export type Impact = "low" | "medium" | "high";

/** One published figure, as decimal strings (a rate may be a range); null when not known. */
export interface CalendarFigure {
  id: string;
  /** English name, shown when this version has no text of its own for `id`. */
  label: string;
  unit: string;
  actual: string | null;
  previous: string | null;
}

export interface CalendarEvent {
  id: string;
  kind: string;
  /** English name, shown when this version has no text of its own for `kind`. */
  title: string;
  period?: string;
  /** The month (2026-12) or quarter (2026-Q4) the figures are about. */
  reference?: string;
  /** The first one is the headline. */
  results?: CalendarFigure[];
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
  /** The last seven days instead of the days ahead. */
  past?: boolean;
}

const DAY = 86_400_000;
const REFRESH_MS = 30 * 60_000;
/** While figures of a release that just came out are missing. */
const WAITING_MS = 2 * 60_000;
const WAIT_FOR_MS = 3 * 3_600_000;
export const DAYS_BACK = 7;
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

/** The figures of a release that is out are not in yet. */
export const isWaiting = (e: CalendarEvent, now: number): boolean =>
  isPast(e, now) && e.results !== undefined && e.results[0]?.actual === null;

/** Events from the start of today (or before it, for `past`) that pass the filter, as received. */
export function pickEvents(
  events: readonly CalendarEvent[],
  f: CalendarFilter,
  now: number,
): CalendarEvent[] {
  const today = localDay(now);
  return events.filter(
    (e) =>
      (f.all || e.impact === "high") &&
      !f.off.includes(e.currency) &&
      (f.past ? eventDay(e) < today : eventDay(e) >= today),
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

const text = (v: unknown) => v === null || typeof v === "string";
/** The event without figures this version cannot read. */
function clean(e: CalendarEvent): CalendarEvent {
  const { results, ...rest } = e;
  const good = (Array.isArray(results) ? results : []).filter(
    (r) =>
      typeof r?.id === "string" &&
      typeof r.label === "string" &&
      typeof r.unit === "string" &&
      text(r.actual) &&
      text(r.previous),
  );
  return good.length ? { ...rest, results: good } : rest;
}

/**
 * Reads the calendar at most every 30 minutes, or every two while a release of the last three hours
 * has no figures yet; a failed read keeps the last events.
 */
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

  private rest(): number {
    const now = this.now();
    const fresh = (e: CalendarEvent) =>
      e.time !== null && now - Date.parse(e.time) < WAIT_FOR_MS && isWaiting(e, now);
    return this.events.some(fresh) ? WAITING_MS : REFRESH_MS;
  }

  async refresh(force = false): Promise<void> {
    if (this.busy || (!force && this.now() - this.readAt < this.rest())) return;
    this.busy = true;
    this.readAt = this.now();
    const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    try {
      const q = `from=${day(this.now() - (DAYS_BACK + 1) * DAY)}&to=${day(this.now() + (DAYS_AHEAD + 1) * DAY)}`;
      const r = await this.fetcher(`/api/feed/v1/calendar?${q}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`calendar ${r.status}`);
      const body = (await r.json()) as { events?: unknown; sources?: unknown };
      if (!Array.isArray(body.events)) throw new Error("calendar: no events");
      this.events = body.events.filter(isEvent).map(clean);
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

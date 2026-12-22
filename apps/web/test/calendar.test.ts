import { describe, expect, it, vi } from "vitest";
import {
  CalendarFeed,
  isPast,
  isWaiting,
  nextEvent,
  pickEvents,
  timeLeft,
  type CalendarEvent,
} from "../src/trader/calendar";

const NOW = new Date(2027, 0, 13, 9, 0).getTime(); // local time: days are the browser's
const at = (d: number, hour: number) => new Date(2027, 0, d, hour).toISOString();
const ev = (
  id: string,
  currency: string,
  impact: CalendarEvent["impact"],
  time: string | null,
  day = "2027-01-13",
): CalendarEvent => ({
  id,
  kind: id,
  title: id,
  currency,
  impact,
  day,
  time,
  source: "bls",
  url: "https://www.bls.gov/schedule/",
});
const yesterday = ev("old", "USD", "high", at(12, 20));
const early = ev("early", "GBP", "high", at(13, 7));
const cpi = ev("us_cpi", "USD", "high", at(13, 20));
const minor = ev("eu_retail", "EUR", "low", at(14, 11));
const boj = ev("boj_rate", "JPY", "high", null, "2027-01-22");
const ALL = [yesterday, early, cpi, minor, boj];
const ids = (l: CalendarEvent[]) => l.map((e) => e.id);

describe("economic calendar", () => {
  it("shows today and later, high impact first choice, by currency", () => {
    expect(ids(pickEvents(ALL, { all: false, off: [] }, NOW))).toEqual([
      "early",
      "us_cpi",
      "boj_rate",
    ]);
    expect(ids(pickEvents(ALL, { all: true, off: ["USD", "GBP"] }, NOW))).toEqual([
      "eu_retail",
      "boj_rate",
    ]);
  });

  it("finds the next release and never counts down to one without a time", () => {
    expect(isPast(early, NOW)).toBe(true);
    expect(isPast(boj, NOW)).toBe(false);
    expect(nextEvent(ALL, NOW)?.id).toBe("us_cpi");
    expect(nextEvent([boj], NOW)).toBeNull();
    expect(timeLeft((26 * 60 + 5) * 60_000)).toEqual({ d: 1, h: 2, m: 5 });
  });

  it("keeps the last events when a refresh fails, and rests 30 minutes", async () => {
    let now = NOW;
    let ok = true;
    const fetcher = vi.fn(async () =>
      ok
        ? Response.json({ events: [cpi, { id: 1 }], sources: [] })
        : new Response("no", { status: 503 }),
    );
    const feed = new CalendarFeed(fetcher as unknown as typeof fetch, () => now);
    await feed.refresh();
    expect([feed.status, ids(feed.events)]).toEqual(["ready", ["us_cpi"]]);
    await feed.refresh();
    expect(fetcher).toHaveBeenCalledTimes(1);
    ok = false;
    now += 31 * 60_000;
    await feed.refresh();
    expect([feed.status, ids(feed.events)]).toEqual(["error", ["us_cpi"]]);
  });

  it("shows the last days only when asked", () => {
    expect(ids(pickEvents(ALL, { all: false, off: [], past: true }, NOW))).toEqual(["old"]);
  });

  it("drops figures it cannot read, and reads again soon while a fresh release has none", async () => {
    let now = NOW;
    const yoy = {
      id: "yoy",
      label: "x",
      unit: "%",
      actual: null as string | null,
      previous: "3.7",
    };
    const out = { ...early, time: at(13, 9), results: [yoy, { id: "bad", actual: 3 }] };
    const fetcher = vi.fn(async () => Response.json({ events: [out], sources: [] }));
    const feed = new CalendarFeed(fetcher as unknown as typeof fetch, () => now);
    await feed.refresh();
    expect(feed.events[0]!.results).toEqual([yoy]);
    now += 3 * 60_000;
    expect(isWaiting(feed.events[0]!, now)).toBe(true);
    yoy.actual = "3.4";
    await feed.refresh();
    expect(fetcher).toHaveBeenCalledTimes(2);
    now += 3 * 60_000;
    expect(isWaiting(feed.events[0]!, now)).toBe(false);
    await feed.refresh();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

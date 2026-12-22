import { describe, expect, it } from "vitest";
import {
  cents,
  dailyPnl,
  monthKey,
  monthSummary,
  monthWeeks,
  shiftMonth,
  venueChange,
  venueDayResults,
} from "../src/trader/pnl-calendar";

const at = (day: number, hour = 12) => Date.UTC(2026, 11, day, hour);

describe("P/L calendar", () => {
  it("sums closed results per UTC day of the month and leaves other months out", () => {
    const days = dailyPnl(
      [
        { pnl: 10.1, closedAt: at(1) },
        { pnl: 15.28, closedAt: at(1, 23) },
        { pnl: -12.29, closedAt: at(2) },
        { pnl: 99, closedAt: Date.UTC(2026, 10, 30, 23, 59) },
        { pnl: 5, closedAt: Date.UTC(2027, 0, 1) },
      ],
      "2026-12",
    );
    expect([...days.keys()]).toEqual(["2026-12-01", "2026-12-02"]);
    expect(days.get("2026-12-01")).toEqual({ day: "2026-12-01", pnl: 25.38, trades: 2 });
    expect(days.get("2026-12-02")!.pnl).toBe(-12.29);
  });

  it("lays out the month Sunday first with blanks outside it", () => {
    // 1 December 2026 is a Tuesday; 31 days.
    const weeks = monthWeeks("2026-12");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      null,
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(weeks[4]).toEqual([
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      null,
      null,
    ]);
    // February 2026 starts on a Sunday and fills exactly four weeks.
    expect(monthWeeks("2026-02")).toHaveLength(4);
  });

  it("moves between months across years", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthKey(at(19))).toBe("2026-12");
  });

  it("sums the month: net, up and down days, best and worst", () => {
    const s = monthSummary(
      dailyPnl(
        [
          { pnl: 25.38, closedAt: at(1) },
          { pnl: -12.29, closedAt: at(2) },
          { pnl: 78.14, closedAt: at(4) },
          { pnl: -26.8, closedAt: at(7) },
          { pnl: 0, closedAt: at(8) },
        ],
        "2026-12",
      ),
    );
    expect(s.net).toBe(64.43);
    expect(s.trades).toBe(5);
    expect([s.upDays, s.downDays]).toEqual([2, 2]);
    expect(s.best!.day).toBe("2026-12-04");
    expect(s.worst!.pnl).toBe(-26.8);
  });

  it("has no best or worst day in an empty month", () => {
    const s = monthSummary(dailyPnl([], "2026-12"));
    expect(s).toEqual({ net: 0, trades: 0, upDays: 0, downDays: 0, best: null, worst: null });
  });
});

describe("venue P/L from daily values", () => {
  const NOW = Date.UTC(2026, 11, 19, 9);
  const points = [
    { day: "2026-12-15", equity: "1700.00" },
    { day: "2026-12-16", equity: "1750.50" },
    { day: "2026-12-17", equity: "1800.00" },
    // 18 missing: 17 has nothing to compare with.
    { day: "2026-12-19", equity: "1876.69" },
  ];

  it("turns daily values into day results, today against the value now, exact in cents", () => {
    const r = venueDayResults(points, "1880.0099", NOW);
    expect(r.map((x) => [new Date(x.closedAt).toISOString().slice(0, 10), x.pnl])).toEqual([
      ["2026-12-15", 50.5],
      ["2026-12-16", 49.5],
      ["2026-12-19", 3.31],
    ]);
    expect(venueDayResults(points, null, NOW)).toHaveLength(2);
    expect(cents("0.1")).toBe(10n);
    expect(cents("-1")).toBeNull();
  });

  it("changes over a span from its first point to the value now", () => {
    expect(venueChange(points, "1870.00", NOW, 7)).toEqual({ amount: 170, pct: 10 });
    expect(venueChange(points, "1870.00", NOW, 1)).toEqual({ amount: -6.69, pct: -0.36 });
    expect(venueChange([], "1870.00", NOW, 7)).toBeNull();
    expect(venueChange(points, null, NOW, 7)).toBeNull();
  });
});

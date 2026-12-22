import { describe, expect, it } from "vitest";
import {
  biggestMover,
  nextOpen,
  reportParts,
  reportTiles,
  reportTime,
  type ReportInput,
} from "../src/trader/report";

const H = 3_600_000;
const day = Date.UTC(2026, 11, 18);
const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  equity: 10_240.18,
  dayStartEquity: 10_227.41,
  openOrders: 3,
  dailyLossPct: 3,
  movers: [],
  partnerBuys: null,
  now: day + 2 * H,
  timeZone: "UTC",
  ...over,
});

describe("reportTiles", () => {
  it("equity, today's P/L, open orders and loss left", () => {
    expect(reportTiles(input())).toEqual({
      equity: 10_240.18,
      todayPnl: 12.77,
      openOrders: 3,
      lossLeft: 306.82,
    });
  });
  it("loss left shrinks with today's loss and stops at 0", () => {
    expect(reportTiles(input({ equity: 10_000, dayStartEquity: 10_100 })).lossLeft).toBe(203);
    expect(reportTiles(input({ equity: 9_000, dayStartEquity: 10_000 })).lossLeft).toBe(0);
  });
});

describe("paragraph", () => {
  it("biggest mover by absolute change", () => {
    const m = biggestMover([
      { symbol: "BTCUSDT", pct: 0.8 },
      { symbol: "XAUUSD", pct: -1.2 },
      { symbol: "ETHUSDT", pct: Number.NaN },
    ]);
    expect(m?.symbol).toBe("XAUUSD");
  });
  it("next session opening, in the given time zone", () => {
    expect(nextOpen(day + 2 * H, "UTC")).toEqual({ id: "europe", at: "08:00" });
    expect(nextOpen(day + 10 * H, "UTC")).toEqual({ id: "us", at: "13:30" });
    expect(nextOpen(day + 22 * H, "UTC")).toEqual({ id: "asia", at: "00:00" });
    expect(nextOpen(day + 10 * H, "Asia/Ho_Chi_Minh").at).toBe("20:30");
  });
  it("parts: mover, Acme when known, next session", () => {
    const parts = reportParts(
      input({ movers: [{ symbol: "XAUUSD", pct: 0.42 }], partnerBuys: 2, now: day + 10 * H }),
    );
    expect(parts).toEqual([
      { key: "trader.report.text.up", vars: { symbol: "XAUUSD", pct: "0.42" } },
      { key: "trader.report.text.partner", vars: { n: 2 } },
      { key: "trader.report.text.next.us", vars: { time: "13:30" } },
    ]);
    expect(reportParts(input())[0]!.key).toBe("trader.report.text.noPrices");
    expect(reportParts(input({ movers: [{ symbol: "A", pct: -0.01 }] }))[0]!.key).toBe(
      "trader.report.text.flat",
    );
    expect(reportParts(input({ movers: [{ symbol: "A", pct: -2 }] }))[0]!.key).toBe(
      "trader.report.text.down",
    );
  });
  it("morning time label", () => {
    expect(reportTime(new Date(2026, 11, 18, 7, 30))).toBe("07:30");
    expect(reportTime(new Date(2026, 11, 18, 11, 59))).toBe("07:30");
    expect(reportTime(new Date(2026, 11, 18, 7, 29))).toBeNull();
    expect(reportTime(new Date(2026, 11, 18, 15, 0))).toBeNull();
  });
});

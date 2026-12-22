import { describe, expect, it } from "vitest";
import { aggregateBars, barAtTime, barStep, loadGrid, saveGrid } from "../src/run/grid-data";

const MIN = 60_000;
const bar = (m: number, close: number, volume = 1) => ({
  time: m * MIN,
  open: close - 1,
  high: close + 2,
  low: close - 3,
  close,
  volume,
});

describe("multi-timeframe grid data", () => {
  it("joins one-minute candles into five-minute ones, gaps included", () => {
    const bars = [bar(3, 10), bar(4, 14), bar(5, 12), bar(9, 8), bar(16, 20)];
    expect(barStep(bars)).toBe(MIN);
    expect(aggregateBars(bars, "M5")).toEqual([
      { time: 0, open: 9, high: 16, low: 7, close: 14, volume: 2 },
      { time: 5 * MIN, open: 11, high: 14, low: 5, close: 8, volume: 2 },
      { time: 15 * MIN, open: 19, high: 22, low: 17, close: 20, volume: 1 },
    ]);
    expect(bars[0]).toEqual(bar(3, 10));
  });

  it("refuses a timeframe shorter than the file's candles or one they do not fit", () => {
    const hourly = [bar(0, 10), bar(60, 11), bar(120, 12)];
    expect(aggregateBars(hourly, "M15")).toBeNull();
    expect(aggregateBars(hourly, "H1")).toHaveLength(3);
    expect(aggregateBars([bar(0, 1), bar(10, 1)], "M15")).toBeNull();
  });

  it("finds the candle that holds a time", () => {
    const h1 = [bar(0, 1), bar(60, 1), bar(120, 1)];
    expect(barAtTime(h1, 75 * MIN)).toBe(1);
    expect(barAtTime(h1, 179 * MIN)).toBe(2);
    expect(barAtTime(h1, 180 * MIN)).toBeNull();
    expect(barAtTime(h1, -1)).toBeNull();
    expect(barAtTime([], 0)).toBeNull();
  });

  it("remembers the layout and ignores broken values", () => {
    let v: string | null = null;
    const s = { getItem: () => v, setItem: (_: string, x: string) => void (v = x) };
    expect(loadGrid(s)).toEqual({ count: 1, timeframes: ["M15", "H1", "H4"] });
    saveGrid({ count: 4, timeframes: ["M5", "H1", "D1"] }, s);
    expect(loadGrid(s)).toEqual({ count: 4, timeframes: ["M5", "H1", "D1"] });
    v = '{"count":9,"timeframes":["W1"]}';
    expect(loadGrid(s)).toEqual({ count: 1, timeframes: ["M15", "H1", "H4"] });
  });
});

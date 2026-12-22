import { describe, expect, it } from "vitest";
import { barsFromCsv, bisect } from "../src";
import {
  barAt,
  decimalsFor,
  extent,
  formatNumber,
  niceStep,
  visibleRange,
  xOf,
} from "../src/scale";

describe("scale", () => {
  const v = { end: 99, barWidth: 10 };

  it("maps bars to x and back", () => {
    for (const i of [99, 90, 42]) expect(barAt(xOf(i, 500, v), 500, v)).toBe(i);
  });

  it("finds the visible range", () => {
    expect(visibleRange(100, 500, v)).toEqual([49, 99]);
    expect(visibleRange(10, 500, v)).toEqual([0, 9]);
  });

  it("pads extents, skips na and picks nice steps", () => {
    expect(extent([1, null, 3], 0)).toEqual([1, 3]);
    expect(niceStep(10, 5)).toBe(2);
    expect(decimalsFor(0.05)).toBe(2);
    expect(formatNumber(4116.4, 2)).toBe("4,116.40");
    expect(formatNumber(-1.5, 1)).toBe("−1.5");
  });
});

describe("data", () => {
  it("reads CSV bars and finds bars by time", () => {
    const bars = barsFromCsv(
      "time,open,high,low,close\n1000,1,2,0.5,1.5\n2000,1.5,2,1,1\nbad,row\n",
    );
    expect(bars).toHaveLength(2);
    expect(bisect(bars, 1500)).toBe(0);
    expect(bisect(bars, 2000)).toBe(1);
  });
});

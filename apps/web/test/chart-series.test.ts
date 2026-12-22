import { describe, expect, it } from "vitest";
import { reportOf, type ChartBlock } from "../src/trader/answer-report";

const bar = (i: number): number[] => [i, 100 + i, 102 + i, 99 + i, 101 + i];

function chartOf(raw: Record<string, unknown>): ChartBlock {
  const r = reportOf({
    kind: "report",
    blocks: [{ type: "chart", symbol: "XAUUSD", timeframe: "H1", ...raw }],
  })!;
  return r.blocks[0] as ChartBlock;
}

describe("technical chart series", () => {
  it("keeps the newest candles and the line values of the candles kept", () => {
    const candles = Array.from({ length: 210 }, (_, i) => bar(i));
    candles[205] = [1, Number.NaN, 2, 3, 4];
    const values = candles.map((_, i) => i);
    const c = chartOf({ levels: [], candles, lines: [{ name: "SMA20", values }] });
    expect(c.candles).toHaveLength(199);
    expect(c.candles.at(-1)![0]).toBe(209);
    expect(c.lines[0]!.values).toHaveLength(199);
    expect(c.lines[0]!.values.includes(205)).toBe(false);
    expect(c.lines[0]!.values.at(-1)).toBe(209);
  });
});

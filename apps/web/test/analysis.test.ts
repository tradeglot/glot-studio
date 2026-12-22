import { describe, expect, it } from "vitest";
import { inputRanges, windowPlan } from "../src/backtest/analysis";

describe("analysis parameters", () => {
  it("ranges the first two numeric inputs from half to double", () => {
    const src = 'glot 0.3\ninput fast = 10\ninput name = "x"\ninput slow = 30\ninput third = 2\n';
    expect(inputRanges(src)).toEqual({
      fast: { from: 5, to: 20, step: 3 },
      slow: { from: 15, to: 60, step: 8 },
    });
    expect(inputRanges("input k = 1.5")).toEqual({ k: { from: 0.75, to: 3, step: 0.375 } });
    expect(inputRanges("let x = 3")).toEqual({});
  });

  it("plans four windows after a 40% training window", () => {
    expect(windowPlan(2000)).toEqual({ windows: 4, trainBars: 800, stepBars: 300 });
  });
});

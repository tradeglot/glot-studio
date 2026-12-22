import { describe, expect, it } from "vitest";
import { equityCurve } from "../src/backtest/equity";
import type { GlotReport } from "../src/backtest/report";

const trade = (exit: number, pnl: string) => ({
  exit_time: exit,
  pnl: { amount: pnl, currency: "USD" },
});

describe("equityCurve", () => {
  it("adds closed P/L in exit order and measures drawdown from the peak", () => {
    const r = {
      data: { from: 0, to: 100 },
      trades: [trade(30, "-50"), trade(10, "100"), trade(20, "25"), trade(40, "10")],
    } as unknown as GlotReport;
    const pts = equityCurve(r);
    expect(pts.map((p) => p.equity)).toEqual([0, 100, 125, 75, 85]);
    expect(pts.map((p) => p.drawdown)).toEqual([0, 0, 0, -50, -40]);
  });
});

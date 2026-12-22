import { describe, expect, it } from "vitest";
import { EngineClient, EngineError, InProcessTransport } from "@glot-studio/engine-client";
import { createMockEngine } from "../src";

const csv = [
  "time,open,high,low,close",
  ...Array.from({ length: 1500 }, (_, i) => {
    const c = (100 + 10 * Math.sin(i / 4) + 4 * Math.sin(i / 23)).toFixed(2);
    return `${i * 3600000},${c},${c},${c},${c}`;
  }),
].join("\n");

async function ready(program = 'glot 0.3\nstrategy "s"\ninput fast = 10\n') {
  const c = new EngineClient(new InProcessTransport(createMockEngine()));
  await c.start({ name: "t", version: "0" });
  await c.openWorkspace("mem://t");
  await c.filesChanged([
    { path: "s.glot", content: program },
    { path: "b.csv", content: csv },
  ]);
  const d = await c.importData({
    file: "b.csv",
    dataset: "d",
    symbol: "X",
    profile: { costs: "none" },
  });
  const params = {
    entry: "s.glot",
    data: { dataset: "d", symbol: "X", timeframe: d.timeframe, from: d.from, to: d.to },
  };
  return { c, params };
}

describe("mock analyses", () => {
  it("walk-forward windows test after training, and too many windows give GLT-E1203", async () => {
    const { c, params } = await ready();
    const r = await c.walkForward({ ...params, windows: 4, trainBars: 200, stepBars: 100 });
    expect(r.windows).toHaveLength(4);
    for (const w of r.windows) expect(w.train.to).toBeLessThan(w.test.from);
    const e = await c
      .walkForward({ ...params, windows: 20, trainBars: 200, stepBars: 100 })
      .catch((x) => x);
    expect(e).toBeInstanceOf(EngineError);
    expect((e as EngineError).glt).toBe("GLT-E1203");
  });

  it("optimize crosses the ranges and picks the best score", async () => {
    const { c, params } = await ready();
    const r = await c.optimize({
      ...params,
      ranges: { a: { from: 1, to: 3, step: 1 }, b: { from: 5, to: 6, step: 1 } },
    });
    expect(r.trialCount).toBe(6);
    expect(r.trials.every((t) => (t.score ?? 0) <= r.best.score)).toBe(true);
  });

  it("Monte Carlo reads the report and refuses under 30 trades", async () => {
    const { c, params } = await ready();
    const run = await c.backtest(params);
    const r = await c.monteCarlo({ report: run.report, capital: 10_000, runs: 200 });
    expect(r.netProfit.histogram.counts).toHaveLength(20);
    expect(r.netProfit.low).toBeLessThanOrEqual(r.netProfit.high);
    const e = await c.monteCarlo({ pnl: [1, -1], capital: 100 }).catch((x) => x);
    expect((e as EngineError).glt).toBe("GLT-E1204");
  });

  it("repaint check fails a lookahead program", async () => {
    const ok = await ready();
    expect((await ok.c.repaintCheck(ok.params)).status).toBe("pass");
    const bad = await ready(
      'glot 0.3\nindicator "p"\nlet h = data.series(symbol, M5, lookahead = on)\n',
    );
    expect((await bad.c.repaintCheck(bad.params)).status).toBe("fail");
  });
});

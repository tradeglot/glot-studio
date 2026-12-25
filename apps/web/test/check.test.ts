import { describe, expect, it } from "vitest";
import type { DataAdapter, FeedBar, HistoryRequest, SymbolEntry } from "@glot-studio/data-feed";
import {
  walkForwardEfficiency,
  type MonteCarloResult,
  type WalkForwardResult,
} from "@glot-studio/engine-client";
import { ToolRunner, type ProposedEdit } from "../src/ai/tools";
import type { GlotReport, SegmentMetrics } from "../src/backtest/report";
import { fetchHistory, marketFile, slippageUnits } from "../src/check/market";
import { checkPath, checkPrompt, CHECK_MARKER } from "../src/check/prompt";
import { askPartner, clean, partnerBody } from "../src/check/partner-eval";
import { judge } from "../src/check/verdict";
import type { Workspace } from "../src/workspace/workspace";

const money = (amount: number) => ({ amount: String(amount), currency: "USDT" });
function seg(net: number, trades: number, pf: number, dd = 0.05, win = 0.5): SegmentMetrics {
  return {
    from: 0,
    to: 1,
    trades,
    netProfit: money(net),
    grossProfit: money(0),
    grossLoss: money(0),
    profitFactor: pf,
    winRate: win,
    expectancyMoney: money(0),
    maxDrawdown: money(0),
    maxDrawdownPct: dd,
    sharpe: null,
    sortino: null,
    longestLosingStreak: 0,
    avgHoldingBars: null,
  };
}
function report(is: SegmentMetrics, oos: SegmentMetrics, over: Partial<GlotReport> = {}) {
  return {
    costs: { included: true, commission: "0.1%", spread: "0", slippage: "2", swap: "0" },
    trials: 1,
    segments: { inSample: is, outOfSample: oos, full: is },
    ...over,
  } as GlotReport;
}
const wf = (oos: number, eff: number | null, is = 500) =>
  ({
    windows: [1, 2, 3, 4],
    inSampleNetProfit: is,
    outOfSampleNetProfit: oos,
    efficiency: eff,
  }) as unknown as WalkForwardResult;
const mc = (ruin: number, worstDd: number) =>
  ({
    probabilityOfRuin: ruin,
    ruinLevel: 50,
    capital: 10000,
    maxDrawdown: { high: worstDd },
  }) as unknown as MonteCarloResult;

describe("walk-forward efficiency", () => {
  it("has no value when training made no profit", () => {
    expect(walkForwardEfficiency(wf(-900, 45, -20))).toBeNull();
    expect(walkForwardEfficiency(wf(300, -2, -20))).toBeNull();
    expect(walkForwardEfficiency(wf(200, 0.8))).toBe(0.8);
  });
});

describe("judge", () => {
  it("passes only when every check is OK", () => {
    const r = judge({
      report: report(seg(900, 80, 1.6), seg(300, 40, 1.4)),
      walkForward: wf(200, 0.8),
      monteCarlo: mc(0, 1500),
    });
    expect(r.verdict).toBe("passes");
    expect(r.findings.every((f) => f.level === "ok")).toBe(true);
  });

  it("calls in-sample profit with out-of-sample loss overfitting", () => {
    const r = judge({
      report: report(seg(900, 80, 1.6), seg(-200, 40, 0.8)),
      walkForward: wf(-10, 0.1),
      monteCarlo: mc(0, 1500),
    });
    expect(r.verdict).toBe("notReady");
    expect(r.findings.map((f) => f.id)).toContain("oosLoses");
    expect(r.findings[0]!.level).toBe("fail");
  });

  it("fails a run without costs and with too few trades", () => {
    const r = judge({
      report: report(seg(900, 20, 1.6), seg(100, 4, 1.4), {
        costs: { included: false } as GlotReport["costs"],
      }),
    });
    const ids = r.findings.map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining(["noCosts", "tooFewTrades", "wfMissing", "mcMissing"]),
    );
    expect(r.verdict).toBe("notReady");
  });

  it("warns on weak results that are not outright failures", () => {
    const r = judge({
      report: report(seg(900, 80, 3.5, 0.05, 0.85), seg(100, 25, 1.1, 0.12), { trials: 49 }),
      walkForward: wf(50, 0.3),
      monteCarlo: mc(0.01, 4000),
    });
    expect(r.verdict).toBe("needsWork");
    expect(r.findings.map((f) => f.id)).toEqual(
      expect.arrayContaining([
        "fewTrades",
        "pfDrop",
        "ddGrows",
        "tooGood",
        "trials",
        "wfWeak",
        "mcDrawdown",
      ]),
    );
  });
});

describe("fetchHistory", () => {
  const sym = {
    symbol: "TG:CR:BTCUSDT",
    venueSymbol: "BTCUSDT",
    tickSize: "0.01",
    currency: "USDT",
  } as SymbolEntry;
  const H = 3_600_000;
  const bar = (time: number): FeedBar => ({
    time,
    open: "1",
    high: "2",
    low: "0.5",
    close: "100",
    volume: "3",
  });
  function adapter(total: number, calls: HistoryRequest[]): DataAdapter {
    const end = total * H;
    return {
      resolve: async () => sym,
      history: async (_s: unknown, _tf: unknown, req: HistoryRequest) => {
        calls.push(req);
        const to = req.to ?? end;
        const bars: FeedBar[] = [];
        for (let t = to; t > to - (req.countBack ?? 1000) * H && t > 0; t -= H)
          bars.unshift(bar(t));
        return { bars, noData: bars.length === 0 };
      },
    } as unknown as DataAdapter;
  }

  it("pages back in 1,000-bar steps and returns oldest first", async () => {
    const calls: HistoryRequest[] = [];
    const m = await fetchHistory("btcusdt", "H1", 2500, adapter(10_000, calls));
    expect(m.bars).toHaveLength(2500);
    expect(calls.map((c) => c.countBack)).toEqual([1000, 1000, 500]);
    expect(m.bars[0]!.time).toBeLessThan(m.bars.at(-1)!.time);
    expect(new Set(m.bars.map((b) => b.time)).size).toBe(2500);
    expect(m.csv.split("\n")[0]).toBe("time,open,high,low,close,volume");
    expect(marketFile(m)).toBe("data/binance-btcusdt-h1.csv");
  });

  it("stops when the venue has no older bars", async () => {
    const m = await fetchHistory("BTCUSDT", "H1", 5000, adapter(1200, []));
    expect(m.bars).toHaveLength(1200);
  });

  it("works out slippage in price units on the tick", () => {
    expect(slippageUnits([bar(1), bar(2)], 0.02, "0.01")).toBe(0.02);
  });
});

describe("check prompt", () => {
  it("names a free file from the idea, Vietnamese included", () => {
    expect(checkPath("Mua BTC khi EMA 20 cắt lên đường EMA 50", [])).toBe(
      "strategies/check-mua-btc-khi-ema-20.glot",
    );
    expect(checkPath("Mua BTC", ["strategies/check-mua-btc.glot"])).toBe(
      "strategies/check-mua-btc-2.glot",
    );
  });

  it("carries the marker, the file and the no-profit-promise rule", () => {
    const p = checkPrompt({
      idea: "buy dips",
      path: "strategies/check-buy-dips.glot",
      symbol: "BTCUSDT",
      timeframe: "H1",
    });
    expect(p.startsWith(CHECK_MARKER)).toBe(true);
    expect(p).toContain("`strategies/check-buy-dips.glot`");
    expect(p).toMatch(/Never promise profit/);
  });
});

describe("write_file tool", () => {
  it("proposes the whole file and never saves", async () => {
    const proposed: ProposedEdit[] = [];
    const files = new Map([["strategies/x.glot", "// draft\n"]]);
    const r = new ToolRunner({
      ws: { files } as unknown as Workspace,
      engine: null,
      propose: (e) => proposed.push(e),
    });
    const out = await r.run("write_file", {
      path: "strategies/x.glot",
      summary: "s",
      content: "glot 0.3\n",
    });
    expect(out.isError).toBe(false);
    expect(proposed[0]).toMatchObject({ before: "// draft\n", after: "glot 0.3\n" });
    expect(files.get("strategies/x.glot")).toBe("// draft\n");
    expect(
      (await r.run("write_file", { path: "nope.glot", summary: "", content: "x" })).isError,
    ).toBe(true);
  });
});

describe("Acme second opinion", () => {
  const rep = report(seg(900, 80, 1.6), seg(300, 40, 1.4));
  const mcr = {
    probabilityOfRuin: 0.01,
    capital: 10000,
    maxDrawdown: { low: 100, median: 500, high: 1500 },
  } as unknown as MonteCarloResult;
  const answer = (status: number, body: unknown) => async () =>
    new Response(JSON.stringify(body), { status });

  it("sends results only, with Monte Carlo as p5/p50/p95", () => {
    const b = partnerBody({ report: rep, walkForward: null, monteCarlo: mcr, lang: "vi" });
    expect(Object.keys(b).sort()).toEqual(["lang", "monte_carlo", "report"]);
    expect(b.monte_carlo).toMatchObject({ maxDrawdown: { p5: 100, p50: 500, p95: 1500 } });
  });

  it("maps answers and refusals", async () => {
    const req = { report: rep, walkForward: null, monteCarlo: null, lang: "en" as const };
    const ok = await askPartner(req, answer(200, { verdict: "passes", model_id: "m" }));
    expect(ok).toMatchObject({ kind: "ok", evaluation: { verdict: "passes" } });
    expect(await askPartner(req, answer(401, {}))).toEqual({ kind: "signIn" });
    expect(await askPartner(req, answer(503, {}))).toEqual({ kind: "unavailable" });
    expect(await askPartner(req, answer(429, {}))).toEqual({ kind: "quota" });
    expect(await askPartner(req, answer(200, { verdict: "great" }))).toEqual({ kind: "error" });
  });

  it("drops malformed fields from Acme's answer", () => {
    const e = clean({
      verdict: "needs_work",
      overfit_probability: 7,
      findings: [{ level: "warn", text: "ok" }, { level: "boom", text: "x" }, null, "x"],
      regimes: [{ regime: "trend", trades: 3, net: "12.5", profit_factor: 1.2 }, { regime: "r" }],
      money: "lots",
      similar_acme_strategies: { not: "a list" },
    })!;
    expect(e.overfit_probability).toBeNull();
    expect(e.findings).toEqual([{ level: "warn", code: "", text: "ok" }]);
    expect(e.regimes).toHaveLength(1);
    expect(e.regimes![0]!.net).toBe(12.5);
    expect(e.money).toBeUndefined();
    expect(e.similar_strategies).toEqual([]);
    expect(clean("nope")).toBeNull();
  });
});

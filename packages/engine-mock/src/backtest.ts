// Mock `data/import` and `backtest/run`: a toy moving-average cross on the CSV closes,
// returned in the glot-report 1.0 shape. Numbers are not the engine's; only shapes matter.

export interface MockDataset {
  file: string;
  symbol: string;
  profile: Record<string, unknown>;
}

export interface Bars {
  time: number[];
  close: number[];
}

export function parseBars(csv: string): Bars {
  const [head = "", ...rows] = csv.trim().split("\n");
  const cols = head.toLowerCase().split(",");
  const ti = cols.indexOf("time");
  const ci = cols.indexOf("close");
  if (ti < 0 || ci < 0) throw new Error("CSV header needs time,open,high,low,close");
  const time: number[] = [];
  const close: number[] = [];
  for (const r of rows) {
    const c = r.split(",");
    time.push(Number(c[ti]));
    close.push(Number(c[ci]));
  }
  return { time, close };
}

function sma(xs: number[], n: number, i: number): number | null {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += xs[k]!;
  return s / n;
}

const money = (v: number, currency: string) => ({ amount: v.toFixed(2), currency });

export function mockReport(entry: string, ds: MockDataset, bars: Bars, inSamplePct: number) {
  const currency = String(ds.profile.currency ?? "USD");
  const capital = Number(ds.profile.capital ?? 10000);
  const costsNone = ds.profile.costs === "none";
  const trades: Record<string, unknown>[] = [];
  let open: { i: number; price: number; qty: number } | null = null;
  for (let i = 1; i < bars.close.length; i++) {
    const [f0, s0, f1, s1] = [
      sma(bars.close, 10, i - 1),
      sma(bars.close, 30, i - 1),
      sma(bars.close, 10, i),
      sma(bars.close, 30, i),
    ];
    if (f0 === null || s0 === null || f1 === null || s1 === null) continue;
    const price = bars.close[i]!;
    if (!open && f0 <= s0 && f1 > s1)
      open = { i, price, qty: Math.floor(((capital * 0.5) / price) * 100) / 100 };
    else if (open && f0 >= s0 && f1 < s1) {
      const pnl = (price - open.price) * open.qty;
      trades.push({
        id: "L",
        symbol: ds.symbol,
        side: "buy",
        qty: open.qty.toFixed(2),
        entry_price: open.price.toFixed(2),
        exit_price: price.toFixed(2),
        entry_time: bars.time[open.i],
        exit_time: bars.time[i],
        sl: null,
        tp: null,
        pnl: money(pnl, currency),
        pnl_r: null,
        commission: money(0, currency),
        swap: money(0, currency),
        bars_held: i - open.i,
        exit_cause: "manual",
        reason: "sma_cross_up",
        exit_reason: "sma_cross_down",
      });
      open = null;
    }
  }
  const n = bars.time.length;
  const cut = Math.floor((n * inSamplePct) / 100);
  const from = bars.time[0] ?? 0;
  const to = bars.time[n - 1] ?? 0;
  const mid = bars.time[cut] ?? to;
  const seg = (a: number, b: number) => {
    const ts = trades.filter((t) => (t.exit_time as number) >= a && (t.exit_time as number) <= b);
    const pnls = ts.map((t) => Number((t.pnl as { amount: string }).amount));
    const gp = pnls.filter((p) => p > 0).reduce((x, y) => x + y, 0);
    const gl = -pnls.filter((p) => p < 0).reduce((x, y) => x + y, 0);
    return {
      from: a,
      to: b,
      trades: ts.length,
      netProfit: money(gp - gl, currency),
      grossProfit: money(gp, currency),
      grossLoss: money(gl, currency),
      profitFactor: gl > 0 ? gp / gl : null,
      winRate: ts.length ? pnls.filter((p) => p > 0).length / ts.length : null,
      expectancyMoney: money(ts.length ? (gp - gl) / ts.length : 0, currency),
      maxDrawdown: money(gl, currency),
      maxDrawdownPct: gl / capital,
      sharpe: null,
      sortino: null,
      longestLosingStreak: 0,
      avgHoldingBars: null,
    };
  };
  return {
    schema: "glot-report/1.0",
    runContract: {
      packageHash: "sha256:mock-" + entry,
      compilerVersion: "0.0.0-mock",
      inputsHash: "sha256:mock",
      datasetHash: "sha256:mock",
      seed: 1,
    },
    program: {
      name: "Mock strategy",
      kind: "strategy",
      fill: "pine",
      account: "netting",
      inputs: {},
    },
    data: { dataset: ds.file, license: "unknown", symbol: ds.symbol, timeframe: "1h", from, to },
    costs: costsNone
      ? {
          included: false,
          commission: "pct 0% per side",
          spread: "fixed 0",
          slippage: "fixed 0",
          swap: "none",
        }
      : {
          included: true,
          commission: `pct ${ds.profile.commissionPct}% per side`,
          spread: `fixed ${ds.profile.spread}`,
          slippage: `fixed ${ds.profile.slippage}`,
          swap: "none",
        },
    split: { mode: "tail", inSamplePct, outOfSamplePct: 100 - inSamplePct, gapBars: 0 },
    trials: 1,
    segments: { inSample: seg(from, mid - 1), outOfSample: seg(mid, to), full: seg(from, to) },
    warnings: [],
    trades,
    listable: false,
    listableMissing: ["repaintCheck", "tests"],
    generatedBy: { engineVersion: "0.0.0-mock", at: 0 },
  };
}

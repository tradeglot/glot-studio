// Mock backtest analyses with the engine's shapes (crates/glot-engine/src/analysis/). The mock
// strategy ignores inputs, so optimization scores are made up from the inputs; only shapes matter.
import { mockReport, type Bars, type MockDataset } from "./backtest";

type Params = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Report = ReturnType<typeof mockReport>;

const amount = (m: { amount: string }) => Number(m.amount);

function glt(code: string, message: string) {
  return { code: -32602, message, data: { glt: code } };
}

function slice(b: Bars, a: number, z: number): Bars {
  return { time: b.time.slice(a, z), close: b.close.slice(a, z) };
}

export function mockOptimize(entry: string, ds: MockDataset, bars: Bars, p: Params) {
  const ranges = Object.entries(p.ranges ?? {}) as [string, Params][];
  if (ranges.length === 0) throw { code: -32602, message: "missing `ranges`" };
  const inputs = ranges.map(([name, r]) => {
    const values: number[] = [];
    for (let v = r.from; v <= r.to + 1e-9; v += r.step) values.push(Math.round(v * 1e10) / 1e10);
    return { name, values };
  });
  let combos: Record<string, number>[] = [{}];
  for (const { name, values } of inputs)
    combos = combos.flatMap((c) => values.map((v) => ({ ...c, [name]: v })));
  if (combos.length > 400) throw { code: -32602, message: `${combos.length} trials; at most 400` };
  const report = mockReport(entry, ds, bars, p.split?.inSamplePct ?? 70);
  const base = amount(report.segments.inSample.netProfit);
  const trials = combos.map((c, i) => ({
    inputs: c,
    score: base * (1 + Math.sin(i * 1.7 + Object.values(c).reduce((a, b) => a + b, 0)) / 2),
    trades: report.segments.inSample.trades,
  }));
  const best = trials.reduce((b, t) => (t.score > b.score ? t : b), trials[0]!);
  const warnings =
    trials.length > report.segments.inSample.trades
      ? [
          {
            code: "GLT-W1205",
            message: `${trials.length} trials for ${report.segments.inSample.trades} in-sample trades: the result is likely over-fitted`,
          },
        ]
      : [];
  return {
    metric: p.metric ?? "netProfit",
    inputs,
    trials,
    trialCount: trials.length,
    best: { inputs: best.inputs, score: best.score },
    report: { ...report, trials: trials.length },
    warnings,
  };
}

export function mockWalkForward(entry: string, ds: MockDataset, bars: Bars, p: Params) {
  const { windows, trainBars, stepBars } = p as Record<string, number>;
  if (!(windows! >= 1 && trainBars! >= 2 && stepBars! >= 2))
    throw { code: -32602, message: "missing or invalid `windows`" };
  const n = bars.time.length;
  if (windows! * stepBars! + trainBars! > n)
    throw glt(
      "GLT-E1203",
      `${windows} windows need ${windows! * stepBars! + trainBars!} bars; the data has ${n}`,
    );
  let [isNet, oosNet] = [0, 0];
  const rows = [];
  const equity = [];
  for (let k = 0; k < windows!; k++) {
    const testA = trainBars! + k * stepBars!;
    const trainA = p.anchored ? 0 : testA - trainBars!;
    const z = testA + stepBars!;
    const pct = ((testA - trainA) / (z - trainA)) * 100;
    const r: Report = mockReport(entry, ds, slice(bars, trainA, z), pct);
    isNet += amount(r.segments.inSample.netProfit);
    oosNet += amount(r.segments.outOfSample.netProfit);
    equity.push({ time: bars.time[z - 1], netProfit: oosNet });
    rows.push({
      window: k + 1,
      train: { from: bars.time[trainA], to: bars.time[testA - 1] },
      test: { from: bars.time[testA], to: bars.time[z - 1] },
      inputs: {},
      inSample: r.segments.inSample,
      outOfSample: r.segments.outOfSample,
    });
  }
  const rate = (net: number, bars: number) => net / bars;
  const isRate = rate(isNet, trainBars! * windows!);
  return {
    windows: rows,
    anchored: !!p.anchored,
    trainBars,
    stepBars,
    metric: p.metric ?? "netProfit",
    trialsPerWindow: 1,
    inSampleNetProfit: isNet,
    outOfSampleNetProfit: oosNet,
    efficiency: isRate !== 0 ? rate(oosNet, stepBars! * windows!) / isRate : null,
    equity,
  };
}

/** Same seeded generator family as the engine (SplitMix64), in 32-bit halves for JS. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}

function spread(values: number[], low: number, high: number) {
  const v = [...values].sort((a, b) => a - b);
  const at = (q: number) => v[Math.min(v.length - 1, Math.round((q / 100) * (v.length - 1)))]!;
  const [lo, hi] = [v[0]!, v.at(-1)!];
  const width = hi > lo ? (hi - lo) / 20 : 1;
  const counts = new Array<number>(20).fill(0);
  for (const x of v) counts[Math.min(19, Math.floor((x - lo) / width))]!++;
  return { low: at(low), median: at(50), high: at(high), histogram: { from: lo, to: hi, counts } };
}

export function mockMonteCarlo(p: Params) {
  const pnl: number[] =
    p.pnl ?? (p.report?.trades ?? []).map((t: { pnl: { amount: string } }) => amount(t.pnl));
  if (pnl.length < 30)
    throw glt("GLT-E1204", `Monte Carlo needs at least 30 trades; this run has ${pnl.length}`);
  const capital = Number(p.capital);
  const runs = Number(p.runs ?? 1000);
  const confidence = Math.min(99.9, Math.max(50, Number(p.confidence ?? 95)));
  const ruinLevel = Number(p.ruinLevel ?? 50);
  const ruin = (capital * ruinLevel) / 100;
  const next = rng(Number(p.seed ?? 1));
  const walk = (xs: number[]) => {
    let [eq, peak, dd, ruined] = [capital, capital, 0, false];
    for (const x of xs) {
      eq += x;
      peak = Math.max(peak, eq);
      dd = Math.max(dd, peak - eq);
      ruined ||= eq < ruin;
    }
    return { net: eq - capital, dd, ruined, rf: dd > 0 ? (eq - capital) / dd : 0 };
  };
  const paths = Array.from({ length: runs }, () =>
    walk(pnl.map(() => pnl[Math.floor(next() * pnl.length)]!)),
  );
  const o = walk(pnl);
  const [lo, hi] = [100 - confidence, confidence];
  return {
    method: p.method ?? "shuffle",
    runs,
    seed: p.seed ?? 1,
    basis: "pnl",
    trades: pnl.length,
    capital,
    confidence,
    ruinLevel,
    original: { netProfit: o.net, maxDrawdown: o.dd, recoveryFactor: o.rf },
    netProfit: spread(
      paths.map((x) => x.net),
      lo,
      hi,
    ),
    maxDrawdown: spread(
      paths.map((x) => x.dd),
      lo,
      hi,
    ),
    recoveryFactor: spread(
      paths.map((x) => x.rf),
      lo,
      hi,
    ),
    probabilityOfRuin: paths.filter((x) => x.ruined).length / runs,
    warnings: [],
    note: "Monte Carlo on trade order does not replace out-of-sample validation and knows nothing about new market regimes.",
  };
}

/** The mock has no lookahead: `lookahead = on` in the source fails, anything else passes. */
export function mockRepaint(source: string, bars: Bars, p: Params) {
  const n = Math.min(Number(p.bars ?? 40), Math.ceil(bars.time.length / 2));
  const k = bars.time.length - 1;
  const fails = /lookahead\s*=\s*on/.test(source);
  return {
    checkedBars: n,
    status: fails ? "fail" : "pass",
    mode: "closed_bar_replay",
    diffs: fails
      ? [
          {
            bar: k,
            time: bars.time[k],
            kind: "line",
            name: "h close",
            history: "1.5",
            realtime: "1.4",
          },
        ]
      : [],
    note: "Each checked bar is replayed with only the bars up to it. The tick-by-tick check arrives with tick data.",
  };
}

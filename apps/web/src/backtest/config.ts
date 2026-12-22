// Backtest configuration and the engine calls for one run (data/import, then backtest/run).
import type { BacktestParams, DataProfile, EngineClient } from "@glot-studio/engine-client";
import { importSymbols } from "../run/symbols";
import type { GlotReport } from "./report";

/** In-sample share is a fixed rule (design §4.6.3: 70/30, shown, not editable). */
export const IN_SAMPLE_PCT = 70;

export interface BacktestConfig {
  entry: string;
  dataFile: string;
  symbol: string;
  capital: number;
  currency: string;
  costs:
    { mode: "none" } | { mode: "stated"; spread: number; slippage: number; commissionPct: number };
  /** Other symbols' price files, for `data.series("<symbol>", ...)`. */
  otherData?: string[];
}

export function profileOf(c: BacktestConfig): DataProfile {
  const base = { capital: c.capital, currency: c.currency };
  if (c.costs.mode === "none") return { ...base, costs: "none" };
  const { spread, slippage, commissionPct } = c.costs;
  return { ...base, spread, slippage, commissionPct };
}

/** Dataset name: one per data file, so re-imports replace the profile. */
export function datasetName(file: string): string {
  return file.replace(/[^\w.-]+/g, "_");
}

export interface RunResult {
  runId: string;
  /** The `backtest/run` parameters, reused by the analyses (walk-forward, Monte Carlo, ...). */
  params: BacktestParams;
  capital: number;
  report: GlotReport;
  bars: number;
  ms: number;
}

export async function runBacktest(engine: EngineClient, c: BacktestConfig): Promise<RunResult> {
  const started = performance.now();
  const dataset = datasetName(c.dataFile);
  const imported = await engine.importData({
    file: c.dataFile,
    dataset,
    symbol: c.symbol,
    profile: profileOf(c),
  });
  await importSymbols(engine, c.otherData ?? []);
  const params: BacktestParams = {
    entry: c.entry,
    data: {
      dataset,
      symbol: c.symbol,
      timeframe: imported.timeframe,
      from: imported.from,
      to: imported.to,
    },
    split: { inSamplePct: IN_SAMPLE_PCT, mode: "tail" },
  };
  const result = await engine.backtest(params);
  return {
    runId: result.runId,
    params,
    capital: c.capital,
    report: result.report as GlotReport,
    bars: imported.bars,
    ms: Math.round(performance.now() - started),
  };
}

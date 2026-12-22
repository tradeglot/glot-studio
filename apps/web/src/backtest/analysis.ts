// The four backtest analyses on the last run (ml-and-testing §6.4-6.6): their parameters are
// derived from the run, so one click starts each. Optimization ranges come from the program's
// numeric `input` lines (first two, about seven values each, so at most 49 trials).
import type {
  EngineClient,
  InputRanges,
  MonteCarloResult,
  OptimizeResult,
  RepaintResult,
  WalkForwardResult,
} from "@glot-studio/engine-client";
import type { RunResult } from "./config";

export type AnalysisKind = "walkForward" | "monteCarlo" | "optimize" | "repaint";
export const ANALYSES: AnalysisKind[] = ["walkForward", "monteCarlo", "optimize", "repaint"];

export type AnalysisResult =
  | { kind: "walkForward"; result: WalkForwardResult }
  | { kind: "monteCarlo"; result: MonteCarloResult }
  | { kind: "optimize"; result: OptimizeResult }
  | { kind: "repaint"; result: RepaintResult };

export interface AnalysisOptions {
  /** Monte Carlo resampling. */
  method?: "shuffle" | "bootstrap" | "skip";
}

const INPUT = /^\s*input\s+([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?)(?![\w.])/gm;

/** `{from, to, step}` around each numeric input's default: half to double, about 7 values. */
export function inputRanges(source: string, max = 2): InputRanges {
  const out: InputRanges = {};
  for (const m of source.matchAll(INPUT)) {
    if (Object.keys(out).length >= max) break;
    const v = Number(m[2]);
    if (v <= 0) continue;
    const int = Number.isInteger(v);
    if (int) {
      const from = Math.max(1, Math.round(v / 2));
      const to = Math.max(from + 1, v * 2);
      out[m[1]!] = { from, to, step: Math.max(1, Math.round((to - from) / 6)) };
    } else {
      const round = (x: number) => Math.round(x * 1e6) / 1e6;
      out[m[1]!] = { from: round(v / 2), to: round(v * 2), step: round((v * 1.5) / 6) };
    }
  }
  return out;
}

/** Four test windows after a 40% training window, the rest split evenly. */
export function windowPlan(bars: number): { windows: number; trainBars: number; stepBars: number } {
  const windows = 4;
  const trainBars = Math.max(2, Math.floor(bars * 0.4));
  const stepBars = Math.max(2, Math.floor((bars - trainBars) / windows));
  return { windows, trainBars, stepBars };
}

export async function runAnalysis(
  engine: EngineClient,
  kind: AnalysisKind,
  run: RunResult,
  source: string,
  opts: AnalysisOptions = {},
): Promise<AnalysisResult> {
  const p = run.params;
  switch (kind) {
    case "walkForward":
      return { kind, result: await engine.walkForward({ ...p, ...windowPlan(run.bars) }) };
    case "monteCarlo":
      return {
        kind,
        result: await engine.monteCarlo({
          report: run.report,
          capital: run.capital,
          runs: 1000,
          method: opts.method ?? "shuffle",
          seed: 1,
        }),
      };
    case "optimize": {
      const ranges = inputRanges(source);
      if (Object.keys(ranges).length === 0) throw new NoInputsError();
      return { kind, result: await engine.optimize({ ...p, ranges }) };
    }
    case "repaint":
      return { kind, result: await engine.repaintCheck({ ...p, bars: 40 }) };
  }
}

/** The program has no numeric `input` to optimize. */
export class NoInputsError extends Error {
  constructor() {
    super("no numeric inputs");
  }
}

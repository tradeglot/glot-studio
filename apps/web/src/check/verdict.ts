// The verdict of a strategy check, worked out in code from the glot-report and the two
// robustness analyses, never by the AI model. It judges whether a result can be trusted as
// research, not whether the strategy will make money (no profit promises).
import {
  walkForwardEfficiency,
  type MonteCarloResult,
  type WalkForwardResult,
} from "@glot-studio/engine-client";
import type { GlotReport, SegmentMetrics } from "../backtest/report";

export type Level = "fail" | "warn" | "ok";
export type Verdict = "notReady" | "needsWork" | "passes";

export interface Finding {
  level: Level;
  /** i18n key suffix: `check.find.<id>`. */
  id: string;
  vars: Record<string, string | number>;
}

export interface CheckEvidence {
  report: GlotReport;
  walkForward?: WalkForwardResult | null;
  monteCarlo?: MonteCarloResult | null;
}

/** Fewer out-of-sample trades than this cannot tell skill from luck. */
export const MIN_OOS_TRADES = 30;
const MIN_ANY_TRADES = 10;

const net = (s: SegmentMetrics) => Number(s.netProfit.amount);
const pct = (ratio: number) => Math.round(ratio * 1000) / 10;

export function judge(e: CheckEvidence): { verdict: Verdict; findings: Finding[] } {
  const findings = [
    ...costFindings(e.report),
    ...segmentFindings(e.report),
    ...walkForwardFindings(e.walkForward),
    ...monteCarloFindings(e.monteCarlo),
  ];
  const order: Record<Level, number> = { fail: 0, warn: 1, ok: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  const verdict: Verdict = findings.some((f) => f.level === "fail")
    ? "notReady"
    : findings.some((f) => f.level === "warn")
      ? "needsWork"
      : "passes";
  return { verdict, findings };
}

function costFindings(r: GlotReport): Finding[] {
  if (!r.costs.included) return [{ level: "fail", id: "noCosts", vars: {} }];
  const c = r.costs;
  return [{ level: "ok", id: "costs", vars: { commission: c.commission, slippage: c.slippage } }];
}

function segmentFindings(r: GlotReport): Finding[] {
  const { inSample: is, outOfSample: oos } = r.segments;
  const out: Finding[] = [];
  if (oos.trades < MIN_ANY_TRADES)
    out.push({ level: "fail", id: "tooFewTrades", vars: { n: oos.trades } });
  else if (oos.trades < MIN_OOS_TRADES)
    out.push({ level: "warn", id: "fewTrades", vars: { n: oos.trades, min: MIN_OOS_TRADES } });
  if (net(is) <= 0) out.push({ level: "fail", id: "isLoses", vars: {} });
  else if (net(oos) <= 0) out.push({ level: "fail", id: "oosLoses", vars: {} });
  else {
    const drop = is.profitFactor && oos.profitFactor ? oos.profitFactor / is.profitFactor : null;
    if (drop !== null && drop < 0.6)
      out.push({
        level: "warn",
        id: "pfDrop",
        vars: { is: fix(is.profitFactor), oos: fix(oos.profitFactor) },
      });
    else out.push({ level: "ok", id: "oosHolds", vars: {} });
  }
  if (oos.maxDrawdownPct > 0.05 && oos.maxDrawdownPct > is.maxDrawdownPct * 1.5)
    out.push({
      level: "warn",
      id: "ddGrows",
      vars: { is: pct(is.maxDrawdownPct), oos: pct(oos.maxDrawdownPct) },
    });
  if ((is.profitFactor ?? 0) > 3 || (is.winRate ?? 0) > 0.8)
    out.push({
      level: "warn",
      id: "tooGood",
      vars: { pf: fix(is.profitFactor), win: pct(is.winRate ?? 0) },
    });
  if (r.trials > 1) out.push({ level: "warn", id: "trials", vars: { n: r.trials } });
  return out;
}

function walkForwardFindings(wf: WalkForwardResult | null | undefined): Finding[] {
  if (!wf) return [{ level: "warn", id: "wfMissing", vars: {} }];
  if (wf.outOfSampleNetProfit <= 0)
    return [{ level: "fail", id: "wfLoses", vars: { windows: wf.windows.length } }];
  const eff = walkForwardEfficiency(wf);
  if (eff !== null && eff < 0.5) return [{ level: "warn", id: "wfWeak", vars: { eff: pct(eff) } }];
  return [{ level: "ok", id: "wfHolds", vars: { windows: wf.windows.length } }];
}

function monteCarloFindings(mc: MonteCarloResult | null | undefined): Finding[] {
  if (!mc) return [{ level: "warn", id: "mcMissing", vars: {} }];
  const ruin = pct(mc.probabilityOfRuin);
  if (mc.probabilityOfRuin > 0.05)
    return [{ level: "fail", id: "ruin", vars: { p: ruin, level: mc.ruinLevel } }];
  const worst = mc.capital > 0 ? mc.maxDrawdown.high / mc.capital : 0;
  if (worst > 0.3) return [{ level: "warn", id: "mcDrawdown", vars: { dd: pct(worst) } }];
  return [{ level: "ok", id: "mcHolds", vars: { p: ruin, dd: pct(worst) } }];
}

function fix(v: number | null): string {
  return v === null ? "—" : v.toFixed(2);
}

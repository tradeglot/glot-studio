// Pure parts of the money rules editor: steps and bounds per rule (the same bounds TradeGlot ID
// checks), how a value reads, and which changes loosen a rule.
import type { Rules } from "@glot-studio/paper";

export type NumRule = Exclude<keyof Rules, "requireStop">;

export interface RuleRow {
  key: NumRule;
  step: number;
  min: number;
  max: number;
  decimals: number;
  unit: "%" | "lot" | "";
}

/** In the order of the design (DT08). */
export const RULE_ROWS: readonly RuleRow[] = [
  { key: "maxRiskPct", step: 0.25, min: 0.25, max: 5, decimals: 2, unit: "%" },
  { key: "dailyLossPct", step: 0.5, min: 0.5, max: 20, decimals: 1, unit: "%" },
  { key: "pauseDrawdownPct", step: 1, min: 1, max: 50, decimals: 1, unit: "%" },
  { key: "maxLots", step: 0.1, min: 0.01, max: 100, decimals: 2, unit: "lot" },
  { key: "maxOpen", step: 1, min: 1, max: 20, decimals: 0, unit: "" },
];

const rowOf = (key: NumRule) => RULE_ROWS.find((r) => r.key === key)!;

/** One step up or down, kept inside the bounds and on the step grid (0.01 lots stays reachable). */
export function stepRule(key: NumRule, value: number, dir: 1 | -1): number {
  const r = rowOf(key);
  const onGrid = Math.round(value / r.step) * r.step;
  let next =
    Math.abs(onGrid - value) < 1e-9
      ? value + dir * r.step
      : dir > 0
        ? Math.ceil(value / r.step) * r.step
        : Math.floor(value / r.step) * r.step;
  next = Math.min(r.max, Math.max(r.min, next));
  return Math.round(next * 100) / 100;
}

/** "1.00%", "3.0%", "1.00 lot", "3". */
export function ruleText(key: NumRule, value: number): string {
  const r = rowOf(key);
  const n = value.toLocaleString("en-US", {
    minimumFractionDigits: r.decimals,
    maximumFractionDigits: r.decimals,
  });
  return r.unit === "%" ? `${n}%` : r.unit === "lot" ? `${n} lot` : n;
}

/** Rules `next` makes looser than `base`: a higher limit, or the stop rule turned off. */
export function looserRules(base: Rules, next: Rules): (keyof Rules)[] {
  return (Object.keys(base) as (keyof Rules)[]).filter((k) =>
    k === "requireStop" ? base[k] && !next[k] : next[k] > base[k],
  );
}

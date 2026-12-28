// Changing a server-run bot: which numbers it may take and the PUT body with only what changed, checked
// like a new bot. Pure: no DOM, no network.
import {
  MT5_TIMEFRAMES,
  TIMEFRAMES,
  sessionBody,
  type FormProblem,
  type FormValues,
  type ServerSession,
} from "./auto-sessions";

/** Time frames this bot may move to. */
export const timeframesOf = (s: Pick<ServerSession, "money">): readonly string[] =>
  s.money === "paper" ? TIMEFRAMES : MT5_TIMEFRAMES;

export type EditValues = Pick<
  FormValues,
  "name" | "timeframe" | "riskPct" | "maxPositions" | "stopPct" | "targetPct" | "fast" | "slow"
>;

/** The PUT body with only what changed, or the first field that is wrong. */
export function editBody(
  s: ServerSession,
  v: EditValues,
): { body: Record<string, unknown> } | { problem: FormProblem } {
  const rule = s.config.rule as Record<string, unknown> | undefined;
  // The checks of a new bot; the strategy of one without the built-in rule stays as it is.
  const r = sessionBody({
    ...v,
    symbol: "XAUUSD",
    strategy: rule ? "rule" : "source",
    source: "-",
    level: "A2",
    ...(s.money === "paper" ? {} : { demoAccount: "-" }),
  });
  if ("problem" in r) return r;
  const config = r.body.config as Record<string, unknown>;
  const next: Record<string, unknown> = {
    name: r.body.name,
    timeframe: r.body.timeframe,
    riskPct: config.riskPct,
    maxPositions: config.maxPositions,
    stopPct: config.stopPct,
    targetPct: config.targetPct ?? null,
    ...(rule ? { rule: config.rule } : {}),
  };
  const now: Record<string, unknown> = {
    ...s.config,
    targetPct: s.config.targetPct ?? null,
    name: s.name,
    timeframe: s.timeframe,
  };
  const same = (k: string) =>
    k === "rule"
      ? rule!.fast === (next.rule as typeof rule)!.fast &&
        rule!.slow === (next.rule as typeof rule)!.slow
      : next[k] === now[k];
  return { body: Object.fromEntries(Object.entries(next).filter(([k]) => !same(k))) };
}

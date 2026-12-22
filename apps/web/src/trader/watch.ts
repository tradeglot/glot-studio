// Background watch from the assistant chat ("canh vàng, có điểm vào thì báo"): a server-run paper
// session at level A2 (TradeGlot ID K7b). It keeps running after the tab closes; each entry it
// finds becomes a proposal: a draft the person approves with a hold, announced by a push
// notification (when push keys are set) and in the Inbox. It never fills an order by itself.
// The partner's strategy when the person linked it and turned the money rules sharing switch on, else
// the built-in moving-average cross.
import { accountApi } from "../account/api";
import type { MessageKey } from "../i18n";
import { refusal, sessionBody, type FormValues, type Timeframe } from "./auto-sessions";
import { allowedTimeframes, type PartnerStrategy } from "./partner-strategies";

export interface WatchPlan {
  symbol: string;
  tf: Timeframe;
  /** Partner strategy id, or null for the built-in rule. */
  strategyId: string | null;
  strategyName: string | null;
}

export type WatchOutcome =
  | { ok: true; plan: WatchPlan }
  | { ok: false; key: MessageKey; vars?: Record<string, string | number> };

/** The strategy to watch with: the first partner one that serves `tf`, else the built-in rule. */
export function planWatch(
  symbol: string,
  tf: Timeframe,
  strategies: readonly PartnerStrategy[] | null,
): WatchPlan {
  const fit = (strategies ?? []).find((s) => allowedTimeframes(s).includes(tf));
  const any = fit ?? (strategies ?? [])[0];
  if (!any) return { symbol, tf, strategyId: null, strategyName: null };
  const tfs = allowedTimeframes(any);
  return {
    symbol,
    tf: tfs.includes(tf) ? tf : (tfs[0] ?? tf),
    strategyId: any.id,
    strategyName: any.name,
  };
}

/** The session the watch starts: A2 (proposals only), risk within the money rules, a stop always. */
export function watchForm(plan: WatchPlan, riskPct: number): FormValues {
  const short = plan.symbol.replace(/^TG:[A-Z]+:/, "");
  return {
    name: `Watch ${short} ${plan.tf}`,
    symbol: plan.symbol,
    timeframe: plan.tf,
    strategy: plan.strategyId ? "partner" : "rule",
    strategyId: plan.strategyId ?? undefined,
    partnerTfs: null,
    fast: "9",
    slow: "21",
    source: "",
    riskPct: String(Math.min(Math.max(riskPct, 0.01), 5)),
    maxPositions: "1",
    stopPct: "0.5",
    targetPct: "1",
    level: "A2",
    mandateId: null,
  };
}

/** Starts the watch on the server; the refusal in words when ID says no. */
export async function startWatch(plan: WatchPlan, riskPct: number): Promise<WatchOutcome> {
  const built = sessionBody(watchForm(plan, riskPct));
  if ("problem" in built) return { ok: false, key: "assistant.watch.bad" };
  try {
    await accountApi("account/paper/sessions", { method: "POST", body: built.body });
    return { ok: true, plan };
  } catch (e) {
    const r = refusal(e);
    return { ok: false, key: r.key, vars: r.vars };
  }
}

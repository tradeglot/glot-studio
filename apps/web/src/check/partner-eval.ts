// Second opinion on a strategy check from the AI analytics partner (`partner.ts`), through the
// Studio's own `/api/check/evaluate` (deploy/preview/evaluate.mjs holds
// the service key). Only the backtest results go out, never the idea text or the Glot source.
// The verdict worked out in code (verdict.ts) stays when the partner cannot answer.
import {
  walkForwardEfficiency,
  type MonteCarloResult,
  type WalkForwardResult,
} from "@glot-studio/engine-client";
import type { GlotReport } from "../backtest/report";

export interface PartnerEvaluation {
  verdict: "not_ready" | "needs_work" | "passes";
  verdict_meaning?: string;
  overfit_probability?: number | null;
  findings?: { level: "fail" | "warn" | "ok"; code: string; text: string }[];
  regimes?: {
    regime: string;
    label?: string;
    trades: number;
    net: number | string;
    profit_factor: number | null;
  }[];
  regimes_note?: string;
  money?: {
    suggested_risk_pct?: number | null;
    worst_case_drawdown_pct?: number | null;
    note?: string;
  };
  similar_strategies?: { display_code: string; why: string }[];
  model_id?: string;
  as_of_utc?: string;
}

export type PartnerAnswer =
  | { kind: "ok"; evaluation: PartnerEvaluation }
  | { kind: "signIn" | "quota" | "unavailable" | "error" };

export interface PartnerRequest {
  report: GlotReport;
  walkForward: WalkForwardResult | null;
  monteCarlo: MonteCarloResult | null;
  lang: "vi" | "en";
}

/** The request body in the partner's shape (Monte Carlo spreads as p5 / p50 / p95). */
export function partnerBody(r: PartnerRequest): Record<string, unknown> {
  const body: Record<string, unknown> = { report: r.report, lang: r.lang };
  if (r.walkForward) {
    const w = r.walkForward;
    body.walk_forward = {
      windows: w.windows,
      efficiency: walkForwardEfficiency(w),
      inSampleNetProfit: w.inSampleNetProfit,
      outOfSampleNetProfit: w.outOfSampleNetProfit,
    };
  }
  if (r.monteCarlo) {
    const m = r.monteCarlo;
    body.monte_carlo = {
      probabilityOfRuin: m.probabilityOfRuin,
      maxDrawdown: { p5: m.maxDrawdown.low, p50: m.maxDrawdown.median, p95: m.maxDrawdown.high },
      capital: m.capital,
    };
  }
  return body;
}

export async function askPartner(
  r: PartnerRequest,
  fetcher: typeof fetch = fetch,
): Promise<PartnerAnswer> {
  let res: Response;
  try {
    res = await fetcher("/api/check/evaluate", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(partnerBody(r)),
    });
  } catch {
    return { kind: "error" };
  }
  if (res.status === 401) return { kind: "signIn" };
  if (res.status === 429) return { kind: "quota" };
  if (res.status === 404 || res.status === 503) return { kind: "unavailable" };
  if (!res.ok) return { kind: "error" };
  const evaluation = clean(await res.json().catch(() => null));
  return evaluation ? { kind: "ok", evaluation } : { kind: "error" };
}

const LEVELS = ["fail", "warn", "ok"];
const str = (v: unknown, max = 400): string | undefined =>
  typeof v === "string" ? v.slice(0, max) : undefined;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, 20)
    : [];

/** Similar strategies: `similar_strategies`, or a partner's own `similar_<name>_strategies`. */
function similarOf(b: Record<string, unknown>): unknown {
  if (b.similar_strategies !== undefined) return b.similar_strategies;
  const key = Object.keys(b).find((k) => /^similar_[a-z0-9]+_strategies$/.test(k));
  return key ? b[key] : undefined;
}

/** Keeps only well-formed fields of the partner's answer (an outside service); null when unusable. */
export function clean(raw: unknown): PartnerEvaluation | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const verdict = b.verdict;
  if (verdict !== "not_ready" && verdict !== "needs_work" && verdict !== "passes") return null;
  const p = num(b.overfit_probability);
  const money =
    b.money && typeof b.money === "object" ? (b.money as Record<string, unknown>) : null;
  return {
    verdict,
    verdict_meaning: str(b.verdict_meaning),
    overfit_probability: p !== null && p >= 0 && p <= 1 ? p : null,
    findings: list(b.findings)
      .filter((f) => LEVELS.includes(f.level as string) && typeof f.text === "string")
      .map((f) => ({
        level: f.level as "fail" | "warn" | "ok",
        code: str(f.code, 60) ?? "",
        text: str(f.text)!,
      })),
    regimes: list(b.regimes)
      .filter(
        (r) =>
          typeof r.regime === "string" && num(r.trades) !== null && Number.isFinite(Number(r.net)),
      )
      .map((r) => ({
        regime: str(r.regime, 60)!,
        label: str(r.label, 60),
        trades: num(r.trades)!,
        net: Number(r.net),
        profit_factor: num(r.profit_factor),
      })),
    regimes_note: str(b.regimes_note),
    money: money
      ? {
          suggested_risk_pct: num(money.suggested_risk_pct),
          worst_case_drawdown_pct: num(money.worst_case_drawdown_pct),
          note: str(money.note),
        }
      : undefined,
    similar_strategies: list(similarOf(b))
      .filter((x) => typeof x.display_code === "string")
      .map((x) => ({ display_code: str(x.display_code, 40)!, why: str(x.why, 200) ?? "" })),
    model_id: str(b.model_id, 80),
    as_of_utc: str(b.as_of_utc, 40),
  };
}

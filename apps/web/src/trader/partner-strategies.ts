// Partner strategies for server-run paper sessions (kind "partner"): the strategy list from the
// hub bridge (`POST /api/account/hub/<partner>_list_strategies`, `{ strategies: [{ id, name, tfs }] }`
// inside the MCP tool result) read defensively, and the timeframes a strategy serves. Pure: no DOM,
// no network. Partner signals are third-party analytics; a session only turns them into paper
// order drafts that pass the same money rules, proposals (A2) or signed limits (A3).
import { TIMEFRAMES, type Timeframe } from "./auto-sessions";
import { toolTexts, type HiddenReason } from "./scores";

export interface PartnerStrategy {
  id: string;
  name: string;
  /** Timeframes the strategy serves, in the Studio's order; empty when the partner names none. */
  tfs: Timeframe[];
}

/** Why the strategy list is not offered (the scores' reasons, plus the money rules switch off). */
export type PartnerReason = HiddenReason | "rulesOff";

const ID = /^[A-Za-z0-9_.:-]{1,64}$/;
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** The JSON value of a tool result: structuredContent, a JSON text part, or the object itself. */
function valueOf(result: unknown): Record<string, unknown> | null {
  const r = obj(result);
  if (!r) return null;
  const sc = obj(r.structuredContent);
  if (sc) return sc;
  for (const text of toolTexts(r)) {
    try {
      const v = obj(JSON.parse(text));
      if (v) return v;
    } catch {
      // a notice or plain message: try the next part
    }
  }
  return Array.isArray(r.strategies) ? r : null;
}

const known = (tf: unknown): tf is Timeframe =>
  typeof tf === "string" && (TIMEFRAMES as readonly string[]).includes(tf);

/** Strategies from `<partner>_list_strategies`; unusable entries are left out. */
export function parseStrategies(result: unknown): PartnerStrategy[] {
  const list = valueOf(result)?.strategies;
  if (!Array.isArray(list)) return [];
  const out: PartnerStrategy[] = [];
  for (const raw of list) {
    const s = obj(raw);
    const id = s && (typeof s.id === "string" || typeof s.id === "number") ? String(s.id) : "";
    if (!ID.test(id) || out.some((x) => x.id === id)) continue;
    const name = typeof s!.name === "string" && s!.name.trim() ? s!.name.trim().slice(0, 80) : id;
    const given = Array.isArray(s!.tfs) ? s!.tfs.filter(known) : [];
    out.push({ id, name, tfs: TIMEFRAMES.filter((tf) => given.includes(tf)) });
  }
  return out;
}

/**
 * Timeframes a session of `s` may use: the ones it serves, or every timeframe when it names none
 * (TradeGlot ID checks only a named list). None at all when no strategy is chosen.
 */
export function allowedTimeframes(s: PartnerStrategy | null): Timeframe[] {
  if (!s) return [];
  return s.tfs.length ? [...s.tfs] : [...TIMEFRAMES];
}

/** The timeframe to keep selected: the current one when allowed, else M15, else the first. */
export function keepTimeframe(allowed: readonly string[], current: string): string {
  if (allowed.includes(current)) return current;
  if (allowed.includes("M15")) return "M15";
  return allowed[0] ?? current;
}

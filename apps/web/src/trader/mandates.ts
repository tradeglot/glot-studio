// The limits a paper bot may run by itself within: the ceilings from the person's money rules, who
// decides in words, and which limits a bot uses. TradeGlot ID makes the limits when a session starts
// or is renewed and checks them again. Pure: no DOM, no network. Paper only: limits never reach a
// venue or broker, and none can withdraw or move money.
import { partnerId, partnerName } from "../partner";
import type { Mandate, ServerSession } from "./auto-sessions";

const DAY = 86_400_000;
/** Days one renewal adds, and what a new bot starts with. */
export const RENEW_DAYS = 7;
/** Durations offered, in days (limits last at most 30 days). */
export const DURATIONS = [7, 14, 30] as const;

/** The money-rule ceilings limits must stay within. */
export interface Caps {
  maxRiskPct: number;
  dailyLossPct: number;
  pauseDrawdownPct: number;
  maxOpen: number;
}

/** TradeGlot ID's default money rules (`risk.mjs` DEFAULT_RULES). */
export const DEFAULT_CAPS: Caps = {
  maxRiskPct: 1,
  dailyLossPct: 3,
  pauseDrawdownPct: 8,
  maxOpen: 3,
};

/** Caps from GET /account/money-rules (`{ rules }`); missing values fall back to the defaults. */
export function capsOf(body: unknown): Caps {
  const r = (body as { rules?: Record<string, unknown> } | null)?.rules ?? {};
  const pick = (k: keyof Caps) => {
    const v = r[k];
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : DEFAULT_CAPS[k];
  };
  return {
    maxRiskPct: pick("maxRiskPct"),
    dailyLossPct: pick("dailyLossPct"),
    pauseDrawdownPct: pick("pauseDrawdownPct"),
    maxOpen: pick("maxOpen"),
  };
}

/** Who limits are for: the partner's name or the bot's name. */
export function deciderName(decider: string): string {
  if (decider && decider === partnerId()) return partnerName();
  return decider.startsWith("bot:") ? decider.slice(4) : decider;
}

/** The limits a bot runs by itself under, or null when they ended or were taken back. */
export const limitOf = (s: ServerSession, mandates: Mandate[], now: number): Mandate | null =>
  mandates.find((m) => m.id === s.mandateId && m.endsAt > now) ?? null;

/** Limits no bot that can still run uses: only there to be taken back. */
export const spareLimits = (mandates: Mandate[], sessions: ServerSession[]): Mandate[] =>
  mandates.filter((m) => !sessions.some((s) => s.mandateId === m.id && s.state !== "stopped"));

/** True when a self-running bot has no limits left, or under two days of them. */
export function needsRenewal(s: ServerSession, mandates: Mandate[], now: number): boolean {
  if (s.level !== "A3" || s.state === "stopped") return false;
  const m = limitOf(s, mandates, now);
  return !m || m.endsAt - now < 2 * DAY;
}

/** Whole days left, at least 1. */
export const daysLeft = (m: Mandate, now: number): number =>
  Math.max(1, Math.ceil((m.endsAt - now) / DAY));

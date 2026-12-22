// A3 mandate terms in the browser:
// the terms the dialog shows and signs, built from the new session form or an earlier mandate and
// kept within the person's money rules, and refusals in words. TradeGlot ID checks the same rules
// again (`mandate-terms.mjs`). Pure: no DOM, no network, no clock of its own. Paper only: a
// mandate never reaches a venue or broker, and no level can withdraw or move money.
import { AccountError } from "../account/api";
import type { MessageKey } from "../i18n";
import type { Mandate } from "./auto-sessions";
import { partnerId, partnerName } from "../partner";

export const MAX_DAYS = 30;
export const DAY = 86_400_000;
/** Durations offered in the dialog, in days (a mandate lasts at most 30 days). */
export const DURATIONS = [7, 14, 30] as const;
/** Kept off the 30-day edge so the server's later clock still accepts it. */
const MARGIN = 10 * 60_000;

export interface Terms {
  account: "paper";
  /** The partner's id or "bot:<name>". */
  decider: string;
  symbols: string[];
  maxRiskPct: number;
  dailyLossPct: number;
  pauseDrawdownPct: number;
  maxOpen: number;
  endsAt: number;
}

/** The money-rule ceilings a mandate must stay within. */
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

const DECIDER = /^([a-z][a-z0-9]{1,31}|bot:[A-Za-z0-9][A-Za-z0-9 _.-]{0,39})$/;
const SYMBOL = /^[A-Z0-9][A-Z0-9._/-]{0,23}$/;
const round2 = (x: number) => Math.round(x * 100) / 100;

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

/** The decider id for a Glot bot named `name` ("bot:<name>", letters, digits, space, _ . -). */
export function botDecider(name: string): string {
  const plain = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, (c) => (c === "đ" ? "d" : "D"))
    .replace(/[^A-Za-z0-9 _.-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^A-Za-z0-9]+/, "")
    .trim()
    .slice(0, 40)
    .trim();
  return `bot:${plain || "Glot bot"}`;
}

/** What the dialog shows for a decider: the partner's name or the bot's name. */
export function deciderName(decider: string): string {
  if (decider && decider === partnerId()) return partnerName();
  return decider.startsWith("bot:") ? decider.slice(4) : decider;
}

/** The end of a mandate signed `now` that lasts `days` (1 to 30). */
export function endsAtFor(now: number, days: number): number {
  const d = Math.min(MAX_DAYS, Math.max(1, Math.round(days)));
  return Math.floor((now + d * DAY - MARGIN) / 60_000) * 60_000;
}

const within = (v: unknown, cap: number) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? round2(Math.min(v, cap)) : cap;

export interface SessionSeed {
  name: string;
  symbol: string;
  riskPct: string;
  maxPositions: string;
  /** A partner strategy session: the mandate's decider is the partner's id. */
  partner?: boolean;
}

const numText = (s: string): number | null => {
  const v = Number(s.trim().replace(/,/g, "").replace(/%$/, ""));
  return s.trim() && Number.isFinite(v) ? v : null;
};

/** Terms for a Glot bot or partner session from the new session form, kept within `caps`. */
export function termsFromSession(f: SessionSeed, caps: Caps, now: number, days = MAX_DAYS): Terms {
  const open = numText(f.maxPositions);
  return {
    account: "paper",
    decider: f.partner ? partnerId() : botDecider(f.name),
    symbols: [f.symbol.trim().toUpperCase()].filter(Boolean),
    maxRiskPct: within(numText(f.riskPct), caps.maxRiskPct),
    dailyLossPct: caps.dailyLossPct,
    pauseDrawdownPct: caps.pauseDrawdownPct,
    maxOpen: open !== null && Number.isInteger(open) ? within(open, caps.maxOpen) : caps.maxOpen,
    endsAt: endsAtFor(now, days),
  };
}

/** Terms to sign again: an earlier mandate's decider, symbols and limits, kept within `caps`. */
export function termsFromMandate(m: Mandate, caps: Caps, now: number, days = MAX_DAYS): Terms {
  return {
    account: "paper",
    decider: m.decider,
    symbols: [...m.symbols].sort(),
    maxRiskPct: within(m.maxRiskPct, caps.maxRiskPct),
    dailyLossPct: within(m.dailyLossPct, caps.dailyLossPct),
    pauseDrawdownPct: within(m.pauseDrawdownPct, caps.pauseDrawdownPct),
    maxOpen: within(m.maxOpen, caps.maxOpen),
    endsAt: endsAtFor(now, days),
  };
}

export type TermsProblem = "decider" | "symbols" | "limits" | "ends";

/** The first thing TradeGlot ID would refuse in `terms`, or null. */
export function termsProblem(terms: Terms, caps: Caps, now: number): TermsProblem | null {
  if (!DECIDER.test(terms.decider)) return "decider";
  if (!terms.symbols.length || terms.symbols.length > 10) return "symbols";
  if (!terms.symbols.every((s) => SYMBOL.test(s))) return "symbols";
  const over =
    terms.maxRiskPct > caps.maxRiskPct ||
    terms.dailyLossPct > caps.dailyLossPct ||
    terms.pauseDrawdownPct > caps.pauseDrawdownPct ||
    terms.maxOpen > caps.maxOpen ||
    !Number.isInteger(terms.maxOpen);
  if (over) return "limits";
  if (terms.endsAt <= now || terms.endsAt > now + MAX_DAYS * DAY) return "ends";
  return null;
}

/** A refused sign or revoke in words; `detail` is TradeGlot ID's own sentence when it sends one. */
export function signRefusal(e: unknown): { key: MessageKey; detail?: string } {
  if (e instanceof DOMException || (e instanceof Error && e.message === "cancelled"))
    return { key: "mandate.err.cancelled" };
  if (!(e instanceof AccountError)) return { key: "mandate.err.network" };
  const message = typeof e.body.message === "string" ? e.body.message : undefined;
  switch (e.code) {
    case "no_passkey":
      return { key: "mandate.err.noPasskey" };
    case "passkey_invalid":
      return { key: "mandate.err.passkey" };
    case "automation_stopped":
      return { key: "mandate.err.stopped" };
    case "too_many_mandates":
      return { key: "mandate.err.tooMany" };
    case "above_money_rules":
      return { key: "mandate.err.rules", detail: message };
    case "paper_only":
      return { key: "mandate.err.paperOnly" };
    case "ends_at_range":
      return { key: "mandate.err.ends" };
    case "signed_out":
    case "unauthorized":
      return { key: "mandate.err.signedOut" };
    default:
      return e.status >= 500 ? { key: "mandate.err.server" } : { key: "mandate.err.refused" };
  }
}

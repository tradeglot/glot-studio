// Server-run paper sessions: the
// answers of TradeGlot ID's `/account/paper/sessions` routes read defensively, the new-session
// form turned into the body ID checks (`session-config.mjs`), and the outcomes in words. Pure: no
// DOM, no network. Paper only: a session never reaches a venue or broker.
import { AccountError } from "../account/api";
import type { MessageKey } from "../i18n";

export const MAX_RUNNING = 5;
export const TIMEFRAMES = ["M1", "M5", "M15", "H1", "H4", "D1"] as const;
/** The time frames a bot on an MT5 account can read. */
export const MT5_TIMEFRAMES = ["M1", "M5", "M15", "H1"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export type SessionState = "running" | "paused" | "stopped";
export type Level = "A2" | "A3";

export interface ServerSession {
  id: string;
  kind: string;
  name: string;
  symbol: string;
  timeframe: string;
  level: string;
  mandateId: string | null;
  state: SessionState;
  config: Record<string, unknown>;
  lastError: string | null;
  createdAt: number;
  /** Whose money the bot trades: paper, one MT5 demo account, or one real account. */
  money: "paper" | "demo" | "real";
  accountNo: string | null;
  /** Set up for a real account and not signed yet: it cannot run. */
  unsigned: boolean;
}

export interface JournalRow {
  id: number;
  at: number;
  kind: string;
  text: string;
  ref: string | null;
}

export interface Mandate {
  id: string;
  decider: string;
  symbols: string[];
  maxRiskPct: number;
  maxOpen: number;
  dailyLossPct: number | null;
  pauseDrawdownPct: number | null;
  endsAt: number;
}

export interface Automation {
  stopped: boolean;
  since: number | null;
  reason: string | null;
}

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function sessionOf(v: unknown): ServerSession | null {
  const s = obj(v);
  if (typeof s.id !== "string" || typeof s.name !== "string") return null;
  const state = s.state === "running" || s.state === "paused" ? s.state : "stopped";
  return {
    id: s.id,
    kind: str(s.kind, "glot"),
    name: s.name,
    symbol: str(s.symbol),
    timeframe: str(s.timeframe),
    level: str(s.level, "A2"),
    mandateId: typeof s.mandateId === "string" ? s.mandateId : null,
    state,
    config: obj(s.config),
    lastError: typeof s.lastError === "string" && s.lastError ? s.lastError : null,
    createdAt: num(s.createdAt) ?? 0,
    money: s.account === "real" ? "real" : typeof s.demoAccount === "string" ? "demo" : "paper",
    accountNo: s.accountNo === null || s.accountNo === undefined ? null : String(s.accountNo),
    unsigned: s.unsigned === true,
  };
}

/** `{ sessions, maxRunning }` from GET /account/paper/sessions. */
export function parseSessions(body: unknown): { sessions: ServerSession[]; maxRunning: number } {
  const b = obj(body);
  const list = Array.isArray(b.sessions) ? b.sessions : [];
  return {
    sessions: list.map(sessionOf).filter((s): s is ServerSession => s !== null),
    maxRunning: num(b.maxRunning) ?? MAX_RUNNING,
  };
}

/** One session from `{ session }` (start, pause, resume, stop, detail), or null. */
export const parseSession = (body: unknown): ServerSession | null => sessionOf(obj(body).session);

/** The journal of GET /account/paper/sessions/:id, newest first. */
export function parseJournal(body: unknown): JournalRow[] {
  const list = obj(body).journal;
  if (!Array.isArray(list)) return [];
  return list
    .map((v) => obj(v))
    .filter((r) => typeof r.text === "string" && num(r.at) !== null)
    .map((r) => ({
      id: num(r.id) ?? 0,
      at: num(r.at)!,
      kind: str(r.kind),
      text: r.text as string,
      ref: typeof r.ref === "string" ? r.ref : null,
    }));
}

export function parseAutomation(body: unknown): Automation {
  const b = obj(body);
  return { stopped: b.stopped === true, since: num(b.since), reason: str(b.reason) || null };
}

/** Active mandates from GET /account/mandates (`{ active, past }`). */
export function parseMandates(body: unknown): Mandate[] {
  const list = obj(body).active;
  if (!Array.isArray(list)) return [];
  return list
    .map((v) => obj(v))
    .filter((m) => typeof m.id === "string" && typeof m.decider === "string")
    .map((m) => ({
      id: m.id as string,
      decider: m.decider as string,
      symbols: Array.isArray(m.symbols) ? m.symbols.filter((s) => typeof s === "string") : [],
      maxRiskPct: num(m.maxRiskPct) ?? 0,
      maxOpen: num(m.maxOpen) ?? 0,
      dailyLossPct: num(m.dailyLossPct),
      pauseDrawdownPct: num(m.pauseDrawdownPct),
      endsAt: num(m.endsAt) ?? 0,
    }));
}

const PNL = /P\/L (-?[\d,]+(?:\.\d+)?)/;

/** Session P/L summed from its journal's closes (ID writes "P/L 12.34"), or null when none. */
export function pnlOf(journal: JournalRow[]): number | null {
  let sum: number | null = null;
  for (const r of journal) {
    if (r.kind !== "close") continue;
    const m = PNL.exec(r.text);
    if (!m) continue;
    sum = (sum ?? 0) + Number(m[1]!.replace(/,/g, ""));
  }
  return sum === null ? null : Math.round(sum * 100) / 100;
}

export type EventKind = "blocked" | "filled" | "proposed" | "closed" | "paused" | "other";

/** Badge of a journal row (design: Blocked orange, Filled teal, Proposed accent, Closed muted). */
export function eventKind(kind: string): EventKind {
  if (kind === "blocked") return "blocked";
  if (kind === "fill") return "filled";
  if (kind === "proposal") return "proposed";
  if (kind === "close") return "closed";
  return kind === "paused" ? "paused" : "other";
}

export interface FormValues {
  name: string;
  symbol: string;
  timeframe: string;
  strategy: "rule" | "source" | "partner";
  /** The partner strategy (kind "partner") and the timeframes it serves (null: any). */
  strategyId?: string;
  partnerTfs?: readonly string[] | null;
  fast: string;
  slow: string;
  source: string;
  riskPct: string;
  maxPositions: string;
  stopPct: string;
  targetPct: string;
  level: Level;
  /** An MT5 demo account of the person the bot trades; empty: the paper account. */
  demoAccount?: string;
  /** Loss limits of this bot; optional at A2, the limits themselves at A3. */
  dailyLossPct?: string;
  pauseDrawdownPct?: string;
  /** How long an A3 bot may run by itself, in days (1 to 30). */
  days?: number;
}

export type FormProblem =
  | "name"
  | "symbol"
  | "timeframe"
  | "rule"
  | "source"
  | "strategy"
  | "riskPct"
  | "maxPositions"
  | "stopPct"
  | "targetPct"
  | "dailyLossPct"
  | "pauseDrawdownPct"
  | "days";

const numText = (s: string): number | null => {
  const v = Number(s.trim().replace(/,/g, "").replace(/%$/, ""));
  return s.trim() && Number.isFinite(v) ? v : null;
};
const within = (v: number | null, min: number, max: number) => v !== null && v >= min && v <= max;
const intWithin = (v: number | null, min: number, max: number) =>
  within(v, min, max) && Number.isInteger(v);

const STRATEGY_ID = /^[A-Za-z0-9_.:-]{1,64}$/;

function strategyOf(f: FormValues): Record<string, unknown> | FormProblem {
  if (f.strategy === "partner") {
    const id = (f.strategyId ?? "").trim();
    if (!STRATEGY_ID.test(id)) return "strategy";
    return f.partnerTfs?.length && !f.partnerTfs.includes(f.timeframe)
      ? "timeframe"
      : { strategyId: id };
  }
  if (f.strategy === "source") return f.source.trim() ? { source: f.source } : "source";
  const fast = numText(f.fast);
  const slow = numText(f.slow);
  if (!intWithin(fast, 2, 200) || !intWithin(slow, 3, 400) || fast! >= slow!) return "rule";
  return { rule: { type: "ma_cross", fast, slow } };
}

/** The loss limits that were filled in (both are required at A3), or the first one that is wrong. */
function lossLimits(f: FormValues): Record<string, number> | FormProblem {
  const out: Record<string, number> = {};
  for (const [k, min, max] of [
    ["dailyLossPct", 0.1, 20],
    ["pauseDrawdownPct", 1, 50],
  ] as const) {
    const text = (f[k] ?? "").trim();
    if (!text && f.level !== "A3") continue;
    const v = numText(text);
    if (!within(v, min, max)) return k;
    out[k] = v!;
  }
  return out;
}

/** The POST body for a new session (fields as ID checks them), or the first field that is wrong. */
export function sessionBody(
  f: FormValues,
): { body: Record<string, unknown> } | { problem: FormProblem } {
  const name = f.name.replace(/\s+/g, " ").trim();
  if (!name || [...name].length > 60) return { problem: "name" };
  // A broker's own symbol names keep their case (`XAUUSDm`).
  const symbol = f.demoAccount ? f.symbol.trim() : f.symbol.trim().toUpperCase();
  if (!/^[A-Za-z0-9._/#+-]{2,40}$/.test(symbol)) return { problem: "symbol" };
  const frames: readonly string[] = f.demoAccount ? MT5_TIMEFRAMES : TIMEFRAMES;
  if (!frames.includes(f.timeframe)) return { problem: "timeframe" };
  const strategy = strategyOf(f);
  if (typeof strategy === "string") return { problem: strategy };
  const riskPct = numText(f.riskPct);
  if (!within(riskPct, 0.01, 5)) return { problem: "riskPct" };
  const maxPositions = numText(f.maxPositions);
  if (!intWithin(maxPositions, 1, 20)) return { problem: "maxPositions" };
  const stopPct = numText(f.stopPct);
  if (!within(stopPct, 0.05, 20)) return { problem: "stopPct" };
  const targetPct = f.targetPct.trim() ? numText(f.targetPct) : null;
  if (f.targetPct.trim() && !within(targetPct, 0.05, 100)) return { problem: "targetPct" };
  const loss = lossLimits(f);
  if (typeof loss === "string") return { problem: loss };
  const a3 = f.level === "A3";
  if (a3 && !intWithin(f.days ?? null, 1, 30)) return { problem: "days" };
  const config = {
    riskPct,
    maxPositions,
    stopPct,
    ...(targetPct ? { targetPct } : {}),
    ...(a3 ? {} : loss),
    ...strategy,
  };
  const body: Record<string, unknown> = {
    kind: f.strategy === "partner" ? "partner" : "glot",
    name,
    symbol,
    timeframe: f.timeframe,
    level: f.level,
    config,
  };
  if (f.demoAccount) body.demoAccount = f.demoAccount;
  if (a3) body.grant = { ...loss, days: f.days };
  return { body };
}

export interface Outcome {
  key: MessageKey;
  vars?: Record<string, string | number>;
  /** The fix is a sharing switch in Account (`#trade/account`). */
  sharing?: boolean;
}

/** A refused start, pause, resume or stop in words; `detail` is the first compile error. */
export function refusal(e: unknown): Outcome & { detail?: string } {
  if (!(e instanceof AccountError)) return { key: "auto.err.network" };
  const b = e.body;
  switch (e.code) {
    case "glot_compile":
      return { key: "auto.err.compile", detail: str(b.message) || firstDiagnostic(b.diagnostics) };
    case "engine_unavailable":
      return { key: "auto.err.engine" };
    case "automation_stopped":
      return { key: "auto.err.stopped" };
    case "too_many_running":
      return { key: "auto.err.tooMany", vars: { n: num(b.max) ?? MAX_RUNNING } };
    case "above_money_rules":
      return { key: "auto.err.moneyRules" };
    case "too_many_mandates":
      return { key: "auto.err.tooManyLimits", vars: { n: num(b.max) ?? 10 } };
    case "mandate_required":
    case "mandate_decider":
    case "mandate_symbol":
      return { key: "auto.err.mandate" };
    case "above_mandate":
      return { key: "auto.err.aboveMandate", vars: { max: num(b.max) ?? 0 } };
    case "unknown_symbol":
    case "invalid_symbol":
    case "not_paper_symbol":
      return { key: "auto.err.symbol" };
    case "feed_unavailable":
      return { key: "auto.err.feed" };
    case "partner_sharing_off":
      return { key: "auto.partner.err.sharing", sharing: true };
    case "unknown_strategy":
      return { key: "auto.partner.err.unknown" };
    case "strategy_timeframe": {
      const allowed = Array.isArray(b.allowed)
        ? b.allowed.filter((x) => typeof x === "string")
        : [];
      return { key: "auto.partner.err.timeframe", vars: { tfs: allowed.join(", ") || "–" } };
    }
    case "partner_signals":
      return {
        key: "auto.partner.err.signals",
        ...(str(b.message) ? { detail: str(b.message) } : {}),
      };
    case "partner_unavailable":
      return { key: "auto.partner.err.unavailable" };
    case "sign_again":
      return { key: "auto.err.signAgain" };
    case "open_positions":
      return { key: "auto.err.openPositions" };
    case "mt5_netting":
      return { key: "auto.err.netting" };
    case "not_dollar_account":
    case "not_dollar_pair":
      return { key: "auto.err.dollars" };
    case "mt5_wrong_password":
    case "mt5_not_demo":
    case "mt5_symbol":
    case "mt5_view_only":
      return { key: `auto.err.${e.code}` };
    case "invalid_state":
      return { key: "auto.err.state" };
    case "signed_out":
    case "unauthorized":
      return { key: "auto.err.signedOut" };
    default:
      return e.status >= 500
        ? { key: "auto.err.server" }
        : { key: "auto.err.refused", vars: { code: e.code } };
  }
}

function firstDiagnostic(d: unknown): string {
  const first = obj(Array.isArray(d) ? d[0] : null);
  const msg = str(first.message);
  const line = num(obj(first.range).line ?? first.line);
  return msg ? (line !== null ? `${line}: ${msg}` : msg) : "";
}

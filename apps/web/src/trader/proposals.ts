// A2 proposals: the
// answers of TradeGlot ID's `/account/proposals` routes read defensively, the countdown to expiry,
// decimal-string prices with separators, approve and reject refusals in words, and the inbox item
// a pending proposal makes. Pure: no DOM, no network, no clock of its own. Approving fills on the
// paper account on TradeGlot's servers; nothing here reaches a venue or broker.
import { AccountError } from "../account/api";
import type { MessageKey } from "../i18n";
import type { NewItem } from "./inbox";

export type ProposalSide = "BUY" | "SELL";

export interface GateReason {
  code: string;
  message: string;
}

export interface Proposal {
  id: string;
  sessionId: string | null;
  source: string;
  /** Who drafted an "assistant" proposal: an app id, or "tradingview" for an alert. */
  clientId: string | null;
  symbol: string;
  side: ProposalSide;
  order: {
    type: string;
    lots: number | null;
    riskPct: number | null;
    entry: string | null;
    stop: string | null;
    target: string | null;
  };
  reason: string;
  gate: { ok: boolean; reasons: GateReason[]; risk: number | null; riskPct: number | null };
  state: string;
  createdAt: number;
  expiresAt: number;
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const dec = (v: unknown): string | null =>
  typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())
    ? v.trim()
    : typeof v === "number" && Number.isFinite(v)
      ? String(v)
      : null;

function proposalOf(v: unknown): Proposal | null {
  const p = obj(v);
  if (typeof p.id !== "string" || typeof p.symbol !== "string") return null;
  if (p.side !== "BUY" && p.side !== "SELL") return null;
  const o = obj(p.order);
  const g = obj(p.gate);
  const reasons = (Array.isArray(g.reasons) ? g.reasons : [])
    .map(obj)
    .filter((r) => typeof r.message === "string")
    .map((r) => ({ code: String(r.code ?? ""), message: r.message as string }));
  return {
    id: p.id,
    sessionId: typeof p.sessionId === "string" ? p.sessionId : null,
    source: typeof p.source === "string" ? p.source : "bot",
    clientId: typeof p.clientId === "string" ? p.clientId : null,
    symbol: p.symbol,
    side: p.side,
    order: {
      type: typeof o.type === "string" ? o.type : "market",
      lots: num(o.lots),
      riskPct: num(o.riskPct),
      entry: dec(o.entry),
      stop: dec(o.stop),
      target: dec(o.target),
    },
    reason: typeof p.reason === "string" ? p.reason : "",
    gate: { ok: g.ok === true, reasons, risk: num(g.risk), riskPct: num(g.riskPct) },
    state: typeof p.state === "string" ? p.state : "pending",
    createdAt: num(p.createdAt) ?? 0,
    expiresAt: num(p.expiresAt) ?? 0,
  };
}

/** Proposals from GET /account/proposals (`{ proposals }`), or null when the answer has none. */
export function parseProposals(body: unknown): Proposal[] | null {
  const list = obj(body).proposals;
  if (!Array.isArray(list)) return null;
  return list.map(proposalOf).filter((p): p is Proposal => p !== null);
}

/** The one proposal in an approve or reject answer (`{ proposal }`), or null. */
export const parseProposal = (body: unknown): Proposal | null => proposalOf(obj(body).proposal);

/** Pending proposals not yet past their expiry, soonest to expire first. */
export function pendingOf(list: readonly Proposal[], now: number): Proposal[] {
  return list
    .filter((p) => p.state === "pending" && p.expiresAt > now)
    .sort((a, b) => a.expiresAt - b.expiresAt);
}

/** Time left as "m:ss" (or "h:mm:ss"); "0:00" once expired. */
export function leftText(expiresAt: number, now: number): string {
  const s = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return hh ? `${hh}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

/** A decimal string with thousands separators and at least two decimals: "97380" → "97,380.00". */
export function fmtDecimal(s: string | null): string {
  if (s === null) return "–";
  const neg = s.startsWith("-");
  const [int = "0", frac = ""] = (neg ? s.slice(1) : s).split(".");
  const grouped = int.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "\u2212" : ""}${grouped}.${frac.padEnd(2, "0")}`;
}

/** Lots with up to two decimals: 0.01 → "0.01". */
export const fmtLotsOf = (lots: number | null): string =>
  lots === null
    ? "–"
    : lots.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface Outcome {
  key: MessageKey;
  vars?: Record<string, string | number>;
  /** True when the proposal is no longer waiting (decided, expired or gone). */
  gone: boolean;
}

/** A refused approve or reject in words. */
export function decideRefusal(e: unknown): Outcome {
  if (!(e instanceof AccountError)) return { key: "prop.err.network", gone: false };
  switch (e.code) {
    case "not_found":
      return { key: "prop.err.notFound", gone: true };
    case "not_pending":
      return { key: "prop.err.notPending", gone: true };
    case "expired":
      return { key: "prop.err.expired", gone: true };
    case "paper_busy":
      return { key: "prop.err.busy", gone: false };
    case "automation_stopped":
      return { key: "prop.err.stopped", gone: false };
    case "price_unavailable":
      return { key: "prop.err.price", gone: false };
    case "gate_refused": {
      const list = Array.isArray(e.body.reasons) ? e.body.reasons.map(obj) : [];
      const first = list.find((r) => typeof r.message === "string");
      return {
        key: "prop.err.gate",
        vars: { reason: first ? String(first.message) : e.code },
        gone: true,
      };
    }
    case "signed_out":
    case "unauthorized":
      return { key: "prop.err.signedOut", gone: false };
    default:
      return e.status >= 500
        ? { key: "prop.err.server", gone: false }
        : { key: "prop.err.refused", vars: { code: e.code }, gone: false };
  }
}

/** The fill price of an approved proposal (`result.fill.price`), or null. */
export function filledPrice(body: unknown): string | null {
  const fill = obj(obj(obj(obj(body).proposal).result).fill);
  return dec(fill.price);
}

/** The inbox key of a proposal, so a decided one can be marked read. */
export const proposalDedupe = (id: string) => `proposal:${id}`;

/** The "needs you" inbox item a pending proposal makes. */
export function proposalItem(p: Proposal): NewItem {
  return {
    at: p.createdAt,
    kind: "approve",
    key: p.side === "BUY" ? "trader.inbox.text.proposalBuy" : "trader.inbox.text.proposalSell",
    vars: { lots: fmtLotsOf(p.order.lots), symbol: p.symbol },
    action: { kind: "view", to: "auto" },
    dedupe: proposalDedupe(p.id),
  };
}

// The person's own machines that run the assistant (Glot Node): what the Studio reads and sends at
// `/api/account/local/*`. TradeGlot ID checks the sign-in; the license server decides what is allowed.
import { accountApi } from "../account/api";

export interface Early {
  state: "none" | "active" | "ended";
  endsAt: number;
}
export interface Share {
  on: boolean;
  /** The network may use the machine at this moment. */
  open: boolean;
  idleOnly: boolean;
  /** Whether the owner is away; null when the machine has not said or cannot tell. */
  away: boolean | null;
  hours: { from: number; to: number; tz: string } | null;
  pausedUntil: number | null;
  /** Also work that helps Glot's own AI learn; offered only while `improveOpen`. */
  improve: boolean;
  improveOpen: boolean;
  /** TradeGlot's decision about the machine; null until sharing was turned on once. */
  review: Review | null;
}
export interface Review {
  state: "waiting" | "approved" | "refused" | "stopped";
  reason: string | null;
  /** From when the owner may ask for another look. */
  askAgainAt: number | null;
}
export interface Machine {
  id: string;
  name: string;
  class: "none" | "A" | "B" | "C";
  machine: { chatTps?: number | null };
  online: boolean;
  lastSeenAt: number;
  setup: { step: string; done: number | null; total: number | null } | null;
  share: Share;
}
export interface Points {
  points: number;
  held: number;
  week: { hours: number; jobs: number; tokens: number; points: number };
  recent: { at: number; kind: string; count: number; points: number }[];
  waiting: { name: string; held: number; days: number; jobs: number; percent: number }[];
  rule: { days: number; jobs: number; percent: number };
}
/** The network's totals; a country under `few` machines is counted in `elsewhere`. */
export interface Network {
  machines: { total: number; online: number };
  work: { done: number; percent: number | null };
  weeks: { start: number; machines: number }[];
  places: { country: string; machines: number }[];
  elsewhere: number;
  few: number;
}
export type SharePatch = {
  on?: boolean;
  idleOnly?: boolean;
  improve?: boolean;
  hours?: Share["hours"];
  pauseMinutes?: number;
};

export function parseEarly(v: unknown): Early | null {
  const r = (v ?? {}) as Record<string, unknown>;
  return ["none", "active", "ended"].includes(String(r.state)) && typeof r.endsAt === "number"
    ? { state: r.state as Early["state"], endsAt: r.endsAt }
    : null;
}

const send = <T>(method: string, path: string, body?: unknown) =>
  accountApi<T>(`account/local/${path}`, { method, body });
export const listMachines = () => accountApi<Machine[]>("account/local/nodes");
export const readPoints = () => accountApi<Points>("account/local/points");
export const readNetwork = () => accountApi<Network>("account/local/network");
export const joinEarly = (code: string) => send<unknown>("POST", "early/join", { code });
export const newCode = () => send<{ code: string; expiresAt: number }>("POST", "pairing-codes", {});
export const setShare = (id: string, patch: SharePatch) =>
  send<Share>("PUT", `nodes/${id}/share`, patch);
export const askReview = (id: string) => send("POST", `nodes/${id}/review`);
export const removeMachine = (id: string) => send("DELETE", `nodes/${id}`);

export type Os = "mac" | "win";
/** The one line to paste on the machine. The code is made of letters, digits and dashes only. */
export function installLine(os: Os, code: string): string {
  if (!/^[A-Z0-9-]+$/.test(code)) throw new Error("bad code");
  return os === "mac"
    ? `curl -fsSL https://tradeglot.com/local/install.sh | sh -s -- --code ${code}`
    : `& ([scriptblock]::Create((irm https://tradeglot.com/local/install.ps1))) -Code ${code}`;
}

export type Stage = "small" | "offline" | "engine" | "download" | "measure" | "ready";
/** Where a machine stands, in the order a person needs to know it. */
export function stageOf(m: Machine): Stage {
  if (m.class === "none" || m.class === "A") return "small";
  if (!m.online) return "offline";
  const step = m.setup?.step;
  return step === "ready" || step === "measure" || step === "download" ? step : "engine";
}

export type When = "idle" | "night" | "hours";
export const NIGHT = { from: 22, to: 7 };
export function whenOf(s: Share): When {
  if (s.idleOnly) return "idle";
  return !s.hours || (s.hours.from === NIGHT.from && s.hours.to === NIGHT.to) ? "night" : "hours";
}

/** What the share line says now. */
export function shareState(s: Share, now: number): string {
  if (s.review && s.review.state !== "approved") return s.review.state;
  if (s.pausedUntil !== null && s.pausedUntil > now) return "paused";
  if (s.open) return "open";
  if (s.idleOnly) return s.away === null ? "asking" : "inUse";
  return "outside";
}

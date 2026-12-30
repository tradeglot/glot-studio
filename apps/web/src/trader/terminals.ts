// MT5 terminals linked through the GlotLink EA, or told signals by the GlotSignal EA: TradeGlot ID's
// `/account/terminals` read into plain shapes, and the preset file the EA loads. Pure: no DOM, no
// network. Read only (A0): there is no order here, and TradeGlot never asks for an MT5 password.

/** GlotSignal asks again at least this often while it runs. */
const SIGNALS_ON_MS = 60_000;

export type TerminalStatus = "waiting" | "online" | "offline" | "demo_only";
const STATUSES: readonly string[] = ["waiting", "online", "offline", "demo_only"];

/** Figures as the terminal sent them; money, prices and lots are decimal strings. */
export interface TerminalAccount {
  loginTail: string;
  server: string;
  company: string;
  currency: string;
  mode: "demo" | "contest" | "real";
  balance: string;
  equity: string;
  margin: string | null;
  freeMargin: string | null;
  profit: string | null;
}

export interface TerminalPosition {
  ticket: string;
  symbol: string;
  side: "buy" | "sell";
  volume: string;
  openPrice: string;
  price: string | null;
  stop: string | null;
  target: string | null;
  profit: string | null;
}

export interface Terminal {
  id: string;
  name: string;
  status: TerminalStatus;
  lastSeenAt: number | null;
  /** The GlotSignal EA asked for signals within the last minute. */
  signals: boolean;
  account: TerminalAccount | null;
  positions: TerminalPosition[];
  positionsTotal: number;
}

type Raw = Record<string, unknown>;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const decimal = (v: unknown): string | null =>
  typeof v === "string" && DECIMAL.test(v) ? v : null;

function parseAccount(a: Raw | null | undefined): TerminalAccount | null {
  const balance = decimal(a?.balance);
  const equity = decimal(a?.equity);
  if (!a || balance === null || equity === null) return null;
  return {
    loginTail: text(a.loginTail),
    server: text(a.server),
    company: text(a.company),
    currency: text(a.currency),
    // An unknown mode is shown as real money, never as practice.
    mode: a.mode === "demo" || a.mode === "contest" ? a.mode : "real",
    balance,
    equity,
    margin: decimal(a.margin),
    freeMargin: decimal(a.freeMargin),
    profit: decimal(a.profit),
  };
}

function parsePosition(p: Raw): TerminalPosition[] {
  const volume = decimal(p?.volume);
  const openPrice = decimal(p?.openPrice);
  if (!p || !text(p.symbol) || volume === null || openPrice === null) return [];
  if (p.side !== "buy" && p.side !== "sell") return [];
  return [
    {
      ticket: text(p.ticket),
      symbol: text(p.symbol),
      side: p.side,
      volume,
      openPrice,
      price: decimal(p.price),
      stop: decimal(p.stop),
      target: decimal(p.target),
      profit: decimal(p.profit),
    },
  ];
}

/** `{ terminals }` from ID; malformed rows are left out. */
export function parseTerminals(body: unknown, now = Date.now()): Terminal[] {
  const list = (body as { terminals?: unknown } | null)?.terminals;
  if (!Array.isArray(list)) return [];
  return list.flatMap((t: Raw) => {
    if (!t || !text(t.id) || !STATUSES.includes(text(t.status))) return [];
    const positions = Array.isArray(t.positions)
      ? t.positions.flatMap((p: Raw) => parsePosition(p))
      : [];
    return [
      {
        id: text(t.id),
        name: text(t.name) || "MT5",
        status: t.status as TerminalStatus,
        lastSeenAt: typeof t.lastSeenAt === "number" ? t.lastSeenAt : null,
        signals: typeof t.signalsAt === "number" && now - t.signalsAt <= SIGNALS_ON_MS,
        account: parseAccount(t.account as Raw | null),
        positions,
        positionsTotal: Math.max(positions.length, Number(t.positionsTotal) || 0),
      },
    ];
  });
}

/** The EA's inputs as an MT5 preset (`.set`): plain ASCII, one `name=value` a line. */
export function presetFile(serverUrl: string, key: string): string {
  return `; GlotLink preset. It holds your terminal key: keep it private.\r\nInpServerUrl=${serverUrl}\r\nInpLinkKey=${key}\r\nInpPushSec=10\r\n`;
}

/** The GlotSignal EA's preset: the same terminal key, notices only. */
export function signalPresetFile(serverUrl: string, key: string): string {
  return `; GlotSignal preset. It holds your terminal key: keep it private.\r\nInpServerUrl=${serverUrl}\r\nInpLinkKey=${key}\r\nInpPopup=true\r\nInpPhone=true\r\n`;
}

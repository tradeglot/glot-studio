// Read-only calls to TradeGlot's MCP hub for the signal partner. The partner's id and name come from
// TradeGlot's /api/config, so this open code names none. The hub is stateless: one POST, one answer.
import { STUDIO } from "../market";
import { load, save } from "../storage";
import { parseOffer, parseSignals, type Offer, type Partner, type Signal } from "../signals";
import { SignedOut, accessToken } from "./sign-in";

export const HUB = "https://mcp.tradeglot.com/mcp";
const TIMEOUT_MS = 20_000;
/** Signals asked for at a time, newest last. */
const COUNT = 10;

/** The tools Lens may call; all of them only read. */
type Tool = "list_symbols" | "list_strategies" | "get_signals";

const ID = /^[a-z][a-z0-9]{1,31}$/;
let partner: Partner | null = null;

/** The signal partner TradeGlot is set up with, else the last one known, else null. */
export async function findPartner(): Promise<Partner | null> {
  if (partner) return partner;
  try {
    const r = await fetch(`${STUDIO}/api/config`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const p = ((await r.json()) as { partner?: { id?: unknown; name?: unknown } | null }).partner;
    const known = typeof p?.id === "string" && ID.test(p.id) && typeof p.name === "string";
    partner = known ? { id: p.id as string, name: (p.name as string).slice(0, 60) } : null;
    await save({ partner });
    return partner;
  } catch {
    return (await load()).partner;
  }
}

async function post(token: string, name: string, args: Record<string, unknown>) {
  return fetch(HUB, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** The first text block of the tool's answer, as JSON. */
async function call(tool: Tool, args: Record<string, unknown> = {}): Promise<unknown> {
  const from = await findPartner();
  if (!from) throw new Error("no signal partner");
  const name = `${from.id}_${tool}`;
  let token = await accessToken();
  let r = await post(token, name, args);
  if (r.status === 401) {
    token = await accessToken(token);
    r = await post(token, name, args);
    if (r.status === 401) throw new SignedOut("sign in again");
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as {
    result?: { isError?: boolean; content?: { type?: string; text?: string }[] };
    error?: { message?: string };
  };
  const text = j.result?.content?.find((c) => c.type === "text")?.text ?? "";
  if (j.error || j.result?.isError)
    throw new Error((j.error?.message ?? text).slice(0, 160) || "no answer");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(text.slice(0, 160) || "no answer");
  }
}

/** The pairs and timeframes the partner gives signals on. */
export async function readOffer(): Promise<Offer> {
  const [symbols, strategies] = await Promise.all([call("list_symbols"), call("list_strategies")]);
  return parseOffer(symbols, strategies);
}

export async function readSignals(symbol: string, tf: string): Promise<Signal[]> {
  return parseSignals(await call("get_signals", { symbol, tf, limit: COUNT }));
}

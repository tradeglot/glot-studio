// The MCP hub called straight from the browser with the person's own TradeGlot token, for a
// Studio without TradeGlot's hosting (no `/api/config`, no account bridge). The signal partner is
// found from the hub's tool list (`<id>_get_signals`, which the hub lists only once the person has
// linked that partner in their TradeGlot account), so this open code names no partner. Only the
// partner's read-only tools are called; the hub has no tool that places orders.
import { McpClient, type McpTool } from "../ai/mcp-client";
import { HUB_URL, accessToken, loadTokens, signOut } from "./oauth";
import { getPartner, setPartner } from "../partner";
import { t } from "../i18n";

export type DirectState = "off" | "connected" | "noPartner" | "error";

let state: DirectState = "off";
let client: McpClient | null = null;
/** True when `/api/config` named no partner, so the Studio may use its own hub connection. */
let selfHosted = false;

export function directState(): DirectState {
  return state;
}

/** Whether partner calls go straight to the hub (connected, partner found). */
export function isDirect(): boolean {
  return state === "connected";
}

/** Whether this Studio runs without TradeGlot's hosting, so "Connect TradeGlot" is offered. */
export function canConnect(): boolean {
  return selfHosted;
}

const SIGNALS = /^([a-z][a-z0-9]{1,31})_get_signals$/;
/** Hub tool prefixes that belong to TradeGlot itself, never a partner. */
const OWN = new Set(["glot", "market", "assistant", "account", "trade", "risk", "lexicon"]);

/** The partner id from the hub's tools: the one prefix with a `_get_signals` tool. */
export function partnerFromTools(tools: Pick<McpTool, "name">[]): string | null {
  for (const tool of tools) {
    const m = SIGNALS.exec(tool.name);
    if (m && !OWN.has(m[1]!)) return m[1]!;
  }
  return null;
}

async function open(token: string, f: typeof fetch): Promise<McpClient> {
  const c = new McpClient(HUB_URL, { authorization: `Bearer ${token}` }, f);
  await c.connect(AbortSignal.timeout(8000));
  return c;
}

/**
 * At start, after `/api/config`: when no partner came from the hosting and the person connected
 * TradeGlot in this browser, opens the hub and sets the partner it finds under a neutral name.
 */
export async function startDirect(f: typeof fetch = (...a) => fetch(...a)): Promise<DirectState> {
  selfHosted = getPartner() === null;
  if (!selfHosted || !(await loadTokens())) return (state = "off");
  try {
    const token = await accessToken(f);
    if (!token) return (state = "error");
    client = await open(token, f);
    const id = partnerFromTools(await client.listTools(AbortSignal.timeout(8000)));
    if (!id) return (state = "noPartner");
    setPartner({ id, name: t("hub.partnerName") });
    return (state = "connected");
  } catch {
    client = null;
    return (state = "error");
  }
}

/** Forgets the token and the partner found with it. */
export function disconnect(): void {
  signOut();
  client = null;
  state = "off";
  if (selfHosted) setPartner(null);
}

/** One read-only partner tool on the hub; a run-out token is refreshed once. */
export async function directCall(
  tool: string,
  args: Record<string, unknown>,
  f: typeof fetch = (...a) => fetch(...a),
): Promise<{ content?: { type?: string; text?: string }[]; isError?: boolean }> {
  const partner = getPartner()?.id;
  if (!isDirect() || !partner || !tool.startsWith(`${partner}_`)) throw new Error("not connected");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (!client) {
        const token = await accessToken(f, attempt > 0);
        if (!token) throw new Error("signed out");
        client = await open(token, f);
      }
      return await client.callTool(tool, args, AbortSignal.timeout(15000));
    } catch (e) {
      client = null;
      if (attempt > 0 || !/HTTP 401/.test(String(e))) throw e;
    }
  }
  throw new Error("unreachable");
}

// Outside apps the person let into the account (Claude, ChatGPT and others over MCP): the answer of
// TradeGlot ID's `GET /account/apps` read defensively. None of them can open an order: the widest
// thing one can do is draft an order the person approves. Pure: no DOM, no network.
export interface ConnectedApp {
  id: string;
  name: string;
  /** It may draft orders; otherwise it only reads. */
  drafts: boolean;
}

export function parseApps(body: unknown): ConnectedApp[] {
  const list = (body as { apps?: unknown } | null)?.apps;
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (a): a is { id: string; name: string; scopes?: unknown; own?: unknown } =>
        !!a && typeof a.id === "string" && typeof a.name === "string" && a.own !== true,
    )
    .map((a) => ({
      id: a.id,
      name: a.name,
      drafts: Array.isArray(a.scopes) && a.scopes.includes("trade:propose"),
    }));
}

// Shared steps for the proposal specs: TradeGlot ID's proposal queue mocked with page.route
// (registered after `mockId`, so it wins) and made-up proposals. No live host is asked and nothing
// is sent to a venue.
import type { Page, Route } from "@playwright/test";

export const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });
const pathOf = (r: Route) => new URL(r.request().url()).pathname.replace("/api/", "");

/** A made-up pending proposal (not market data); `ttl` ms from now until it expires. */
export function proposal(id: string, over: Record<string, unknown> = {}, ttl = 14 * 60_000) {
  return {
    id,
    sessionId: "pss_b",
    source: "bot",
    symbol: "BTCUSDT",
    side: "BUY",
    order: {
      type: "market",
      lots: 0.01,
      riskPct: 0.5,
      entry: "97380",
      stop: "95900",
      target: "99000",
    },
    reason: "ma cross up",
    gate: { ok: true, reasons: [], risk: 14.8, riskPct: 0.15 },
    state: "pending",
    result: null,
    createdAt: Date.now() - 60_000,
    expiresAt: Date.now() + ttl,
    decidedAt: null,
    ...over,
  };
}

export interface ProposalMock {
  list: Record<string, unknown>[];
  decisions: string[];
}

/** Proposals: GET pending, POST approve/reject; `answers[id]` overrides one approve answer. */
export async function mockProposals(
  page: Page,
  list: Record<string, unknown>[],
  answers: Record<string, [number, unknown]> = {},
): Promise<ProposalMock> {
  const m: ProposalMock = { list: [...list], decisions: [] };
  await page.route("**/api/account/proposals**", (r) => {
    const path = pathOf(r);
    if (r.request().method() === "GET") return json(r, { proposals: m.list, maxPending: 20 });
    m.decisions.push(path);
    const [, , id, action] = path.split("/");
    const answer = action === "approve" ? answers[id!] : undefined;
    if (answer && answer[0] !== 200) {
      if (answer[0] !== 503 && answer[0] !== 423) m.list = m.list.filter((p) => p.id !== id);
      if ((answer[1] as { error?: string }).error === "paper_busy") m.list = [...list];
      return json(r, answer[1], answer[0]);
    }
    const p = m.list.find((x) => x.id === id);
    m.list = m.list.filter((x) => x.id !== id);
    const state = action === "approve" ? "filled" : "rejected";
    const result = action === "approve" ? { price: "97400", fill: { price: "97400" } } : null;
    return json(r, { proposal: { ...p, state, result } });
  });
  return m;
}

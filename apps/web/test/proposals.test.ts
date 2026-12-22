import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import { Inbox } from "../src/trader/inbox";
import {
  decideRefusal,
  filledPrice,
  fmtDecimal,
  leftText,
  parseProposals,
  pendingOf,
  proposalItem,
} from "../src/trader/proposals";

// Made-up proposals in TradeGlot ID's answer shape; not market data.
const NOW = Date.UTC(2026, 11, 18, 9, 0);
const P = {
  id: "prp_1",
  sessionId: "pss_a",
  source: "bot",
  symbol: "BTCUSDT",
  side: "BUY",
  order: {
    type: "market",
    lots: 0.01,
    riskPct: 0.5,
    entry: "97380",
    stop: "95900.5",
    target: null,
  },
  reason: "ma cross up",
  gate: { ok: true, reasons: [], risk: 14.8, riskPct: 0.15 },
  state: "pending",
  result: null,
  createdAt: NOW - 60_000,
  expiresAt: NOW + 14 * 60_000,
  decidedAt: null,
};

describe("proposals", () => {
  it("reads the list defensively", () => {
    const list = parseProposals({ proposals: [P, { id: 1 }, { ...P, id: "x", side: "HOLD" }] })!;
    expect(list).toHaveLength(1);
    expect(list[0]!.order).toEqual({
      type: "market",
      lots: 0.01,
      riskPct: 0.5,
      entry: "97380",
      stop: "95900.5",
      target: null,
    });
    expect(parseProposals({})).toBeNull();
  });

  it("keeps pending ones that have not expired, soonest first", () => {
    const list = parseProposals({
      proposals: [
        P,
        { ...P, id: "b", expiresAt: NOW + 60_000 },
        { ...P, id: "c", expiresAt: NOW - 1 },
        { ...P, id: "d", state: "filled" },
      ],
    })!;
    expect(pendingOf(list, NOW).map((p) => p.id)).toEqual(["b", "prp_1"]);
  });

  it("formats the countdown and decimal prices", () => {
    expect(leftText(NOW + 14 * 60_000 + 500, NOW)).toBe("14:01");
    expect(leftText(NOW + 65 * 60_000, NOW)).toBe("1:05:00");
    expect(leftText(NOW - 5, NOW)).toBe("0:00");
    expect(fmtDecimal("97380")).toBe("97,380.00");
    expect(fmtDecimal("4109.8")).toBe("4,109.80");
    expect(fmtDecimal("0.000123")).toBe("0.000123");
    expect(fmtDecimal(null)).toBe("–");
  });

  it("puts every approve refusal in words", () => {
    const err = (code: string, status: number, body = {}) =>
      decideRefusal(new AccountError(code, status, body));
    expect(err("not_found", 404)).toMatchObject({ key: "prop.err.notFound", gone: true });
    expect(err("not_pending", 409)).toMatchObject({ key: "prop.err.notPending", gone: true });
    expect(err("expired", 409)).toMatchObject({ key: "prop.err.expired", gone: true });
    expect(err("paper_busy", 409)).toMatchObject({ key: "prop.err.busy", gone: false });
    expect(err("automation_stopped", 423)).toMatchObject({ key: "prop.err.stopped" });
    expect(err("price_unavailable", 503)).toMatchObject({ key: "prop.err.price" });
    expect(
      err("gate_refused", 422, { reasons: [{ code: "MAX_OPEN", message: "3 orders are open." }] }),
    ).toEqual({ key: "prop.err.gate", vars: { reason: "3 orders are open." }, gone: true });
    expect(decideRefusal(new TypeError("x")).key).toBe("prop.err.network");
  });

  it("reads the fill price and makes one inbox item per proposal", () => {
    expect(filledPrice({ proposal: { result: { fill: { price: "97400" } } } })).toBe("97400");
    expect(filledPrice({})).toBeNull();
    const store = new Map<string, string>();
    const inbox = new Inbox({
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
    });
    const p = parseProposals({ proposals: [P] })![0]!;
    inbox.add(proposalItem(p));
    inbox.add(proposalItem(p));
    expect(inbox.list()).toHaveLength(1);
    expect(inbox.count()).toBe(1);
    expect(inbox.list()[0]).toMatchObject({
      kind: "approve",
      key: "trader.inbox.text.proposalBuy",
      vars: { lots: "0.01", symbol: "BTCUSDT" },
    });
    inbox.resolve("proposal:prp_1");
    expect(inbox.count()).toBe(0);
  });
});

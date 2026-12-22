import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import {
  mandateFor,
  refusal,
  sessionBody,
  type FormValues,
  type Mandate,
} from "../src/trader/auto-sessions";
import { termsFromSession } from "../src/trader/mandates";
import {
  allowedTimeframes,
  keepTimeframe,
  parseStrategies,
} from "../src/trader/partner-strategies";
import {
  loadPartner,
  partnerName,
  partnerTool,
  setPartner,
  sourceOf,
  wireSource,
} from "../src/partner";

// A made-up AI analytics partner.
setPartner({ id: "acme", name: "Acme" });

// Made-up strategy list and form values in the shapes TradeGlot ID and the hub answer with.
const FORM: FormValues = {
  name: "Partner gold",
  symbol: "XAUUSD",
  timeframe: "M15",
  strategy: "partner",
  strategyId: "trend_a",
  partnerTfs: ["M5", "M15"],
  fast: "9",
  slow: "21",
  source: "",
  riskPct: "0.5",
  maxPositions: "2",
  stopPct: "1",
  targetPct: "",
  level: "A2",
  mandateId: null,
};

describe("partner strategies", () => {
  const list = {
    strategies: [
      { id: "trend_a", name: "Trend A", tfs: ["H1", "M5", "M15", "W1"] },
      { id: "range_b", tfs: [] },
      { id: "trend_a", name: "Duplicate" },
      { id: "bad id!", name: "Bad" },
      { name: "No id" },
    ],
  };
  it("reads a JSON text part, structuredContent or the object itself", () => {
    const text = { content: [{ type: "text", text: JSON.stringify(list) }] };
    const sc = { content: [{ type: "text", text: "notice" }], structuredContent: list };
    for (const r of [text, sc, list]) {
      expect(parseStrategies(r)).toEqual([
        { id: "trend_a", name: "Trend A", tfs: ["M5", "M15", "H1"] },
        { id: "range_b", name: "range_b", tfs: [] },
      ]);
    }
    expect(parseStrategies(null)).toEqual([]);
    expect(parseStrategies({ content: [{ type: "text", text: "not json" }] })).toEqual([]);
  });
  it("limits timeframes to the strategy's, all when it names none", () => {
    expect(allowedTimeframes({ id: "a", name: "a", tfs: ["M5", "H1"] })).toEqual(["M5", "H1"]);
    expect(allowedTimeframes({ id: "b", name: "b", tfs: [] })).toHaveLength(6);
    expect(allowedTimeframes(null)).toEqual([]);
    expect(keepTimeframe(["M5", "H1"], "H1")).toBe("H1");
    expect(keepTimeframe(["M5", "M15"], "D1")).toBe("M15");
    expect(keepTimeframe(["H4", "D1"], "M1")).toBe("H4");
  });
});

describe("partner session body", () => {
  it("sends kind partner with strategyId only", () => {
    expect(sessionBody(FORM)).toEqual({
      body: {
        kind: "partner",
        name: "Partner gold",
        symbol: "XAUUSD",
        timeframe: "M15",
        level: "A2",
        config: { riskPct: 0.5, maxPositions: 2, stopPct: 1, strategyId: "trend_a" },
      },
    });
  });
  it("names a missing strategy or a timeframe the strategy does not serve", () => {
    expect(sessionBody({ ...FORM, strategyId: "" })).toEqual({ problem: "strategy" });
    expect(sessionBody({ ...FORM, timeframe: "H1" })).toEqual({ problem: "timeframe" });
    expect("body" in sessionBody({ ...FORM, timeframe: "H1", partnerTfs: [] })).toBe(true);
  });
  it("uses the partner's mandate, not a bot's", () => {
    const m = (id: string, decider: string): Mandate => ({
      id,
      decider,
      symbols: ["XAUUSD"],
      maxRiskPct: 1,
      maxOpen: 2,
      dailyLossPct: null,
      pauseDrawdownPct: null,
      endsAt: 9,
    });
    const both = [m("m1", "bot:Gold"), m("m2", "acme")];
    expect(mandateFor(both, "xauusd", true)?.id).toBe("m2");
    expect(mandateFor(both, "xauusd")?.id).toBe("m1");
    expect(mandateFor([m("m1", "bot:Gold")], "XAUUSD", true)).toBeNull();
    const caps = { maxRiskPct: 1, maxOpen: 3, dailyLossPct: 3, pauseDrawdownPct: 10 };
    const seed = { name: "x", symbol: "XAUUSD", riskPct: "0.5", maxPositions: "2" };
    expect(termsFromSession({ ...seed, partner: true }, caps, 0).decider).toBe("acme");
  });
  it("words the partner refusals", () => {
    const err = (code: string, status: number, body = {}) =>
      refusal(new AccountError(code, status, body));
    expect(err("partner_sharing_off", 409)).toEqual({
      key: "auto.partner.err.sharing",
      sharing: true,
    });
    expect(err("unknown_strategy", 422).key).toBe("auto.partner.err.unknown");
    expect(err("strategy_timeframe", 422, { allowed: ["M5", "M15"] })).toEqual({
      key: "auto.partner.err.timeframe",
      vars: { tfs: "M5, M15" },
    });
    expect(err("partner_signals", 422, { message: "no symbol" })).toEqual({
      key: "auto.partner.err.signals",
      detail: "no symbol",
    });
    expect(err("partner_unavailable", 502).key).toBe("auto.partner.err.unavailable");
    expect(err("partner_unavailable", 503).key).toBe("auto.partner.err.unavailable");
  });
});

describe("partner settings from /api/config", () => {
  const answer = (body: unknown, ok = true) =>
    (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

  it("reads a well-formed partner and falls back to none", async () => {
    expect(await loadPartner(answer({ partner: { id: "acme", name: "Acme" } }))).toEqual({
      id: "acme",
      name: "Acme",
    });
    expect(partnerTool("get_signals")).toBe("acme_get_signals");
    expect(await loadPartner(answer({ partner: { id: "Bad Id", name: "X" } }))).toBeNull();
    expect(await loadPartner(answer({}, false))).toBeNull();
    expect(partnerName()).toBe("Partner");
    setPartner({ id: "acme", name: "Acme" });
  });

  it("maps the order source to and from the wire", () => {
    expect(wireSource("partner")).toBe("acme");
    expect(wireSource("me")).toBe("me");
    expect(sourceOf("acme")).toBe("partner");
    expect(sourceOf("bot")).toBe("bot");
  });
});

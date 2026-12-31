import { describe, expect, it } from "vitest";
import {
  GATE_KEYS,
  checkDraft,
  checkProtect,
  describeLine,
  marketEntry,
  referencePrice,
} from "./gate";
import { DEFAULT_RULES, type Draft, type Position, type Quote } from "./types";

const q = (bid: number | null, ask: number | null, last: number | null = null): Quote => ({
  bid,
  ask,
  last,
  at: 0,
});
const buy = (over: Partial<Draft> = {}): Draft => ({
  symbol: "XAUUSD",
  side: "BUY",
  type: "market",
  lots: 0.1,
  sl: 1995,
  tp: 2010,
  source: "me",
  ...over,
});
const ctx = (over = {}) => ({
  rules: { ...DEFAULT_RULES },
  equity: 10_000,
  dayStartEquity: 10_000,
  open: [] as Position[],
  quote: q(1999.5, 2000),
  ...over,
});
const lineOf = (r: ReturnType<typeof checkDraft>, key: string) =>
  r.lines.find((l) => l.key === key)!;
const pos = (id: number): Position => ({
  id,
  symbol: "XAUUSD",
  side: "BUY",
  lots: 0.1,
  entry: 2000,
  sl: 1990,
  tp: null,
  source: "me",
  openedAt: 0,
  basis: "quote",
});

describe("checkDraft", () => {
  it("passes a sound draft with every line in order", () => {
    const r = checkDraft(buy(), ctx());
    expect(r.ok).toBe(true);
    expect(r.lines.map((l) => l.key)).toEqual(GATE_KEYS);
    expect(r.entry).toBe(2000);
    expect(r.riskAmount).toBe(50);
    expect(r.riskPct).toBe(0.5);
  });

  it("risk: fails above the cap, passes at it", () => {
    expect(lineOf(checkDraft(buy({ sl: 1990 }), ctx()), "risk").ok).toBe(true);
    const r = checkDraft(buy({ sl: 1989 }), ctx());
    expect(r.ok).toBe(false);
    expect(lineOf(r, "risk")).toMatchObject({ ok: false, reason: "overCap" });
    expect(lineOf(r, "risk").values).toMatchObject({
      riskAmount: 110,
      capAmount: 100,
      maxRiskPct: 1,
    });
  });

  it("risk: view-only symbol and no price fail", () => {
    expect(lineOf(checkDraft(buy({ symbol: "AAPL" }), ctx()), "risk").reason).toBe("viewOnly");
    expect(lineOf(checkDraft(buy(), ctx({ quote: null })), "risk").reason).toBe("noPrice");
  });

  it("stop: missing fails when required, passes when not", () => {
    const r = checkDraft(buy({ sl: undefined }), ctx());
    expect(lineOf(r, "stop")).toMatchObject({ ok: false, reason: "missing" });
    const rules = { ...DEFAULT_RULES, requireStop: false };
    const r2 = checkDraft(buy({ sl: undefined }), ctx({ rules }));
    expect(r2.ok).toBe(true);
    expect(lineOf(r2, "stop").reason).toBe("notSet");
    expect(r2.riskAmount).toBeNull();
  });

  it("stop: wrong side fails for buy and sell", () => {
    expect(lineOf(checkDraft(buy({ sl: 2001 }), ctx()), "stop").reason).toBe("wrongSide");
    const sell = buy({ side: "SELL", sl: 1990, tp: 1980 });
    expect(lineOf(checkDraft(sell, ctx()), "stop").reason).toBe("wrongSide");
    expect(checkDraft(buy({ side: "SELL", sl: 2004, tp: 1980 }), ctx()).ok).toBe(true);
  });

  it("dayLoss: blocks once today's loss reaches the limit", () => {
    expect(lineOf(checkDraft(buy(), ctx({ equity: 9_700 })), "dayLoss").ok).toBe(true);
    const r = checkDraft(buy(), ctx({ equity: 9_699 }));
    expect(lineOf(r, "dayLoss")).toMatchObject({ ok: false, reason: "reached" });
    expect(lineOf(r, "dayLoss").values).toMatchObject({ lossAmount: 301, lossPct: 3.01 });
  });

  it("lots: above zero and at most the maximum", () => {
    expect(lineOf(checkDraft(buy({ lots: 0 }), ctx()), "lots").reason).toBe("notPositive");
    const big = buy({ lots: 1.5, sl: 1999.9 });
    expect(lineOf(checkDraft(big, ctx()), "lots").reason).toBe("overMax");
    expect(lineOf(checkDraft(buy({ lots: 1, sl: 1999 }), ctx()), "lots").ok).toBe(true);
  });

  it("openCount: positions and pending orders count toward the maximum", () => {
    expect(lineOf(checkDraft(buy(), ctx({ open: [pos(1), pos(2)] })), "openCount").ok).toBe(true);
    const r = checkDraft(buy(), ctx({ open: [pos(1), pos(2)], pending: [{} as never] }));
    expect(lineOf(r, "openCount")).toMatchObject({ ok: false, reason: "atMax" });
  });

  it("target: must be on the profit side, optional", () => {
    expect(lineOf(checkDraft(buy({ tp: 1999 }), ctx()), "target").reason).toBe("wrongSide");
    expect(lineOf(checkDraft(buy({ tp: undefined }), ctx()), "target")).toMatchObject({
      ok: true,
      reason: "notSet",
    });
  });

  it("pendingPrice: limit buys below and stop buys above the price", () => {
    const limit = (price: number, side: "BUY" | "SELL" = "BUY") =>
      checkDraft(
        buy({
          type: "limit",
          price,
          side,
          sl: side === "BUY" ? price - 5 : price + 5,
          tp: undefined,
        }),
        ctx(),
      );
    expect(limit(1990).ok).toBe(true);
    expect(lineOf(limit(2010), "pendingPrice").reason).toBe("wrongSide");
    expect(limit(2010, "SELL").ok).toBe(true);
    const stop = checkDraft(buy({ type: "stop", price: 2010, sl: 2005, tp: undefined }), ctx());
    expect(stop.ok).toBe(true);
    const badStop = checkDraft(buy({ type: "stop", price: 1990, sl: 1985, tp: undefined }), ctx());
    expect(lineOf(badStop, "pendingPrice").reason).toBe("wrongSide");
    const noPrice = checkDraft(buy({ type: "limit", tp: undefined }), ctx());
    expect(lineOf(noPrice, "pendingPrice").reason).toBe("badPrice");
    expect(lineOf(checkDraft(buy(), ctx()), "pendingPrice").reason).toBe("market");
  });

  it("describes failed lines in English", () => {
    const r = checkDraft(buy({ sl: 1989 }), ctx());
    expect(describeLine(lineOf(r, "risk"))).toBe("Risk 110 exceeds 1% of equity (100)");
  });
});

describe("prices", () => {
  it("market entry: buy at ask, sell at bid, else last", () => {
    expect(marketEntry("BUY", q(1, 2))).toBe(2);
    expect(marketEntry("SELL", q(1, 2))).toBe(1);
    expect(marketEntry("BUY", q(null, null, 3))).toBe(3);
    expect(marketEntry("BUY", null)).toBeNull();
    expect(referencePrice(q(1, 2))).toBe(1.5);
  });
});

describe("checkProtect", () => {
  it("checks stop and target against the exit price only", () => {
    const rules = { ...DEFAULT_RULES };
    expect(checkProtect("BUY", { sl: 1990, tp: 2010 }, 2000, rules).ok).toBe(true);
    expect(checkProtect("BUY", { sl: 2001, tp: null }, 2000, rules).ok).toBe(false);
    expect(checkProtect("BUY", { sl: null, tp: null }, 2000, rules).lines[0]!.reason).toBe(
      "missing",
    );
  });
});

describe("free of the money rules", () => {
  it("lets the person's own order through without a stop, and says which rules it passed over", () => {
    const over = { rules: { ...DEFAULT_RULES, maxOpen: 1 }, open: [pos(1)], free: true };
    const r = checkDraft(buy({ sl: undefined, lots: 500 }), ctx(over));
    expect(r.ok).toBe(true);
    expect(r.lines.filter((l) => l.reason === "free").length).toBeGreaterThan(1);
  });

  it("still refuses a stop on the wrong side", () => {
    expect(checkDraft(buy({ sl: 2005 }), ctx({ free: true })).ok).toBe(false);
  });

  it("never frees the assistant or a bot", () => {
    for (const source of ["assistant", "bot"] as const)
      expect(checkDraft(buy({ sl: undefined, source }), ctx({ free: true })).ok).toBe(false);
  });
});

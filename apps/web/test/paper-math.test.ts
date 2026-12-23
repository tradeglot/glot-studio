import { checkDraft, DEFAULT_RULES, type Draft } from "@glot-studio/paper";
import { describe, expect, it } from "vitest";
import {
  fmtDistance,
  fmtLots,
  fmtMoney,
  fmtPrice,
  lotsForRisk,
  moneyAt,
  paperSymbolOf,
  parseNum,
  riskPctFor,
  roundLots,
  throttle,
} from "../src/trader/paper-math";
import { rulesFromId } from "../src/trader/paper-session";
import { firstFailure, gateLineText, shownInBox } from "../src/ui/ticket/gate-box";

describe("paper symbols and numbers", () => {
  it("names paper symbols from live market queries", () => {
    expect(paperSymbolOf("BTCUSDT")).toBe("BTCUSDT");
    expect(paperSymbolOf("TG:CR:BTCUSDT")).toBe("BTCUSDT");
    expect(paperSymbolOf("TG:FX:EURUSD")).toBe("EURUSD");
    expect(paperSymbolOf("xbt/usd")).toBe("XBTUSD");
    expect(paperSymbolOf("BTCUSD", "kraken")).toBe("BTCUSD.KRAKEN");
    expect(paperSymbolOf("TG:CR:BTCUSD", "tradeglot")).toBe("BTCUSD");
  });

  it("reads typed numbers with separators and the minus sign", () => {
    expect(parseNum("4,116.40")).toBe(4116.4);
    expect(parseNum(" 0.02 ")).toBe(0.02);
    expect(parseNum("\u221220.8")).toBe(-20.8);
    expect(parseNum(".5")).toBe(0.5);
    expect(parseNum("")).toBeNull();
    expect(parseNum("1.2.3")).toBeNull();
    expect(parseNum("abc")).toBeNull();
  });

  it("rounds lots down to 0.01 and never below it", () => {
    expect(roundLots(0.029)).toBe(0.02);
    expect(roundLots(0.03)).toBe(0.03);
    expect(roundLots(0)).toBe(0.01);
  });

  it("links risk and lots through the stop distance", () => {
    // XAUUSD: 100 units per lot; 0.02 lots, 20.80 to the stop, equity 10,000 → 0.416 %.
    expect(riskPctFor(4116.8, 4096, 0.02, 100, 10_000)).toBeCloseTo(0.416, 6);
    expect(lotsForRisk(1, 4116.8, 4096, 100, 10_000)).toBe(0.04);
    expect(riskPctFor(4116.8, null, 0.02, 100, 10_000)).toBeNull();
    expect(lotsForRisk(1, 4116.8, 4116.8, 100, 10_000)).toBeNull();
    expect(lotsForRisk(null, 4116.8, 4096, 100, 10_000)).toBeNull();
  });

  it("gives money at a level with the side's sign", () => {
    expect(moneyAt("BUY", 4116.8, 4096, 0.02, 100)).toBeCloseTo(-41.6, 6);
    expect(moneyAt("SELL", 4116.8, 4096, 0.02, 100)).toBeCloseTo(41.6, 6);
    expect(moneyAt("BUY", null, 4096, 0.02, 100)).toBeNull();
  });

  it("formats in the international style", () => {
    expect(fmtPrice(4116.4, 2)).toBe("4,116.40");
    expect(fmtPrice(1.0841, 5)).toBe("1.08410");
    expect(fmtPrice(null, 2)).toBe("–");
    expect(fmtMoney(-41.6)).toBe("\u221241.60");
    expect(fmtMoney(46.4, true)).toBe("+46.40");
    expect(fmtMoney(0, true)).toBe("0.00");
    expect(fmtMoney(12345.678)).toBe("12,345.68");
    expect(fmtLots(0.5)).toBe("0.50");
    expect(fmtDistance(-20.8, 1)).toBe("\u221220.8");
    expect(fmtDistance(23.2, 1)).toBe("+23.2");
  });
});

describe("throttle", () => {
  it("runs at once, then at most once per window", () => {
    let now = 0;
    const timers: (() => void)[] = [];
    let calls = 0;
    const f = throttle(
      () => calls++,
      250,
      () => now,
      (fn) => timers.push(fn),
    );
    f();
    expect(calls).toBe(1);
    now = 100;
    f();
    f();
    expect(calls).toBe(1);
    expect(timers).toHaveLength(1);
    now = 250;
    timers.shift()!();
    expect(calls).toBe(2);
    now = 600;
    f();
    expect(calls).toBe(3);
  });
});

describe("money rules from TradeGlot ID", () => {
  it("keeps known fields of the right type only", () => {
    expect(
      rulesFromId({
        rules: {
          maxRiskPct: 0.5,
          requireStop: false,
          maxLots: 2,
          dailyLossPct: "3",
          maxOpen: 5,
          pauseDrawdownPct: 8,
        },
      }),
    ).toEqual({
      maxRiskPct: 0.5,
      requireStop: false,
      maxLots: 2,
      maxOpen: 5,
      pauseDrawdownPct: 8,
    });
    expect(rulesFromId({})).toEqual({});
    expect(rulesFromId(null)).toEqual({});
    expect(rulesFromId({ rules: { maxLots: -1 } })).toEqual({});
  });
});

describe("gate box words", () => {
  const ctx = {
    rules: DEFAULT_RULES,
    equity: 10_000,
    dayStartEquity: 10_000,
    open: [],
    quote: { bid: 4116.42, ask: 4116.82, last: null, at: 0 },
  };
  const draft: Draft = { symbol: "XAUUSD", side: "BUY", type: "market", lots: 0.02, source: "me" };

  it("says what is missing first, and the limit of each line", () => {
    const gate = checkDraft(draft, ctx);
    expect(firstFailure(gate, 2)).toBe("Money rules: the order needs a stop");
    const ok = checkDraft({ ...draft, sl: 4096 }, ctx);
    expect(firstFailure(ok, 2)).toBeNull();
    const texts = ok.lines.filter(shownInBox).map((l) => gateLineText(l, 2));
    expect(texts).toEqual([
      { text: "Risk 0.42% of equity", limit: "within 1.00%" },
      { text: "Stop set", limit: "4,096.00" },
      { text: "Today's loss 0.0%", limit: "within 3.0%" },
      { text: "Lots 0.02", limit: "within 1.00 lot" },
      { text: "Open orders 0", limit: "below 3" },
    ]);
    const peak = checkDraft({ ...draft, sl: 4096 }, { ...ctx, peakEquity: 10_500 });
    const dd = peak.lines.find((l) => l.key === "drawdown")!;
    expect(gateLineText(dd, 2)).toEqual({ text: "Drawdown 4.8%", limit: "within 8.0%" });
  });

  it("names view-only symbols and lots over the maximum", () => {
    const view = checkDraft({ ...draft, symbol: "US500", sl: 1 }, ctx);
    expect(firstFailure(view, 2)).toBe("This symbol is view only on paper");
    const big = checkDraft({ ...draft, lots: 5, sl: 4116.7 }, ctx);
    expect(firstFailure(big, 2)).toBe("Lots 5.00 above the maximum");
  });
});

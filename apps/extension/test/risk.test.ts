import { describe, expect, it } from "vitest";
import { needsQuoteUsd, sizePosition, type RiskInput, type RiskResult } from "../src/risk";

const base: RiskInput = {
  balance: 10_000,
  riskPct: 1,
  entry: 100,
  stop: 98,
  target: 106,
  pair: { base: "SOL", quote: "USDT" },
  quoteUsd: null,
};
const size = (i: Partial<RiskInput>) => sizePosition({ ...base, ...i }) as RiskResult;

describe("position size", () => {
  it("loses the accepted amount at the stop", () => {
    // 1% of 10,000 = 100 USD; 100 / 2 a coin = 50 coins; 6 up for 2 down = 3.
    expect(size({})).toMatchObject({
      side: "buy",
      budget: 100,
      units: 50,
      lots: null,
      loss: 100,
      value: 5000,
      leverage: 0.5,
      reward: 3,
    });
  });

  it("counts gold in lots of 100 ounces, rounded down", () => {
    const r = size({
      pair: { base: "XAU", quote: "USD" },
      entry: 4116.4,
      stop: 4109.4,
      target: null,
    });
    // 100 / 7 = 14.28 ounces = 0.1428 lots, down to 0.14; 14 ounces lose 98.
    expect(r.lots).toBe(0.14);
    expect(r.loss).toBeCloseTo(98, 6);
    expect(r.reward).toBeNull();
  });

  it("does not lose a step to binary fractions", () => {
    // 30 / 1 = 30 ounces = 0.30 lots exactly.
    const r = size({ riskPct: 0.3, pair: { base: "XAU", quote: "USD" }, entry: 4000, stop: 3999 });
    expect(r.lots).toBe(0.3);
  });

  it("never risks more than asked", () => {
    for (let k = 1; k <= 200; k++) {
      const r = size({ entry: 100, stop: 100 - k * 0.037, riskPct: 0.5 + k * 0.01 });
      expect(r.loss).toBeLessThanOrEqual(r.budget * (1 + 1e-9));
    }
  });

  it("takes the side from the stop", () => {
    expect(size({ stop: 102, target: 94 })).toMatchObject({ side: "sell", reward: 3 });
    expect(size({ stop: 102, target: 106 })).toMatchObject({ reward: null, targetWrongSide: true });
  });

  it("converts yen by the entry and asks for other currencies", () => {
    // 0.5 yen a dollar at 150 = 1/300 USD; 100 USD / that = 30,000 units = 0.30 lots.
    const yen = size({
      pair: { base: "USD", quote: "JPY" },
      entry: 150,
      stop: 149.5,
      target: null,
    });
    expect(yen.lots).toBe(0.3);
    const cross = { base: "EUR", quote: "GBP" };
    expect(needsQuoteUsd(cross)).toBe(true);
    expect(sizePosition({ ...base, pair: cross })).toBe("quoteUsd");
    // 0.005 GBP × 1.25 = 0.00625 USD a unit; 100 / that = 16,000 units = 0.16 lots.
    expect(size({ pair: cross, entry: 0.85, stop: 0.845, quoteUsd: 1.25 }).lots).toBe(0.16);
  });

  it("says what is missing", () => {
    expect(sizePosition({ ...base, balance: NaN })).toBe("balance");
    expect(sizePosition({ ...base, riskPct: 0 })).toBe("riskPct");
    expect(sizePosition({ ...base, stop: NaN })).toBe("stop");
    expect(sizePosition({ ...base, stop: 100 })).toBe("stopEqual");
    const gold = { base: "XAU", quote: "USD" };
    expect(sizePosition({ ...base, balance: 10, pair: gold, entry: 4000, stop: 3900 })).toBe(
      "tooSmall",
    );
  });
});

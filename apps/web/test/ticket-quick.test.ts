import { describe, expect, it } from "vitest";
import {
  atrOf,
  pendingAt,
  rewardRatio,
  riskChoices,
  stopAt,
  targetAt,
} from "../src/trader/ticket-quick";

const bar = (low: number, high: number, close: number) => ({ low, high, close });

describe("atrOf", () => {
  it("averages the true range, gaps included", () => {
    // Ranges 2 and, across the gap from 10 to 15..16, 6.
    expect(atrOf([bar(9, 11, 10), bar(9, 11, 10), bar(15, 16, 16)], 2)).toBe(4);
  });
  it("is null with too few bars or no movement", () => {
    expect(atrOf([bar(9, 11, 10)], 2)).toBeNull();
    expect(atrOf([bar(5, 5, 5), bar(5, 5, 5), bar(5, 5, 5)], 2)).toBeNull();
  });
});

describe("levels", () => {
  it("puts the stop on the loss side and the target on the profit side", () => {
    expect(stopAt("BUY", 100, 1.5, 2)).toBe(98.5);
    expect(stopAt("SELL", 100, 1.5, 2)).toBe(101.5);
    expect(targetAt("BUY", 100, 98.5, 2, 2)).toBe(103);
    expect(targetAt("SELL", 100, 101.5, 2, 2)).toBe(97);
  });
  it("refuses levels that make no sense", () => {
    expect(stopAt("BUY", 1, 2, 2)).toBeNull();
    expect(stopAt("BUY", 100, 0.001, 2)).toBeNull();
    expect(targetAt("BUY", 100, 101, 2, 2)).toBeNull();
    expect(targetAt("SELL", 100, 160, 2, 2)).toBeNull();
  });
});

describe("risk", () => {
  it("offers parts of the person's own limit, never more", () => {
    expect(riskChoices(1)).toEqual([0.25, 0.5, 1]);
    expect(riskChoices(0.02)).toEqual([0.01, 0.02]);
  });
  it("gives the reward for each unit of risk", () => {
    expect(rewardRatio(-20, 40)).toBe(2);
    expect(rewardRatio(null, 40)).toBeNull();
    expect(rewardRatio(-20, -1)).toBeNull();
  });
});

describe("pendingAt", () => {
  it("suggests a price where the order can wait, on both sides", () => {
    expect(pendingAt("BUY", "limit", 100, 2, 2)).toBe(98);
    expect(pendingAt("SELL", "limit", 100, 2, 2)).toBe(102);
    expect(pendingAt("BUY", "stop", 100, 2, 2)).toBe(102);
    expect(pendingAt("SELL", "stop", 100, 2, 2)).toBe(98);
  });
  it("falls back to 0.1% of the price without candles", () => {
    expect(pendingAt("BUY", "limit", 48_971.35, null, 2)).toBe(48_922.38);
  });
});

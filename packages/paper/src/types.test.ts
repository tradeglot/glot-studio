import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, START_BALANCE } from "./types";

describe("defaults", () => {
  it("start balance and rules match the design", () => {
    expect(START_BALANCE).toBe(10_000);
    expect(DEFAULT_RULES).toEqual({
      maxRiskPct: 1,
      requireStop: true,
      maxLots: 1,
      dailyLossPct: 3,
      maxOpen: 3,
      pauseDrawdownPct: 8,
    });
    expect(Object.isFrozen(DEFAULT_RULES)).toBe(true);
  });
});

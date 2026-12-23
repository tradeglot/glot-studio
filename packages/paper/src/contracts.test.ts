import { describe, expect, it } from "vitest";
import { unitsPerLot } from "./contracts";

describe("unitsPerLot", () => {
  it("follows the paper contract table", () => {
    expect(unitsPerLot("XAUUSD")).toBe(100);
    expect(unitsPerLot("XAGUSD")).toBe(5_000);
    expect(unitsPerLot("BTCUSDT")).toBe(1);
    expect(unitsPerLot("BTCUSD")).toBe(1);
    expect(unitsPerLot("ETHUSD")).toBe(1);
    expect(unitsPerLot("EURUSD")).toBe(100_000);
    expect(unitsPerLot("BTCUSD.KRAKEN")).toBe(1);
    expect(unitsPerLot("eurjpy")).toBe(100_000);
  });

  it("returns null for view-only symbols", () => {
    expect(unitsPerLot("AAPL")).toBeNull();
    expect(unitsPerLot("US500")).toBeNull();
  });
});

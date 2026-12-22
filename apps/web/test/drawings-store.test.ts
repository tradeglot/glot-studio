import { describe, expect, it } from "vitest";
import { drawingsKey, loadDrawings, saveDrawings } from "../src/run/drawings-store";

const memory = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe("drawings store", () => {
  it("keeps drawings per chart source and drops the measure", () => {
    const s = memory();
    const p = (time: number, price: number) => ({ time, price });
    saveDrawings(
      "live:binance:BTCUSDT",
      [
        { id: "a", kind: "trend", points: [p(1, 2), p(3, 4)], extend: true },
        { id: "m", kind: "measure", points: [p(1, 2), p(3, 4)] },
      ],
      s,
    );
    expect(loadDrawings("live:binance:BTCUSDT", s)).toEqual([
      { id: "a", kind: "trend", points: [p(1, 2), p(3, 4)], extend: true },
    ]);
    expect(loadDrawings("live:kraken:BTCUSD", s)).toEqual([]);
    saveDrawings("live:binance:BTCUSDT", [], s);
    expect(s.m.has(drawingsKey("live:binance:BTCUSDT"))).toBe(false);
  });

  it("keeps a hidden drawing hidden", () => {
    const s = memory();
    const d = { id: "h", kind: "hline" as const, points: [{ time: 1, price: 2 }], hidden: true };
    saveDrawings("data/x.csv", [d], s);
    expect(loadDrawings("data/x.csv", s)).toEqual([d]);
  });

  it("ignores broken stored data", () => {
    const s = memory();
    s.setItem(drawingsKey("data/x.csv"), "{not json");
    expect(loadDrawings("data/x.csv", s)).toEqual([]);
    expect(loadDrawings("", s)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  barTime,
  look,
  parseOffer,
  parseSignals,
  symbolFor,
  type Signal,
  type Watch,
} from "../src/signals";

const NOW = 1_798_400_000_000;
const raw = (time: number, over = {}) => ({
  id: `A:M5:${time}:BUY`,
  time,
  direction: "BUY",
  price: 3596.89,
  score: 75,
  sl: 3591.8,
  tp: [3601.98, 3607.07],
  reasons: ["Trend"],
  strategy_code: "A",
  closed: true,
  ...over,
});
const answer = (...signals: object[]) => ({ time_basis: "broker_server", delay_min: 0, signals });
const watch = (over: Partial<Watch> = {}): Watch => ({
  id: "XAUUSD|M5",
  symbol: "XAUUSD",
  label: "XAU/USD",
  timeframe: "M5",
  seen: [],
  newest: 0,
  checkedAt: NOW - 60_000,
  problem: null,
  ...over,
});
const read = (...signals: object[]): Signal[] => parseSignals(answer(...signals));

describe("parseSignals", () => {
  it("puts the newest first and leaves out what it cannot read", () => {
    const got = read(
      raw(100),
      raw(300, { ai: { score: 41 } }),
      raw(200, { price: "x" }),
      raw(400, { direction: "?" }),
    );
    expect(got.map((s) => s.time)).toEqual([300, 100]);
    expect(got[0]).toMatchObject({
      side: "BUY",
      stop: 3591.8,
      targets: [3601.98, 3607.07],
      score: 75,
      aiScore: 41,
      utc: false,
    });
  });

  it("does not take a broken answer for an empty one", () => {
    expect(read()).toEqual([]);
    expect(() => parseSignals({ error: "x" })).toThrow();
    expect(() => parseSignals(null)).toThrow();
  });
});

it("reads the pairs and timeframes on offer", () => {
  expect(
    parseOffer(
      { symbols: [{ symbol: "XAUUSD.a" }, { symbol: "<b>" }, {}] },
      { strategies: [{ tfs: ["M15", "M5"] }, { tfs: ["M5", "X9"] }] },
    ),
  ).toEqual({ symbols: ["XAUUSD.a"], timeframes: ["M5", "M15"] });
});

it("matches a pair exactly, broker endings aside", () => {
  const symbols = ["XAUUSD.a", "BTCUSD"];
  expect(symbolFor({ base: "XAU", quote: "USD" }, symbols)).toBe("XAUUSD.a");
  expect(symbolFor({ base: "BTC", quote: "USD" }, symbols)).toBe("BTCUSD");
  expect(symbolFor({ base: "BTC", quote: "USDT" }, symbols)).toBeNull();
});

describe("look", () => {
  it("only notes what is there the first time", () => {
    const r = look(watch({ seen: null, checkedAt: null }), read(raw(100)), NOW);
    expect(r.fresh).toEqual([]);
    expect(r.watch).toMatchObject({ seen: ["A:M5:100:BUY"], newest: 100, checkedAt: NOW });
  });

  it("announces a new signal once, oldest first", () => {
    const first = look(watch(), read(raw(100)), NOW);
    expect(first.fresh).toHaveLength(1);
    const second = look(first.watch, read(raw(100), raw(200), raw(300)), NOW + 60_000);
    expect(second.fresh.map((s) => s.time)).toEqual([200, 300]);
    expect(look(second.watch, read(raw(100), raw(200), raw(300)), NOW + 120_000).fresh).toEqual([]);
  });

  it("waits for the bar to close", () => {
    const open = look(watch(), read(raw(100, { closed: false })), NOW);
    expect(open.fresh).toEqual([]);
    expect(look(open.watch, read(raw(100)), NOW + 60_000).fresh).toHaveLength(1);
  });

  it("announces a second strategy on the same bar, but never an older signal", () => {
    const w = watch({ seen: ["A:M5:200:BUY"], newest: 200 });
    const r = look(w, read(raw(100), raw(200), raw(200, { id: "B:M5:200:SELL" })), NOW);
    expect(r.fresh.map((s) => s.id)).toEqual(["B:M5:200:SELL"]);
  });

  it("stays quiet about what came during a long pause", () => {
    const w = watch({ newest: 100, checkedAt: NOW - 3_600_000 });
    const r = look(w, read(raw(200)), NOW);
    expect(r.fresh).toEqual([]);
    expect(look(r.watch, read(raw(200), raw(300)), NOW + 60_000).fresh).toHaveLength(1);
  });
});

it("shows broker server time as given, not moved to this computer's zone", () => {
  expect(barTime({ time: Date.UTC(2026, 11, 28, 6, 30) / 1000, utc: false })).toBe("06:30 28/12");
});

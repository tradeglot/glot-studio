import { describe, expect, it } from "vitest";
import { ALERTS_KEY, AlertBook, crosses, dirFrom } from "../src/trader/alerts";

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const V = "live:binance:BTCUSDT";
const base = { symbol: "BTCUSDT", value: V };

describe("crosses", () => {
  it("above needs a move from below to at or over the level", () => {
    expect(crosses("above", 100, 99, 100)).toBe(true);
    expect(crosses("above", 100, 99, 101)).toBe(true);
    expect(crosses("above", 100, 100, 101)).toBe(false);
    expect(crosses("above", 100, 101, 99)).toBe(false);
  });
  it("below needs a move from above to at or under the level", () => {
    expect(crosses("below", 100, 101, 100)).toBe(true);
    expect(crosses("below", 100, 99, 98)).toBe(false);
  });
  it("dirFrom picks the side of the level", () => {
    expect(dirFrom(110, 100)).toBe("above");
    expect(dirFrom(90, 100)).toBe("below");
    expect(dirFrom(100, 100)).toBeNull();
    expect(dirFrom(100, null)).toBeNull();
  });
});

describe("AlertBook", () => {
  it("fires a one-shot alert once on the quote stream", () => {
    const book = new AlertBook(new Memory(), () => 5);
    const hits: number[] = [];
    book.onHit((_a, p) => hits.push(p));
    const a = book.add({ ...base, dir: "above", price: 100 }, 98);
    expect(typeof a).toBe("object");
    for (const p of [99, 100.5, 99, 101, 99.5, 102]) book.onQuote(V, p);
    expect(hits).toEqual([100.5]);
    expect(book.list()[0]!.active).toBe(false);
    expect(book.list()[0]!.hit).toBe(5);
    expect(book.values()).toEqual([]);
  });

  it("a repeating alert fires on every new crossing", () => {
    const book = new AlertBook(new Memory());
    const hits: number[] = [];
    book.onHit((_a, p) => hits.push(p));
    book.add({ ...base, dir: "below", price: 50, repeat: true }, 55);
    for (const p of [51, 49, 48, 52, 50, 53]) book.onQuote(V, p);
    expect(hits).toEqual([49, 50]);
    expect(book.list()[0]!.active).toBe(true);
  });

  it("the first quote without a known price only sets the starting point", () => {
    const book = new AlertBook(new Memory());
    book.add({ ...base, dir: "above", price: 100 }, null);
    expect(book.onQuote(V, 120)).toEqual([]);
    expect(book.onQuote(V, 90)).toEqual([]);
    expect(book.onQuote(V, 100)).toHaveLength(1);
  });

  it("ignores quotes of other markets", () => {
    const book = new AlertBook(new Memory());
    book.add({ ...base, dir: "above", price: 100 }, 90);
    expect(book.onQuote("live:kraken:XBT/USD", 110)).toEqual([]);
  });

  it("refuses bad prices and levels already passed", () => {
    const book = new AlertBook(new Memory());
    expect(book.add({ ...base, dir: "above", price: 0 }, 1)).toBe("price");
    expect(book.add({ ...base, dir: "above", price: 100 }, 101)).toBe("already");
    expect(book.add({ ...base, dir: "below", price: 100 }, 99)).toBe("already");
    expect(book.add({ symbol: "", value: "", dir: "below", price: 1 }, null)).toBe("symbol");
  });

  it("stores under glot.alerts.v1 and loads back; rearm and remove", () => {
    const mem = new Memory();
    const book = new AlertBook(mem);
    const a = book.add({ ...base, dir: "above", price: 100, note: " breakout " }, 90);
    if (typeof a === "string") throw new Error(a);
    expect(JSON.parse(mem.getItem(ALERTS_KEY)!)).toHaveLength(1);
    book.onQuote(V, 101);
    const again = new AlertBook(mem);
    expect(again.list()[0]).toMatchObject({ note: "breakout", active: false, price: 100 });
    again.rearm(a.id);
    expect(again.list()[0]!.active).toBe(true);
    again.remove(a.id);
    expect(new AlertBook(mem).list()).toEqual([]);
  });

  it("drops broken stored entries", () => {
    const mem = new Memory();
    mem.setItem(ALERTS_KEY, JSON.stringify([{ id: 1 }, null, "x"]));
    expect(new AlertBook(mem).list()).toEqual([]);
    mem.setItem(ALERTS_KEY, "{not json");
    expect(new AlertBook(mem).list()).toEqual([]);
  });
});

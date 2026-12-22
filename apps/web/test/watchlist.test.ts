import { describe, expect, it } from "vitest";
import type { FeedBar } from "@glot-studio/data-feed";
import {
  WATCH_LIMIT,
  addSymbol,
  changeOf,
  dayStart,
  defaultList,
  direction,
  formatPct,
  formatPrice,
  loadList,
  moveSymbol,
  removeSymbol,
  saveList,
  sparkPoints,
} from "../src/ui/watchlist-model";

const DAY = 86_400_000;
const Q = 15 * 60_000;
const bar = (time: number, open: string, close: string): FeedBar => ({
  time,
  open,
  high: close,
  low: open,
  close,
  volume: "1",
});

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("watchlist list operations", () => {
  it("adds at the end, skips duplicates and stops at the limit", () => {
    expect(addSymbol(["a"], "b")).toEqual(["a", "b"]);
    expect(addSymbol(["a", "b"], "a")).toEqual(["a", "b"]);
    expect(addSymbol(["a"], "")).toEqual(["a"]);
    const full = Array.from({ length: WATCH_LIMIT }, (_, i) => `s${i}`);
    expect(addSymbol(full, "new")).toEqual(full);
  });

  it("removes and moves rows", () => {
    expect(removeSymbol(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(removeSymbol(["a"], "zz")).toEqual(["a"]);
    expect(moveSymbol(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveSymbol(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveSymbol(["a", "b", "c"], 1, 9)).toEqual(["a", "c", "b"]);
    expect(moveSymbol(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });

  it("defaults to reference markets first, then known exchange markets", () => {
    const known = ["live:tradeglot:TG:CR:BTCUSDT", "live:binance:BTCUSDT", "live:binance:ETHUSDT"];
    expect(defaultList(known, ["live:tradeglot:TG:CR:BTCUSDT"])).toEqual(known);
    expect(defaultList(["live:binance:ETHUSDT"], [])).toEqual(["live:binance:ETHUSDT"]);
  });
});

describe("watchlist persistence", () => {
  it("round-trips the list and drops junk", () => {
    const s = memoryStorage();
    expect(loadList(s)).toBeNull();
    saveList(["live:a", "live:b"], s);
    expect(loadList(s)).toEqual(["live:a", "live:b"]);
    s.setItem("glot-studio.watchlist", JSON.stringify(["x", 3, "x", "", "y"]));
    expect(loadList(s)).toEqual(["x", "y"]);
    s.setItem("glot-studio.watchlist", "{not json");
    expect(loadList(s)).toBeNull();
    s.setItem("glot-studio.watchlist", JSON.stringify({ a: 1 }));
    expect(loadList(s)).toBeNull();
  });

  it("keeps at most the limit", () => {
    const s = memoryStorage();
    saveList(
      Array.from({ length: WATCH_LIMIT + 5 }, (_, i) => `s${i}`),
      s,
    );
    expect(loadList(s)).toHaveLength(WATCH_LIMIT);
  });
});

describe("change since the day's open", () => {
  const today = 20_000 * DAY;
  it("measures from the first bar at or after 00:00 UTC when earlier bars are loaded", () => {
    const bars = [
      bar(today - 2 * Q, "90", "95"),
      bar(today - Q, "95", "100"),
      bar(today, "100", "101"),
      bar(today + Q, "101", "102.5"),
    ];
    const c = changeOf(bars, today + Q + 1000)!;
    expect(c.basis).toBe("day");
    expect(c.base).toBe("100");
    expect(c.last).toBe("102.5");
    expect(c.pct).toBeCloseTo(2.5, 10);
    expect(c.since).toBe(today);
    expect(c.closes).toEqual([101, 102.5]);
  });

  it("falls back to the first bar loaded when the bars start after midnight", () => {
    const bars = [bar(today + Q, "200", "198"), bar(today + 2 * Q, "198", "196")];
    const c = changeOf(bars, today + 2 * Q)!;
    expect(c.basis).toBe("first");
    expect(c.base).toBe("200");
    expect(c.pct).toBeCloseTo(-2, 10);
    expect(c.since).toBe(today + Q);
  });

  it("uses the last bar's day when no bar is from today yet", () => {
    const bars = [bar(today - 2 * Q, "50", "51"), bar(today - Q, "51", "52")];
    const c = changeOf(bars, today + 5 * Q)!;
    expect(c.basis).toBe("first");
    expect(c.base).toBe("50");
  });

  it("handles no bars and a zero base", () => {
    expect(changeOf([], today)).toBeNull();
    expect(changeOf([bar(today, "0", "1")], today)!.pct).toBeNull();
    expect(dayStart(today + 123)).toBe(today);
  });
});

describe("watchlist formatting", () => {
  it("formats prices in the international format without floats", () => {
    expect(formatPrice("4116.40")).toBe("4,116.40");
    expect(formatPrice("97412.50")).toBe("97,412.50");
    expect(formatPrice("1234567.000001")).toBe("1,234,567.000001");
    expect(formatPrice("0.00001234")).toBe("0.00001234");
    expect(formatPrice("-1000")).toBe("-1,000");
    expect(formatPrice("n/a")).toBe("n/a");
    expect(formatPrice("4116.4", 2)).toBe("4,116.40");
    expect(formatPrice("98", 2)).toBe("98.00");
    expect(formatPrice("1.234567", 2)).toBe("1.234567");
  });

  it("formats change and its direction", () => {
    expect(formatPct(0.4211)).toBe("+0.42%");
    expect(formatPct(-1.18)).toBe("-1.18%");
    expect(formatPct(-0.001)).toBe("0.00%");
    expect(formatPct(1234.5)).toBe("+1,234.50%");
    expect(formatPct(null)).toBe("\u2013");
    expect(direction(0.5)).toBe("up");
    expect(direction(-0.5)).toBe("down");
    expect(direction(0.001)).toBe("flat");
    expect(direction(null)).toBe("flat");
  });

  it("draws a sparkline inside its box", () => {
    expect(sparkPoints([1], 48, 16)).toBe("");
    const pts = sparkPoints([1, 2, 3], 48, 16).split(" ");
    expect(pts).toEqual(["0.0,15.0", "24.0,8.0", "48.0,1.0"]);
    expect(sparkPoints([5, 5], 10, 10)).toBe("0.0,9.0 10.0,9.0");
  });
});

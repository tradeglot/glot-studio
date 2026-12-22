import { describe, expect, it } from "vitest";
import { LIVE_MARKETS, tradeglotMarkets } from "@glot-studio/data-feed";
import {
  fileEntry,
  filterSymbols,
  isSearchShortcut,
  linkedPick,
  marketEntry,
  moveActive,
  normalize,
} from "../src/ui/symbol-list";

const entries = [
  ...tradeglotMarkets([{ symbol: "TG:CR:BTCUSDT" }, { symbol: "TG:FX:XAUUSD" }]).map((m) =>
    marketEntry(m, "live:", "TradeGlot reference"),
  ),
  ...LIVE_MARKETS.map((m) => marketEntry(m, "live:", m.source)),
  fileEntry("data/oanda_eurusd_60.csv", "OANDA:EURUSD", "Project file"),
];
const values = (q: string) => filterSymbols(entries, q).map((e) => e.value);

describe("normalize", () => {
  it("drops case, accents and separators", () => {
    expect(normalize("BTC/USDT")).toBe("btcusdt");
    expect(normalize("Vàng")).toBe("vang");
    expect(normalize("Đô la")).toBe("dola");
  });
});

describe("marketEntry", () => {
  it("names known assets and keeps the venue symbol as an alias", () => {
    const e = marketEntry(LIVE_MARKETS[0]!, "live:", "binance");
    expect(e).toMatchObject({ value: "live:binance:BTCUSDT", symbol: "BTC/USDT", kind: "live" });
    expect(e.name).toBe("Bitcoin / Tether");
    expect(e.aliases).toContain("BTCUSDT");
  });
});

describe("filterSymbols", () => {
  it("lists everything for an empty query, in the given order", () => {
    expect(values("")).toEqual(entries.map((e) => e.value));
  });

  it("puts exact and prefix symbol matches first", () => {
    const hits = values("btcusdt");
    expect(hits[0]).toBe("live:tradeglot:TG:CR:BTCUSDT");
    expect(hits[1]).toBe("live:binance:BTCUSDT");
    expect(hits).toHaveLength(2);
    expect(values("btc")).toContain("live:kraken:BTCUSD");
    expect(values("eth")[0]).toBe("live:binance:ETHUSDT");
  });

  it("finds assets by name in English and Vietnamese, with or without accents", () => {
    expect(values("bitcoin")).toContain("live:kraken:BTCUSD");
    expect(values("vàng")).toEqual(["live:tradeglot:TG:FX:XAUUSD"]);
    expect(values("vang")).toEqual(["live:tradeglot:TG:FX:XAUUSD"]);
    expect(values("gold")).toEqual(["live:tradeglot:TG:FX:XAUUSD"]);
  });

  it("needs every word of the query to match", () => {
    expect(values("bitcoin usdt")).toEqual([
      "live:tradeglot:TG:CR:BTCUSDT",
      "live:binance:BTCUSDT",
    ]);
    expect(values("bitcoin dollar")).toEqual(["live:kraken:BTCUSD"]);
    expect(values("gold euro")).toEqual([]);
  });

  it("matches project files by symbol and path", () => {
    expect(values("eurusd")).toContain("data/oanda_eurusd_60.csv");
    expect(values("oanda")).toEqual(["data/oanda_eurusd_60.csv"]);
  });

  it("returns nothing for an unknown symbol and respects the limit", () => {
    expect(values("zzzz")).toEqual([]);
    expect(filterSymbols(entries, "", 2)).toHaveLength(2);
  });
});

describe("moveActive", () => {
  it("moves down and up with wrap-around", () => {
    expect(moveActive(-1, "ArrowDown", 3)).toBe(0);
    expect(moveActive(0, "ArrowDown", 3)).toBe(1);
    expect(moveActive(2, "ArrowDown", 3)).toBe(0);
    expect(moveActive(0, "ArrowUp", 3)).toBe(2);
    expect(moveActive(-1, "ArrowUp", 3)).toBe(2);
  });

  it("jumps with Home, End and the page keys", () => {
    expect(moveActive(1, "Home", 30)).toBe(0);
    expect(moveActive(1, "End", 30)).toBe(29);
    expect(moveActive(25, "PageDown", 30)).toBe(29);
    expect(moveActive(5, "PageUp", 30)).toBe(0);
  });

  it("ignores other keys and empty lists", () => {
    expect(moveActive(1, "a", 3)).toBeUndefined();
    expect(moveActive(1, "ArrowDown", 0)).toBe(-1);
  });
});

describe("isSearchShortcut", () => {
  const key = (
    k: string,
    mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>>,
  ) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  });
  it("is Ctrl+K or Cmd+K only", () => {
    expect(isSearchShortcut(key("k", { ctrlKey: true }))).toBe(true);
    expect(isSearchShortcut(key("K", { metaKey: true }))).toBe(true);
    expect(isSearchShortcut(key("k", {}))).toBe(false);
    expect(isSearchShortcut(key("k", { ctrlKey: true, shiftKey: true }))).toBe(false);
  });
});

describe("a market in the address", () => {
  it("becomes a data picker value and a timeframe", () => {
    expect(linkedPick("?market=tradeglot%3ATG%3AFX%3AXAUUSD&tf=M15", "live:")).toEqual({
      data: "live:tradeglot:TG:FX:XAUUSD",
      timeframe: "M15",
    });
    expect(linkedPick("?market=binance:BTCUSDT&tf=W1", "live:")?.timeframe).toBeNull();
    expect(linkedPick("?engine=mock", "live:")).toBeNull();
  });
});

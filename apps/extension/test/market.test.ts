import { describe, expect, it } from "vitest";
import { clock, num, typed } from "../src/format";
import { marketFor, mismatch, studioLink, typedPair, type Catalog } from "../src/market";
import { readPage } from "../src/sites";

const catalog: Catalog = {
  reference: new Set(["TG:FX:XAUUSD"]),
  studio: new Set(["BTCUSDT", "ETHUSDT"]),
};

describe("price source", () => {
  const of = (base: string, quote: string) => marketFor({ base, quote }, catalog);

  it("uses the reference price where it exists, else Binance", () => {
    expect(of("XAU", "USD")).toMatchObject({ source: "tradeglot", query: "TG:FX:XAUUSD" });
    expect(of("DOGE", "USDT")).toMatchObject({ source: "binance", query: "DOGEUSDT" });
  });

  it("shows known coins in USD from the USDT market, and says so", () => {
    const m = of("BTC", "USD")!;
    expect(m).toMatchObject({ query: "BTCUSDT", label: "BTC/USDT" });
    const page = readPage("https://www.tradingview.com/chart/?symbol=COINBASE:BTCUSD", "")!.market!;
    expect(mismatch(page, m)).toBe("quote");
  });

  it("never guesses for shares, indexes and pairs without a source", () => {
    expect(of("AAPL", "")).toBeNull();
    expect(of("SPX", "USD")).toBeNull();
    expect(of("EUR", "USD")).toBeNull();
  });

  it("links to the Studio only for pairs the Studio has", () => {
    expect(studioLink(of("BTC", "USDT")!, "H4", catalog)).toBe(
      "https://studio-preview.tradeglot.com/?market=binance%3ABTCUSDT&tf=H4",
    );
    expect(studioLink(of("DOGE", "USDT")!, "H4", catalog)).toBeNull();
    expect(studioLink(of("XAU", "USD")!, "M15", catalog)).toContain("tradeglot%3ATG%3AFX%3AXAUUSD");
  });
});

describe("typed text", () => {
  it("understands pairs", () => {
    expect(typedPair("btc")).toEqual({ base: "BTC", quote: "USDT" });
    expect(typedPair("eth/usdc")).toEqual({ base: "ETH", quote: "USDC" });
    expect(typedPair("xauusd")).toEqual({ base: "XAU", quote: "USD" });
    expect(typedPair("gold")).toEqual({ base: "XAU", quote: "USD" });
    expect(typedPair("<b>")).toBeNull();
  });

  it("understands numbers with either decimal mark", () => {
    expect(typed("4,116.40")).toBe(4116.4);
    expect(typed("10,000")).toBe(10000);
    expect(typed("0,123")).toBe(0.123);
    expect(typed("1,5")).toBe(1.5);
    expect(typed("")).toBeNaN();
    expect(typed("12x")).toBeNaN();
  });

  it("writes numbers the international way", () => {
    expect(num(4116.4, 2)).toBe("4,116.40");
    expect(num(-0.5, 2)).toBe("\u22120.50");
    expect(clock(3_729_000)).toBe("1:02:09");
    expect(clock(271_000)).toBe("04:31");
  });
});

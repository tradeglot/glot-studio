import { describe, expect, it } from "vitest";
import { readPage } from "../src/sites";
import { parsePrice, titlePrice } from "../src/title";

const read = (url: string, title = "") => readPage(url, title)?.market ?? null;

describe("page prices", () => {
  it("reads either decimal mark and grouped thousands", () => {
    expect(parsePrice("97,250.10")).toBe(97250.1);
    expect(parsePrice(["97.250", "10"].join(","))).toBe(97250.1);
    expect(parsePrice("97,250")).toBe(97250);
    expect(parsePrice("0,5231")).toBe(0.5231);
    expect(parsePrice("97\u202f250.1")).toBe(97250.1);
    expect(parsePrice("abc")).toBeNull();
  });

  it("reads real page titles", () => {
    expect(titlePrice("SOLUSDT 57.38 ▼ −1.12% Unnamed")).toBe(57.38);
    expect(titlePrice("57.29 Trade SOL/USDT Spot | Check Solana Stock Price on Binance")).toBe(
      57.29,
    );
    expect(titlePrice("Trade BTC with 100 coins")).toBeNull();
    expect(titlePrice("TradingView")).toBeNull();
  });
});

describe("TradingView", () => {
  // The address and title a real chart page had on 2026-12-22.
  const real = "https://www.tradingview.com/chart/Rk2d2RP4/?symbol=BINANCE%3ASOLUSDT&interval=60";

  it("reads pair, timeframe and price", () => {
    expect(read(real, "SOLUSDT 57.38 ▼ −1.12% Unnamed")).toEqual({
      base: "SOL",
      quote: "USDT",
      label: "SOL/USDT",
      perp: false,
      timeframe: "H1",
      price: 57.38,
    });
  });

  it("believes the title when the chart moved on and the address did not", () => {
    expect(read(real, "EURUSD 1.0831 ▲ +0.1% Unnamed")).toMatchObject({ label: "EUR/USD" });
  });

  it("knows perpetuals, spot gold and shares", () => {
    const at = (s: string) => read(`https://www.tradingview.com/chart/?symbol=${s}`);
    expect(at("BYBIT:BTCUSDT.P")).toMatchObject({ label: "BTC/USDT", perp: true });
    const short = "https://www.tradingview.com/chart/?symbol=BYBIT:BTCUSDT.P";
    expect(read(short, "BTCUSDT 97,250.1 ▲ +1%")).toMatchObject({ perp: true });
    expect(at("OANDA:XAUUSD")).toMatchObject({ base: "XAU", quote: "USD" });
    expect(at("TVC:GOLD")).toMatchObject({ base: "XAU", quote: "USD" });
    expect(at("NYSE:GOLD")).toMatchObject({ base: "GOLD", quote: "" });
    expect(at("NASDAQ:AAPL")).toMatchObject({ label: "AAPL" });
  });

  it("reads symbol pages and language addresses, and nothing on other pages", () => {
    expect(read("https://vn.tradingview.com/symbols/BTCUSDT/?exchange=BINANCE")).toMatchObject({
      label: "BTC/USDT",
    });
    expect(read("https://www.tradingview.com/symbols/NASDAQ-AAPL/")).toMatchObject({
      base: "AAPL",
    });
    expect(read("https://www.tradingview.com/ideas/")).toBeNull();
    expect(read("https://www.tradingview.com/chart/")).toBeNull();
  });
});

describe("exchanges", () => {
  it.each([
    ["https://www.binance.com/en/trade/SOL_USDT?type=spot", "SOL/USDT", false],
    ["https://www.binance.com/vi/futures/BTCUSDT", "BTC/USDT", true],
    ["https://www.bybit.com/en/trade/spot/BTC/USDT", "BTC/USDT", false],
    ["https://www.bybit.com/trade/usdt/ETHUSDT", "ETH/USDT", true],
    ["https://www.okx.com/trade-spot/eth-usdt", "ETH/USDT", false],
    ["https://www.okx.com/vi/trade-swap/btc-usdt-swap", "BTC/USDT", true],
  ])("%s", (url, label, perp) => {
    expect(read(url)).toMatchObject({ label, perp });
  });

  it("finds no pair on account pages, look-alike hosts and browser pages", () => {
    expect(read("https://www.binance.com/en/my/wallet/account/overview")).toBeNull();
    expect(readPage("https://www.binance.com.evil.example/trade/BTC_USDT", "")).toMatchObject({
      site: null,
      market: null,
    });
    expect(readPage("chrome://extensions", "")).toBeNull();
    expect(read("https://www.tradingview.com/symbols/%E0%A4%A/")).toBeNull();
  });
});

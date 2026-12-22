import { describe, expect, it } from "vitest";
import { symbolFromFile } from "../src/run/symbols";

describe("symbolFromFile", () => {
  it("reads exchange and ticker from TradingView export names", () => {
    expect(symbolFromFile("data/tvc_dxy_60.csv")).toBe("TVC:DXY");
    expect(symbolFromFile("data/oanda_xauusd_1d.csv")).toBe("OANDA:XAUUSD");
    expect(symbolFromFile("data/binance_btcusdt_60_2.csv")).toBe("BINANCE:BTCUSDT");
  });

  it("keeps a bare ticker", () => {
    expect(symbolFromFile("data/dxy.csv")).toBe("DXY");
  });

  it("drops MetaTrader 5 timeframe and date parts", () => {
    expect(symbolFromFile("data/xauusd_m15_202401020000_202412312300.csv")).toBe("XAUUSD");
    expect(symbolFromFile("data/eurusd_h1.csv")).toBe("EURUSD");
  });
});

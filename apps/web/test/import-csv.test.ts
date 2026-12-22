import { describe, expect, it } from "vitest";
import { dataName, normalizeBars, toMillis } from "../src/workspace/import-csv";

describe("normalizeBars", () => {
  it("reads a TradingView export with Unix seconds", () => {
    const r = normalizeBars(
      "time,open,high,low,close,Volume\n1704067200,1,2,0.5,1.5,10\n1704070800,1.5,2,1,1.8,12\n",
    );
    expect(r.bars).toBe(2);
    expect(r.csv.split("\n")[1]).toBe("1704067200000,1,2,0.5,1.5,10");
  });

  it("reads a MetaTrader 5 export with date and time columns", () => {
    const r = normalizeBars(
      "<DATE>\t<TIME>\t<OPEN>\t<HIGH>\t<LOW>\t<CLOSE>\t<TICKVOL>\n2024.01.02\t13:00:00\t1.1\t1.2\t1.0\t1.15\t50\n",
    );
    expect(r.csv.split("\n")[1]).toBe(`${Date.UTC(2024, 0, 2, 13)},1.1,1.2,1,1.15,50`);
  });

  it("reads ISO times with an offset and drops duplicate rows", () => {
    const r = normalizeBars(
      "time,open,high,low,close\n2024-01-02T00:00:00+07:00,1,1,1,1\n2024-01-02T00:00:00+07:00,1,1,1,1\n",
    );
    expect(r.bars).toBe(1);
    expect(toMillis("2024-01-02T00:00:00+07:00")).toBe(Date.UTC(2024, 0, 1, 17));
  });

  it("explains a file it cannot read", () => {
    expect(() => normalizeBars("a,b\n1,2")).toThrow(/missing column/);
  });

  it("names data files under data/", () => {
    expect(dataName("BINANCE_BTCUSDT, 60.csv", [])).toBe("data/binance_btcusdt_60.csv");
  });
});

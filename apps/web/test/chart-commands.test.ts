import { describe, expect, it } from "vitest";
import { barsFromCsv } from "@glot-studio/chart";
import { candleRows, hasVolume, plotValues } from "../src/run/candle-table";
import {
  parsePrice,
  parseTime,
  readCommands,
  type CommandContext,
} from "../src/run/chart-commands";

const ctx: CommandContext = {
  live: true,
  drawings: 1,
  symbols: [
    {
      value: "live:binance:BTCUSDT",
      symbol: "BTC/USDT",
      name: "Bitcoin / Tether",
      source: "Binance",
      kind: "live",
      aliases: ["bitcoin"],
    },
  ],
  studies: [
    { path: "src/ema.glot", title: "EMA cross", shown: true },
    { path: "src/rsi.glot", title: "RSI", shown: false },
  ],
};
const first = (q: string, c = ctx) => readCommands(q, c)[0];
const ids = (q: string, c = ctx) => readCommands(q, c).map((x) => x.id);

describe("chart commands", () => {
  it("reads prices in the international format only", () => {
    expect(parsePrice("4,116.40")).toBe(4116.4);
    expect(parsePrice("98420.5")).toBe(98420.5);
    for (const bad of ["41,16", "0", "-5", "12a", ""]) expect(parsePrice(bad)).toBeNull();
  });

  it("reads dates in UTC and refuses days that do not exist", () => {
    expect(parseTime("2026-12-01 14:30")).toBe(Date.UTC(2026, 11, 1, 14, 30));
    expect(parseTime("2026-12-01")).toBe(Date.UTC(2026, 11, 1));
    for (const bad of ["2026-02-30", "2026-13-01", "2026-12-01 25:00", "1/12/2026"])
      expect(parseTime(bad)).toBeNull();
  });

  it("finds timeframes, levels, dates and symbols", () => {
    expect(first("/5m")).toEqual({ id: "timeframe", tf: "M5" });
    expect(first("khung h4")).toEqual({ id: "timeframe", tf: "H4" });
    expect(first("line 4,116.40")).toEqual({ id: "level", price: 4116.4 });
    expect(first("đường ngang 90")?.id).not.toBe("ask");
    expect(first("go 2026-12-01")).toEqual({ id: "goto", time: Date.UTC(2026, 11, 1) });
    expect(first("b")).toMatchObject({ id: "symbol" });
    expect(first("bitcoin")).toMatchObject({ id: "symbol" });
    expect(ids("5m", { ...ctx, live: false })).not.toContain("timeframe");
  });

  it("finds tools and panels in English and Vietnamese", () => {
    expect(first("trend")).toEqual({ id: "tool", kind: "trend" });
    expect(first("xu huong")).toEqual({ id: "tool", kind: "trend" });
    expect(first("đối tượng")).toEqual({ id: "side", tab: "objects" });
    expect(first("số liệu")).toEqual({ id: "side", tab: "data" });
  });

  it("adds a file that is off the chart; removes and hides one that is on it", () => {
    expect(first("rsi")).toMatchObject({ id: "addStudy", path: "src/rsi.glot" });
    expect(first("remove ema")).toMatchObject({ id: "removeStudy", path: "src/ema.glot" });
    expect(first("ẩn ema")).toMatchObject({ id: "toggleStudy", path: "src/ema.glot" });
    expect(ids("remove rsi")).not.toContain("removeStudy");
  });

  it("offers drawing visibility only with drawings, and the assistant last", () => {
    expect(ids("")).toContain("hideDrawings");
    expect(ids("", { ...ctx, drawings: 0 })).not.toContain("hideDrawings");
    expect(ids("why did it fall").at(-1)).toBe("ask");
    expect(readCommands("? why", ctx)).toEqual([{ id: "ask", text: "why" }]);
    expect(readCommands("?", ctx)).toEqual([]);
  });

  it("has no command that trades", () => {
    for (const q of ["buy 1 btc", "sell", "close all", "mua 0.1"])
      for (const id of ids(q)) expect(["ask", "symbol"]).toContain(id);
  });
});

describe("candle table", () => {
  const csv = "time,open,high,low,close,volume\n0,100,110,90,100,1500\n60000,100,111,95,98.5,20";
  const bars = barsFromCsv(csv);

  it("lists the newest candle first with its change", () => {
    const [last, before] = candleRows(bars, 10);
    expect(last).toMatchObject({
      bar: 1,
      time: "1970-01-01 00:01",
      close: "98.5",
      change: "−1.50%",
      direction: "down",
      volume: "20",
    });
    expect(before).toMatchObject({ change: "—", direction: "flat", volume: "1,500" });
    expect(candleRows(bars, 1)).toHaveLength(1);
  });

  it("knows when a source has no volume", () => {
    expect(hasVolume(bars)).toBe(true);
    expect(hasVolume(bars.map((b) => ({ ...b, volume: 0 })))).toBe(false);
    expect(hasVolume(barsFromCsv("time,open,high,low,close\n0,1,2,1,2"))).toBe(false);
  });

  it("shows plots on a bar, hidden ones too", () => {
    const series = [
      { name: "fast", values: [1, 2.5], overlay: true },
      { name: "aux", values: [null, null], overlay: true, hidden: true },
    ];
    expect(plotValues({ bars, series, trades: [] }, 1)).toEqual([
      { name: "fast", value: "2.50" },
      { name: "aux", value: "—" },
    ]);
  });
});

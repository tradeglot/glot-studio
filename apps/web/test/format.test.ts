import { describe, expect, it } from "vitest";
import { glotName, pineTitle } from "../src/convert/service";
import { tradesCsv } from "../src/backtest/export";
import {
  formatDecimal,
  formatPct,
  formatPrice,
  formatSignedMoney,
  formatTime,
} from "../src/backtest/format";

describe("formats", () => {
  it("uses the international number format with U+2212 for minus", () => {
    expect(formatDecimal("4116.4")).toBe("4,116.40");
    expect(formatDecimal("-1234567.891", 2)).toBe("−1,234,567.891");
    expect(formatPrice("0.00012")).toBe("0.00012");
  });

  it("pairs direction with a sign and an arrow", () => {
    expect(formatSignedMoney("649.35", "USD")).toBe("+649.35 USD ▲");
    expect(formatSignedMoney("-259.74", "USD")).toBe("−259.74 USD ▼");
    expect(formatSignedMoney("0.00", "USD")).toBe("0.00 USD");
  });

  it("shows percentages, missing values and UTC times", () => {
    expect(formatPct(0.1304)).toBe("13.0%");
    expect(formatPct(null)).toBe("—");
    expect(formatTime(Date.UTC(2024, 0, 3, 14))).toBe("2024-01-03 14:00 UTC");
  });

  it("quotes CSV cells that need it", () => {
    const csv = tradesCsv([
      {
        id: "L",
        symbol: "X",
        side: "buy",
        qty: "1",
        entry_price: "1",
        exit_price: "2",
        entry_time: 0,
        exit_time: 1,
        pnl: { amount: "1.00", currency: "USD" },
        pnl_r: null,
        commission: { amount: "0", currency: "USD" },
        bars_held: 1,
        exit_cause: "manual",
        reason: 'a,"b"',
      },
    ]);
    expect(csv.split("\n")[1]).toContain('"a,""b"""');
  });
});

describe("glotName", () => {
  it("names converted files under src/ without clashes", () => {
    expect(glotName("My Script.pine", [])).toBe("src/my_script.glot");
    expect(glotName("HXAI Elite 9.8 - Kèo Gọn Gàng & Chống Đè Nhau (SL 10G)", [])).toBe(
      "src/hxai_elite_9_8_-_keo_gon_gang_chong_de.glot",
    );
    expect(glotName("Demo", ["src/demo.glot"])).toBe("src/demo_2.glot");
    expect(glotName("***", [])).toBe("src/converted.glot");
    expect(pineTitle('//@version=5\nindicator("RSI Pro", overlay=true)')).toBe("RSI Pro");
  });
});

describe("pineTitle", () => {
  it("reads a positional or named title", () => {
    expect(pineTitle('indicator(title="Relative Strength Index", shorttitle="RSI")')).toBe(
      "Relative Strength Index",
    );
    expect(pineTitle('strategy("MA Cross", overlay=true)')).toBe("MA Cross");
    expect(pineTitle("plot(close)")).toBeNull();
  });
});

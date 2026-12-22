import { describe, expect, it } from "vitest";
import { sessionBody } from "../src/trader/auto-sessions";
import { parseCommand } from "../src/trader/command";
import { BUILT_IN } from "../src/trader/lexicon";
import { planWatch, watchForm } from "../src/trader/watch";

const read = (x: string) => parseCommand(x, BUILT_IN);

describe("watch commands", () => {
  it("reads background watch requests in Vietnamese and English", () => {
    expect(read("canh vàng, có điểm vào thì báo")).toEqual({
      kind: "watch",
      symbol: "XAUUSD",
      tf: null,
    });
    expect(read("theo dõi bít khung 15 phút")).toEqual({
      kind: "watch",
      symbol: "BTCUSDT",
      tf: "M15",
    });
    expect(read("báo anh khi có tín hiệu vàng")).toMatchObject({ kind: "watch", symbol: "XAUUSD" });
    expect(read("watch gold and tell me when there is an entry")).toMatchObject({ kind: "watch" });
    expect(read("cảnh báo khi vàng lên 4100")?.kind).not.toBe("watch");
  });
});

describe("planWatch and watchForm", () => {
  const strategies = [
    { id: "sc-h1", name: "Trend H1", tfs: ["H1" as const] },
    { id: "sc-m15", name: "Scalp M15", tfs: ["M5" as const, "M15" as const] },
  ];

  it("picks a partner strategy that serves the timeframe, else the first, else the rule", () => {
    expect(planWatch("XAUUSD", "M15", strategies)).toMatchObject({
      strategyId: "sc-m15",
      tf: "M15",
    });
    expect(planWatch("XAUUSD", "D1", strategies)).toMatchObject({ strategyId: "sc-h1", tf: "H1" });
    expect(planWatch("XAUUSD", "M15", null)).toEqual({
      symbol: "XAUUSD",
      tf: "M15",
      strategyId: null,
      strategyName: null,
    });
  });

  it("builds an A2 session ID accepts: proposals only, a stop, risk within 5%", () => {
    const partner = sessionBody(watchForm(planWatch("XAUUSD", "M15", strategies), 1));
    expect(partner).toMatchObject({
      body: {
        kind: "partner",
        level: "A2",
        timeframe: "M15",
        config: { strategyId: "sc-m15", stopPct: 0.5, riskPct: 1 },
      },
    });
    const rule = sessionBody(watchForm(planWatch("BTCUSDT", "H1", null), 9));
    expect(rule).toMatchObject({
      body: {
        kind: "glot",
        level: "A2",
        config: { rule: { type: "ma_cross", fast: 9, slow: 21 }, riskPct: 5 },
      },
    });
  });
});

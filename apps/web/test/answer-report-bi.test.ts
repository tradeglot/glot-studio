import { describe, expect, it } from "vitest";
import { reportOf } from "../src/trader/answer-report";

// A playbook report as the hub's report-view.mjs builds it (trimmed).
const BI = {
  kind: "report",
  layout: "pair",
  title: "Phân tích thị trường XAUUSD · H4",
  subtitle: "2026-12-20 10:00 UTC",
  blocks: [
    {
      type: "gauge",
      title: "Thiên hướng",
      score: 160,
      verdict: "Tăng mạnh",
      tone: "up",
      note: "3/3",
      parts: [{ label: "RSI", score: 20 }],
    },
    {
      type: "chart",
      symbol: "XAUUSD",
      timeframe: "H4",
      levels: [],
      candles: Array.from({ length: 30 }, (_, i) => [i * 1000, 10 + i, 11 + i, 9 + i, 10.5 + i]),
      lines: [],
      channel: { bars: 20, mid: [20, 39], width: 2, fit: 0.9 },
      plan: { side: "BUY", entry_zone: [37, 38], sl: 35, tp: [42, 45] },
      ahead: 99,
      path: [
        [0, 39],
        [4, 37.5],
        [14, 42],
        ["x", 1],
      ],
    },
    {
      type: "plan",
      title: "Phương án",
      side: "BUY",
      side_label: "Mua khi giá hồi",
      tone: "up",
      rr: "1 : 1.8",
      rows: [{ label: "SL", value: "35", tone: "down" }],
      note: "Không phải lời khuyên.",
    },
    {
      type: "mtf",
      title: "Đa khung",
      columns: ["Khung"],
      rows: [{ tf: "H4", trend: "Tăng", tone: "up", score: 60, rsi: 61, structure: "HH + HL" }],
    },
    {
      type: "scenarios",
      title: "Kịch bản",
      items: [{ title: "Tăng", tone: "up", when: "Trên 40", target: "Mục tiêu 45" }],
    },
    {
      type: "tiles",
      title: "Tổng quan",
      items: [
        {
          symbol: "BTCUSDT",
          price: "96,000",
          change: "+1%",
          tone: "sideways",
          spark: [1, 2, "x", 3],
        },
      ],
    },
    { type: "plan", side: "HOLD", rows: [] },
  ],
};

describe("answer report BI blocks", () => {
  it("parses the playbook blocks and the chart drawings, bounded", () => {
    const r = reportOf(BI)!;
    expect(r.layout).toBe("pair");
    expect(r.blocks.map((b) => b.type)).toEqual([
      "gauge",
      "chart",
      "plan",
      "mtf",
      "scenarios",
      "tiles",
      "plan",
    ]);
    const g = r.blocks[0]!;
    expect(g.type === "gauge" && g.score).toBe(100);
    const c = r.blocks[1]!;
    if (c.type !== "chart") throw new Error("chart");
    expect(c.extras.ahead).toBe(40);
    expect(c.extras.plan?.side).toBe("BUY");
    expect(c.extras.channel?.mid).toEqual([20, 39]);
    expect(c.extras.path).toHaveLength(3);
    const t = r.blocks[5]!;
    expect(t.type === "tiles" && t.items[0]!.spark).toEqual([1, 2, 3]);
    expect(t.type === "tiles" && t.items[0]!.tone).toBe(null);
    const wait = r.blocks[6]!;
    expect(wait.type === "plan" && wait.side).toBe("WAIT");
  });

  it("a plain report has no layout and no drawings", () => {
    const r = reportOf({
      kind: "report",
      title: "x",
      subtitle: "",
      layout: "<b>",
      blocks: [{ type: "chart", symbol: "X", candles: [] }],
    })!;
    expect(r.layout).toBe("");
    const c = r.blocks[0]!;
    expect(c.type === "chart" && c.extras).toEqual({
      channel: null,
      plan: null,
      ahead: 0,
      path: [],
    });
  });
});

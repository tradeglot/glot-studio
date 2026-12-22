import { describe, expect, it } from "vitest";
import { proseOf, reportOf } from "../src/trader/answer-report";
import { cardsOf } from "../src/trader/talk";

const REPORT = {
  kind: "report",
  title: "Market analysis XAUUSD · H1",
  subtitle: "2026-12-19 15:00 UTC",
  blocks: [
    { type: "stats", items: [{ label: "Trend", value: "Up", tone: "up" }] },
    {
      type: "chart",
      symbol: "xauusd",
      timeframe: "H1",
      levels: [
        { price: 4130, label: "Resistance 4,130.00", kind: "resistance" },
        { price: "bad", label: "x", kind: "support" },
      ],
    },
    {
      type: "table",
      title: "Levels",
      columns: ["Level", "Kind"],
      rows: [["4,130.00", "Resistance"]],
    },
    {
      type: "text",
      title: "Analysis",
      text: "## Trend\n- Above **SMA20**\n- RSI 61\n\nWatch 4,100.",
    },
    {
      type: "links",
      title: "Latest news",
      items: [
        {
          title: "Gold rises",
          url: "https://news.example.com/a",
          source: "news.example.com",
          time: 1,
        },
        { title: "Bad", url: "javascript:alert(1)" },
      ],
    },
    { type: "script", text: "nope" },
  ],
};

describe("answer report", () => {
  it("keeps known blocks, valid levels and https links only", () => {
    const r = reportOf(REPORT)!;
    expect(r.blocks.map((b) => b.type)).toEqual(["stats", "chart", "table", "text", "links"]);
    const chart = r.blocks[1] as Extract<(typeof r.blocks)[number], { type: "chart" }>;
    expect(chart.symbol).toBe("XAUUSD");
    expect(chart.levels).toEqual([
      { price: 4130, label: "Resistance 4,130.00", kind: "resistance" },
    ]);
    const links = r.blocks[4] as Extract<(typeof r.blocks)[number], { type: "links" }>;
    expect(links.items.map((i) => i.url)).toEqual(["https://news.example.com/a"]);
    expect(reportOf({ kind: "report", blocks: [] })).toBeNull();
    expect(cardsOf([REPORT])[0]?.kind).toBe("report");
  });
  it("keeps the technical chart series and the news tags", () => {
    const candles = Array.from({ length: 12 }, (_, i) => [i, 1, 2, 0.5, 1.5]);
    const r = reportOf({
      kind: "report",
      blocks: [
        {
          type: "chart",
          symbol: "XAUUSD",
          timeframe: "H1",
          levels: [],
          candles: [...candles, [1, "x", 2, 3, 4]],
          lines: [{ name: "SMA20", values: [null, 1.2, "bad"] }],
        },
        {
          type: "links",
          title: "News",
          items: [
            {
              title: "Fed hike",
              url: "https://x.example/a",
              trusted: true,
              impact: [{ id: "hawkish_fed", effect: "down" }],
            },
          ],
        },
      ],
    })!;
    const chart = r.blocks[0] as Extract<(typeof r.blocks)[number], { type: "chart" }>;
    expect(chart.candles).toHaveLength(12);
    expect(chart.lines[0]!.name).toBe("SMA20");
    expect(chart.lines[0]!.values.slice(0, 3)).toEqual([null, 1.2, null]);
    expect(chart.lines[0]!.values).toHaveLength(12); // aligned to the candles kept
    const links = r.blocks[1] as Extract<(typeof r.blocks)[number], { type: "links" }>;
    expect(links.items[0]).toMatchObject({ trusted: true, effect: "down" });
  });
  it("reads headings, bullets and paragraphs", () => {
    expect(proseOf("## Trend\n- a\n- b\n\nEnd.")).toEqual([
      { kind: "h", text: "Trend" },
      { kind: "ul", items: ["a", "b"] },
      { kind: "p", text: "End." },
    ]);
  });
});

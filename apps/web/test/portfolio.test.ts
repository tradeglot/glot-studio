import type { Closed, JournalEntry, Position } from "@glot-studio/paper";
import { describe, expect, it } from "vitest";
import { csvField, historyCsv, journalCsv } from "../src/trader/portfolio-csv";
import {
  byDecider,
  change,
  closedToday,
  equityCurve,
  maxDrawdownPct,
  openRisk,
  periodChange,
} from "../src/trader/stats";
import { looserRules, ruleText, stepRule } from "../src/ui/portfolio/rules-model";
import { DEFAULT_RULES } from "@glot-studio/paper";

const NOW = Date.UTC(2026, 11, 18, 12);
const DAY = 86_400_000;
const days = [
  { day: "2026-11-01", equity: 9_000 },
  { day: "2026-12-10", equity: 10_000 },
  { day: "2026-12-15", equity: 10_300 },
  { day: "2026-12-18", equity: 10_100 },
];
const closed = (over: Partial<Closed>): Closed => ({
  id: 1,
  symbol: "XAUUSD",
  side: "BUY",
  lots: 0.1,
  entry: 2000,
  exit: 2010,
  pnl: 100,
  source: "me",
  openedAt: NOW - 3600_000,
  closedAt: NOW - 1800_000,
  basis: "quote",
  sl: null,
  tp: null,
  reason: "manual",
  ...over,
});

describe("stats", () => {
  it("keeps the points of the period and ends with now", () => {
    expect(equityCurve(days, 10_240.18, NOW, 7).map((p) => p.day)).toEqual([
      "2026-12-15",
      "2026-12-18",
      "now",
    ]);
    expect(equityCurve(days, 1, NOW, 90)).toHaveLength(5);
  });

  it("changes over a period from its first point", () => {
    expect(periodChange(days, 10_240.18, NOW, 30)).toEqual({ amount: 240.18, pct: 2.4 });
    expect(periodChange([], 10_000, NOW, 30)).toEqual({ amount: 0, pct: 0 });
    expect(change(10_227.41, 10_240.18)).toEqual({ amount: 12.77, pct: 0.12 });
  });

  it("finds the largest fall from a running peak", () => {
    expect(maxDrawdownPct([10_000, 10_300, 9_981.7, 10_200])).toBe(3.09);
    expect(maxDrawdownPct([10_000, 10_100])).toBe(0);
  });

  it("adds closed results by who decided; the assistant counts as you", () => {
    const h = [
      closed({ pnl: 96.2 }),
      closed({ pnl: -10, source: "assistant" }),
      closed({ pnl: 182.4, source: "partner" }),
      closed({ pnl: -38.42, source: "bot" }),
      closed({ pnl: 500, closedAt: NOW - 40 * DAY }),
    ];
    expect(byDecider(h, NOW, 30)).toEqual({ me: 86.2, partner: 182.4, bot: -38.42 });
    expect(closedToday(h, NOW)).toHaveLength(4);
  });

  it("adds the money at risk of every stop", () => {
    const p = (over: Partial<Position>): Position => ({
      id: 1,
      symbol: "XAUUSD",
      side: "BUY",
      lots: 0.02,
      entry: 4109.8,
      sl: 4096,
      tp: null,
      source: "me",
      openedAt: 0,
      basis: "quote",
      ...over,
    });
    const r = openRisk([p({}), p({ side: "SELL", entry: 100, sl: 90 }), p({ sl: null })], 10_000);
    // 13.8 × 0.02 × 100 = 27.60 USD; the sell's stop is past its entry (no risk); one has no stop.
    expect(r).toEqual({ pct: 0.28, noStop: 1 });
  });
});

describe("CSV", () => {
  it("quotes fields that need it", () => {
    expect(csvField('a,"b"')).toBe('"a,""b"""');
    expect(csvField(null)).toBe("");
  });

  it("writes history with decimal strings and UTC times", () => {
    const text = historyCsv([closed({ entry: 4109.8, exit: 4116.62, pnl: 13.64 })], () => 2);
    expect(text.split("\r\n")).toEqual([
      "time,symbol,side,lots,entry,exit,pnl,source,ref",
      "2026-12-18T11:30:00.000Z,XAUUSD,BUY,0.10,4109.80,4116.62,13.64,me,1",
      "",
    ]);
  });

  it("writes the journal with its English record", () => {
    const e: JournalEntry = {
      id: 3,
      at: NOW,
      kind: "blocked",
      source: "partner",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 0.02,
      block: "openCount",
      ref: null,
      text: "Blocked: Buy 0.02 XAUUSD. Already 3 open orders",
    };
    expect(journalCsv([e]).split("\r\n")[1]).toBe(
      "2026-12-18T12:00:00.000Z,partner,blocked,XAUUSD,BUY,0.02,,,openCount,,Blocked: Buy 0.02 XAUUSD. Already 3 open orders",
    );
  });
});

describe("money rules model", () => {
  it("steps inside the bounds and on the grid", () => {
    expect(stepRule("maxRiskPct", 1, 1)).toBe(1.25);
    expect(stepRule("maxRiskPct", 0.25, -1)).toBe(0.25);
    expect(stepRule("maxLots", 1, -1)).toBe(0.9);
    expect(stepRule("maxLots", 0.05, 1)).toBe(0.1);
    expect(stepRule("maxOpen", 20, 1)).toBe(20);
  });

  it("reads values like the design", () => {
    expect(ruleText("maxRiskPct", 1)).toBe("1.00%");
    expect(ruleText("dailyLossPct", 3)).toBe("3.0%");
    expect(ruleText("maxLots", 1)).toBe("1.00 lot");
    expect(ruleText("maxOpen", 3)).toBe("3");
  });

  it("names the rules a change loosens", () => {
    const next = { ...DEFAULT_RULES, maxRiskPct: 2, maxLots: 0.5, requireStop: false };
    expect(looserRules(DEFAULT_RULES, next)).toEqual(["maxRiskPct", "requireStop"]);
  });
});

import { describe, expect, it } from "vitest";
import { countdown, liveIdea, parseIdeas, sortIdeas, type Idea } from "../src/trader/ideas";

const raw = {
  id: "TG:CR:ETHUSD|M1|1|SELL",
  symbol: "ETHUSD",
  tf: "M1",
  side: "SELL",
  at: 1000,
  expiresAt: 301_000,
  price: "1530",
  sl: "1534",
  tp: "1522",
  score: 55,
  agree: 4,
  strong: false,
  active: true,
};
const body = (ideas: unknown[]) => ({
  at: 5,
  symbols: [{ symbol: "ETHUSD", trends: { M1: -1, M5: 1, M15: 0, H1: "x" } }, null],
  ideas,
});
const idea = (over: Partial<Idea> = {}): Idea => ({
  ...parseIdeas(body([raw]))!.ideas[0]!,
  ...over,
});

describe("ideas of the multi-timeframe scan", () => {
  it("reads levels given as text and trends it knows", () => {
    const d = parseIdeas(body([raw]))!;
    expect(d.trends).toEqual([
      { symbol: "ETHUSD", frames: { M1: -1, M5: 1, M15: 0, H1: null, H4: null } },
    ]);
    expect(d.ideas[0]).toMatchObject({ price: 1530, sl: 1534, tp: 1522, until: 301_000 });
  });

  it("drops an idea without levels, or with them on the wrong side", () => {
    const bad = [
      { ...raw, sl: null },
      { ...raw, sl: "1520" },
      { ...raw, side: "BUY" },
      { ...raw, tf: "D1" },
      null,
    ];
    expect(parseIdeas(body(bad))!.ideas).toEqual([]);
    expect(parseIdeas({ error: "x" })).toBeNull();
  });

  it("stands while price is within half the stop distance", () => {
    const at = (last: number) => liveIdea(idea(), last, 2000, null);
    expect(at(1530)!.off).toBeCloseTo(0);
    expect(at(1530)).toMatchObject({ chase: false, ratio: 2, score: 55 });
    // A sell: lower is in the order's favor.
    expect(at(1528.5)).toMatchObject({ off: 0.375, chase: true });
    expect(at(1531)).toMatchObject({ off: -0.25, chase: false });
    expect(at(1527)).toBeNull();
    expect(at(1533)).toBeNull();
  });

  it("goes at its time and without a price", () => {
    expect(liveIdea(idea(), 1530, 301_000, null)).toBeNull();
    expect(liveIdea(idea(), null, 2000, null)).toBeNull();
  });

  it("adds points when the partner is on the same side", () => {
    expect(liveIdea(idea(), 1530, 2000, "SELL")).toMatchObject({ partner: true, score: 75 });
    expect(liveIdea(idea(), 1530, 2000, "BUY")).toMatchObject({ partner: false, score: 55 });
  });

  it("sorts by time, score and distance", () => {
    const live = (id: string, at: number, score: number, last: number) =>
      liveIdea(idea({ id, at, score }), last, 2000, null)!;
    const list = [live("a", 1, 90, 1531), live("b", 3, 50, 1530), live("c", 2, 60, 1529)];
    const ids = (by: "new" | "score" | "near") =>
      sortIdeas(list, by)
        .map((i) => i.id)
        .join("");
    expect([ids("new"), ids("score"), ids("near")]).toEqual(["bca", "acb", "bac"]);
  });

  it("writes the time left", () => {
    expect([countdown(245_000), countdown(3_729_000), countdown(-5)]).toEqual([
      "4:05",
      "1:02:09",
      "0:00",
    ]);
  });
});

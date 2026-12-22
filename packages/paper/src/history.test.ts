import { describe, expect, it } from "vitest";
import { PaperAccount } from "./account";
import { checkDraft } from "./gate";
import { mergeJournals } from "./journal";
import { DEFAULT_RULES, type Draft, type JournalEntry, type Quote } from "./types";

const q = (price: number): Quote => ({ bid: price, ask: price, last: price, at: 0 });
const draft: Draft = {
  symbol: "XAUUSD",
  side: "BUY",
  type: "market",
  lots: 0.1,
  sl: 1995,
  tp: 2010,
  source: "me",
};

describe("drawdown rule", () => {
  const ctx = { rules: DEFAULT_RULES, equity: 9_100, dayStartEquity: 9_100, open: [] };
  it("passes below the pause limit and pauses at it", () => {
    const quote = q(2000);
    const ok = checkDraft(draft, { ...ctx, peakEquity: 9_800, quote });
    expect(ok.lines.find((l) => l.key === "drawdown")).toMatchObject({ ok: true });
    const paused = checkDraft(draft, { ...ctx, peakEquity: 10_000, quote });
    expect(paused.lines.find((l) => l.key === "drawdown")).toMatchObject({
      ok: false,
      reason: "paused",
      values: { ddPct: 9, pauseDrawdownPct: 8 },
    });
    expect(paused.ok).toBe(false);
  });
  it("is not checked without a peak", () => {
    const r = checkDraft(draft, { ...ctx, quote: q(2000) });
    expect(r.lines.find((l) => l.key === "drawdown")).toMatchObject({ ok: true, reason: "notSet" });
  });
});

describe("equity days", () => {
  it("records one point at the first quote of each day", () => {
    const t = { now: Date.UTC(2026, 11, 17, 9) };
    const acc = new PaperAccount({ clock: () => t.now });
    acc.onQuote("XAUUSD", q(2000));
    acc.onQuote("XAUUSD", q(2001));
    t.now += 86_400_000;
    acc.onQuote("XAUUSD", q(2002));
    expect(acc.equityDays()).toEqual([
      { day: "2026-12-17", equity: 10_000 },
      { day: "2026-12-18", equity: 10_000 },
    ]);
    expect(acc.state().days).toHaveLength(2);
  });
});

describe("restore", () => {
  it("takes another device's state and keeps every journal entry", () => {
    const t = { now: Date.UTC(2026, 11, 18, 9) };
    const a = new PaperAccount({ clock: () => t.now });
    const b = new PaperAccount({ clock: () => t.now });
    a.onQuote("XAUUSD", q(2000));
    b.onQuote("XAUUSD", q(2000));
    a.place(draft);
    t.now += 1000;
    b.place({ ...draft, lots: 0.2 });
    let heard = 0;
    a.subscribe(() => heard++);
    a.restore(b.state());
    expect(heard).toBe(1);
    expect(a.state().positions.map((p) => p.lots)).toEqual([0.2]);
    expect(a.journal().map((e) => [e.id, e.lots])).toEqual([
      [1, 0.1],
      [2, 0.2],
    ]);
    // Restoring the same state again adds nothing.
    a.restore(b.state());
    expect(a.journal()).toHaveLength(2);
  });

  it("keeps the rules in use when asked", () => {
    const a = new PaperAccount({ clock: () => 0 });
    a.setRules({ maxLots: 0.5 });
    const other = new PaperAccount({ clock: () => 0 }).state();
    a.restore(other, true);
    expect(a.rules.maxLots).toBe(0.5);
  });
});

describe("mergeJournals", () => {
  const e = (id: number, at: number, text: string): JournalEntry => ({
    id,
    at,
    kind: "fill",
    source: "me",
    text,
    ref: null,
  });
  it("adds missing entries in time order after the own ones", () => {
    const out = mergeJournals([e(1, 10, "a")], [e(7, 30, "c"), e(1, 10, "a"), e(2, 20, "b")]);
    expect(out.map((x) => [x.id, x.text])).toEqual([
      [1, "a"],
      [2, "b"],
      [3, "c"],
    ]);
  });
});

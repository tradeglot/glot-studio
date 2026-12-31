import { describe, expect, it } from "vitest";
import { PaperAccount } from "./account";
import { mergeAccounts, uncountedCloses } from "./merge";
import { freshState, type PaperState } from "./store";
import type { Closed, Position } from "./types";

const NOW = Date.UTC(2026, 11, 22, 3);
const position = (id: number, more: Partial<Position> = {}): Position =>
  ({
    ...{ id, symbol: "XAUUSD", side: "BUY", lots: 0.1, entry: 4100, sl: 4090, tp: null },
    ...{ source: "me", openedAt: NOW - id, basis: "quote", ...more },
  }) as Position;
const closed = (p: Position, pnl: number, closedAt: number): Closed =>
  ({ ...p, exit: 4110, pnl, closedAt, reason: "manual" }) as unknown as Closed;
const state = (more: Partial<PaperState> = {}): PaperState => ({ ...freshState(), ...more });
const copy = (s: PaperState) => structuredClone(s);

describe("mergeAccounts", () => {
  it("nothing changed here: theirs is taken as it is", () => {
    const base = state({ positions: [position(1)], seq: 2 });
    const theirs = copy(base);
    theirs.positions.push(position(2));
    theirs.seq = 3;
    const out = mergeAccounts(base, copy(base), theirs, NOW);
    expect(out.positions.map((p) => p.id).sort()).toEqual([1, 2]);
    expect(out.balance).toBe(theirs.balance);
  });

  it("new orders on both sides both stay, under different numbers", () => {
    const base = state({ seq: 5 });
    const mine = state({ positions: [position(5, { symbol: "EURUSD" })], seq: 6 });
    const theirs = state({ positions: [position(5)], seq: 6 });
    const out = mergeAccounts(base, mine, theirs, NOW);
    expect(out.positions.map((p) => p.symbol).sort()).toEqual(["EURUSD", "XAUUSD"]);
    expect(new Set(out.positions.map((p) => p.id)).size).toBe(2);
    expect(out.seq).toBeGreaterThan(Math.max(...out.positions.map((p) => p.id)));
  });

  it("an order closed on both sides is paid once", () => {
    const p = position(1);
    const base = state({ positions: [p], seq: 2 });
    const end = (pnl: number, at: number) =>
      state({ balance: base.balance + pnl, history: [closed(p, pnl, at)], seq: 2 });
    const out = mergeAccounts(base, end(100, NOW - 5), end(90, NOW - 9), NOW);
    expect(out.positions).toEqual([]);
    expect(out.balance).toBe(base.balance + 90);
  });

  it("a stop moved here is kept and the inputs are left alone", () => {
    const base = state({ positions: [position(1)], seq: 2 });
    const mine = copy(base);
    mine.positions[0]!.sl = 4095;
    const before = JSON.stringify([base, mine]);
    const out = mergeAccounts(base, mine, copy(base), NOW);
    expect(out.positions[0]!.sl).toBe(4095);
    expect(JSON.stringify([base, mine])).toBe(before);
  });

  it("results from before today are not today's on a new browser or one that was away", () => {
    const old = NOW - 6 * 86_400_000;
    const day = { key: "2026-12-22", startEquity: 10_000 };
    const theirs = state({
      balance: 9_844.19,
      history: [closed(position(1), -155.81, old)],
      seq: 2,
    });
    theirs.day = { key: "2026-12-16", startEquity: 10_000 };
    for (const base of [null, state()]) {
      const out = mergeAccounts(base, state({ day }), theirs, NOW);
      expect(out.day?.key).toBe("2026-12-16");
      const acc = new PaperAccount({ clock: () => NOW, state: out });
      expect(acc.dayStartEquity()).toBe(9_844.19);
    }
    // Known to both: the start measured here counts.
    const mine = { ...copy(theirs), day };
    expect(mergeAccounts(theirs, mine, theirs, NOW).day).toEqual(day);
  });

  it("a result made here on an earlier day is not in the day started elsewhere", () => {
    const h = closed(position(1), -50, NOW - 86_400_000);
    const theirs = state({ day: { key: "2026-12-22", startEquity: 10_000 } });
    const out = mergeAccounts(
      state(),
      state({ balance: 9_950, history: [h], seq: 2 }),
      theirs,
      NOW,
    );
    expect(out.day?.startEquity).toBe(9_950);
  });

  it("names the closes that did not count, not the ones that did", () => {
    const [p, q] = [position(1), position(2)];
    const theirs = state({ positions: [q], history: [closed(p, 90, NOW - 9)], seq: 3 });
    const twice = closed(p, 100, NOW - 5);
    const mine = state({ history: [closed(q, 5, NOW - 4), twice], seq: 3 });
    expect(uncountedCloses(mine, theirs)).toEqual([twice]);
    expect(uncountedCloses(copy(theirs), theirs)).toEqual([]);
    expect(uncountedCloses(mine, null)).toEqual([]);
  });
});

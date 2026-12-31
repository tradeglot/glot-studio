import { describe, expect, it } from "vitest";
import { PaperAccount, exitPrice } from "./account";
import type { Draft, Quote } from "./types";

const q = (bid: number | null, ask: number | null, last: number | null = null): Quote => ({
  bid,
  ask,
  last,
  at: 0,
});
const draft = (over: Partial<Draft> = {}): Draft => ({
  symbol: "XAUUSD",
  side: "BUY",
  type: "market",
  lots: 0.1,
  sl: 1995,
  tp: 2010,
  source: "me",
  ...over,
});

function setup(t = { now: Date.UTC(2026, 11, 18, 9) }) {
  const acc = new PaperAccount({ clock: () => t.now });
  acc.onQuote("XAUUSD", q(1999.5, 2000));
  return { acc, t };
}

describe("PaperAccount: placing", () => {
  it("fills a market buy at the ask and a sell at the bid", () => {
    const { acc } = setup();
    expect(acc.place(draft()).ok).toBe(true);
    expect(acc.place(draft({ side: "SELL", sl: 2004, tp: 1990 })).ok).toBe(true);
    const [b, s] = acc.state().positions;
    expect(b).toMatchObject({ entry: 2000, basis: "quote", id: 1 });
    expect(s).toMatchObject({ entry: 1999.5, id: 2 });
    expect(acc.journal().map((e) => e.kind)).toEqual(["fill", "fill"]);
  });

  it("marks a fill on the last price as a reference price", () => {
    const { acc } = setup();
    acc.onQuote("XAGUSD", q(null, null, 30));
    acc.place(draft({ symbol: "XAGUSD", lots: 0.01, sl: 29.5, tp: 31 }));
    expect(acc.state().positions[0]!.basis).toBe("reference");
    expect(acc.journal().at(-1)!.text).toContain("(reference price)");
  });

  it("refuses a blocked draft and journals it with the reasons", () => {
    const { acc } = setup();
    const r = acc.place(draft({ sl: undefined, source: "assistant" }));
    expect(r.ok).toBe(false);
    expect(r.id).toBeNull();
    expect(acc.state().positions).toHaveLength(0);
    const last = acc.journal().at(-1)!;
    expect(last).toMatchObject({ kind: "blocked", source: "assistant", symbol: "XAUUSD" });
    expect(last.text).toContain("needs a stop");
  });

  it("keeps the open count across positions and pending orders", () => {
    const { acc } = setup();
    acc.place(draft({ sl: 1999 }));
    acc.place(draft({ sl: 1999 }));
    acc.place(draft({ type: "limit", price: 1990, sl: 1989, tp: undefined }));
    expect(acc.place(draft({ sl: 1999 })).gate.lines.find((l) => l.key === "openCount")!.ok).toBe(
      false,
    );
  });
});

describe("PaperAccount: quotes", () => {
  it("closes at the stop and at the target", () => {
    const { acc } = setup();
    acc.place(draft());
    acc.place(draft({ side: "SELL", sl: 2004, tp: 1990 }));
    acc.onQuote("XAUUSD", q(1994.9, 1995.4));
    const h = acc.state().history;
    expect(h.map((c) => c.reason)).toEqual(["stop"]);
    expect(h[0]).toMatchObject({ exit: 1995, pnl: -50 });
    acc.onQuote("XAUUSD", q(1989.5, 1990));
    expect(acc.state().history.at(-1)).toMatchObject({ reason: "target", exit: 1990, pnl: 95 });
    expect(acc.state().balance).toBe(10_045);
  });

  it("fills a buy limit on the ask and a sell stop on the bid", () => {
    const { acc } = setup();
    acc.place(draft({ type: "limit", price: 1990, sl: 1985, tp: undefined }));
    acc.place(draft({ side: "SELL", type: "stop", price: 1980, sl: 1985, tp: undefined }));
    acc.onQuote("XAUUSD", q(1989.8, 1990.2)); // bid below the limit, ask above: no fill
    expect(acc.state().pending).toHaveLength(2);
    acc.onQuote("XAUUSD", q(1989.5, 1990));
    expect(acc.state().positions).toMatchObject([{ entry: 1990, side: "BUY" }]);
    acc.onQuote("XAUUSD", q(1980.5, 1981)); // stop needs the bid at or below 1980
    expect(acc.state().pending).toHaveLength(1);
    acc.onQuote("XAUUSD", q(1980, 1980.5));
    expect(acc.state().pending).toHaveLength(0);
    expect(acc.state().positions.at(-1)).toMatchObject({ side: "SELL", entry: 1980 });
  });

  it("fills a sell limit and a buy stop on the right side", () => {
    const { acc } = setup();
    acc.place(draft({ side: "SELL", type: "limit", price: 2010, sl: 2015, tp: undefined }));
    acc.place(draft({ type: "stop", price: 2020, sl: 2015, tp: undefined }));
    acc.onQuote("XAUUSD", q(2009.9, 2010.4));
    expect(acc.state().positions).toHaveLength(0);
    acc.onQuote("XAUUSD", q(2010, 2010.5));
    expect(acc.state().positions).toMatchObject([{ side: "SELL", entry: 2010 }]);
    acc.onQuote("XAUUSD", q(2019.5, 2020));
    expect(acc.state().positions.at(-1)).toMatchObject({ side: "BUY", entry: 2020 });
  });
});

describe("PaperAccount: closing and changing", () => {
  it("closes part of a position and keeps the rest", () => {
    const { acc } = setup();
    acc.place(draft({ lots: 0.2, sl: 1996 }));
    acc.onQuote("XAUUSD", q(2003, 2003.5));
    const r = acc.close(1, 0.05);
    expect(r).toMatchObject({ ok: true, closed: { lots: 0.05, pnl: 15, reason: "partial" } });
    expect(acc.state().positions[0]!.lots).toBe(0.15);
    expect(acc.close(1, 0.004).error).toBe("tooSmall");
    expect(acc.close(1).closed).toMatchObject({ lots: 0.15, reason: "manual", pnl: 45 });
    expect(acc.close(1).error).toBe("notOpen");
    expect(acc.state().balance).toBe(10_060);
  });

  it("blocks new drafts after the daily loss but still closes", () => {
    const { acc } = setup();
    acc.place(draft({ lots: 1, sl: 1999 }));
    acc.setRules({ requireStop: false });
    acc.modify(1, { sl: null });
    acc.onQuote("XAUUSD", q(1996, 1996.5)); // equity 9,600: down 4%
    const r = acc.place(draft({ lots: 0.01 }));
    expect(r.gate.lines.find((l) => l.key === "dayLoss")!.ok).toBe(false);
    expect(acc.closeAll()).toBe(1);
    expect(acc.state().positions).toHaveLength(0);
    expect(acc.state().history[0]!.reason).toBe("closeAll");
  });

  it("starts a new day with today's equity", () => {
    const { acc, t } = setup();
    acc.place(draft({ lots: 1, sl: 1999 }));
    acc.setRules({ requireStop: false });
    acc.modify(1, { sl: null });
    acc.onQuote("XAUUSD", q(1996, 1996.5));
    expect(acc.check(draft({ lots: 0.01 })).ok).toBe(false);
    t.now += 24 * 3600 * 1000;
    expect(acc.dayStartEquity()).toBe(9_600);
    const next = acc.check(draft({ lots: 0.01, sl: 1990, tp: 2010 }));
    expect(next.lines.find((l) => l.key === "dayLoss")!.ok).toBe(true);
    expect(next.ok).toBe(true);
  });

  it("modifies a position's stop through the gate", () => {
    const { acc } = setup();
    acc.place(draft());
    expect(acc.modify(1, { sl: 2000 }).ok).toBe(false); // above the bid
    expect(acc.modify(1, { sl: 1998, tp: 2020 }).ok).toBe(true);
    expect(acc.state().positions[0]).toMatchObject({ sl: 1998, tp: 2020 });
    expect(acc.journal().at(-1)!.kind).toBe("modify");
    expect(acc.modify(99, { sl: 1 }).error).toBe("notFound");
  });

  it("modifies a pending order through the full gate and cancels it", () => {
    const { acc } = setup();
    acc.place(draft({ type: "limit", price: 1990, sl: 1985, tp: undefined }));
    expect(acc.modify(1, { price: 2010 }).ok).toBe(false);
    expect(acc.modify(1, { price: 1992, sl: 1988 }).ok).toBe(true);
    expect(acc.state().pending[0]).toMatchObject({ price: 1992, sl: 1988 });
    expect(acc.cancel(1)).toBe(true);
    expect(acc.cancel(1)).toBe(false);
    expect(acc.journal().at(-1)!.kind).toBe("cancel");
  });

  it("notifies subscribers, resets and restores from state", () => {
    const { acc, t } = setup();
    let calls = 0;
    const off = acc.subscribe(() => calls++);
    acc.place(draft());
    off();
    acc.place(draft());
    expect(calls).toBe(1);
    acc.reset();
    expect(acc.state()).toMatchObject({ balance: 10_000, positions: [], seq: 3 });
    const again = new PaperAccount({ clock: () => t.now, state: acc.state() });
    expect(again.journal().map((e) => e.kind)).toEqual(["fill", "fill", "reset"]);
  });

  it("exit price: buy at bid, sell at ask", () => {
    expect(exitPrice("BUY", q(1, 2))).toBe(1);
    expect(exitPrice("SELL", q(1, 2))).toBe(2);
    expect(exitPrice("SELL", undefined)).toBeNull();
  });
});

describe("PaperAccount: free of the money rules", () => {
  it("places without a stop and lets it be taken off again, until the choice is undone", () => {
    const { acc } = setup();
    acc.setFree(true);
    expect(acc.place(draft({ sl: undefined })).ok).toBe(true);
    expect(acc.place(draft({ sl: undefined, source: "assistant" })).ok).toBe(false);
    acc.setFree(false);
    expect(acc.place(draft({ sl: undefined })).ok).toBe(false);
  });
});

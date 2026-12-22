import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import { parseCommand } from "../src/trader/command";
import { BUILT_IN } from "../src/trader/lexicon";
import { Talk, cardsOf } from "../src/trader/talk";
import { decimal, priceWatchOf, startPriceWatch, watchBody } from "../src/trader/price-watch";

const card = {
  kind: "price_watch",
  symbol: "xauusd",
  op: "above",
  price: 4080,
  side: "BUY",
  sl: 4070,
  tp: 4110,
  risk_pct: 1,
  reason: "Breakout",
};

describe("price watch from the chat", () => {
  it("reads the hub card; a missing stop drops it", () => {
    const [c] = cardsOf([card]);
    expect(c).toEqual({
      kind: "priceWatch",
      plan: {
        symbol: "XAUUSD",
        op: "above",
        price: 4080,
        side: "BUY",
        sl: 4070,
        tp: 4110,
        riskPct: 1,
        reason: "Breakout",
      },
    });
    expect(cardsOf([{ ...card, sl: undefined }])).toEqual([]);
    expect(priceWatchOf({ ...card, op: "up" }, "XAUUSD")).toBeNull();
  });

  it("builds the alert body ID checks, prices as decimal strings", () => {
    const plan = priceWatchOf(card, "XAUUSD")!;
    expect(watchBody(plan, 0.05)).toEqual({
      symbol: "XAUUSD",
      op: "above",
      price: "4080",
      note: "Assistant price watch",
      then: { side: "buy", lots: 0.05, stop: "4070", target: "4110", reason: "Breakout" },
    });
    expect(decimal(1e-7)).toBe("0.0000001");
  });

  it("saves through /api/account/alerts; refusals in words", async () => {
    const plan = priceWatchOf(card, "XAUUSD")!;
    const calls: string[] = [];
    const ok = (async (path: string) => (calls.push(path), {})) as never;
    expect(await startPriceWatch(plan, 0.05, ok)).toEqual({ ok: true });
    expect(calls).toEqual(["account/alerts"]);
    const full = (async () => {
      throw new AccountError("too_many_alerts", 409);
    }) as never;
    expect(await startPriceWatch(plan, 0.05, full)).toEqual({
      ok: false,
      key: "assistant.pwatch.tooMany",
    });
    const out = (async () => {
      throw new AccountError("sign_in", 401);
    }) as never;
    expect(await startPriceWatch(plan, 0.05, out)).toEqual({
      ok: false,
      key: "assistant.watch.signIn",
    });
  });
});

describe("questions go to the chat", () => {
  const read = (q: string) => parseCommand(q, BUILT_IN);
  it("what something is, news, summaries", () => {
    expect(read("eth là gì")?.kind).toBe("talk");
    expect(read("what is ethereum")?.kind).toBe("talk");
    expect(read("rsi nghĩa là gì")?.kind).toBe("talk");
    expect(read("what is the price of gold")?.kind).toBe("price");
  });
  it("a price watch with a next step goes to the chat; an alert is not chat", () => {
    expect(read("canh vàng chạm 4080 thì mua")?.kind).toBe("talk");
    expect(read("báo khi vàng lên 4100")?.kind).not.toBe("talk");
  });
});

describe("morning report", () => {
  it("is due once a day after 5:00 while chat is on, and asks the hub with morning and symbols", async () => {
    const sent: Record<string, unknown>[] = [];
    const talk = new Talk(() => async (_tool, args) => {
      sent.push(args);
      const body = { text: "ok", cards: [] };
      return { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body };
    });
    const store = new Map<string, string>();
    const s = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(talk.morningDue(s, new Date(2026, 11, 19, 4, 0))).toBe(false);
    expect(talk.morningDue(s, new Date(2026, 11, 19, 7, 0))).toBe(true);
    expect(talk.morningDue(s, new Date(2026, 11, 19, 9, 0))).toBe(false);
    expect(talk.morningDue(s, new Date(2026, 11, 20, 6, 0))).toBe(true);
    const ctx = { symbol: null, venue: "paper", positions: [], balance: null, riskPct: null };
    await talk.ask("Morning report", ctx, "en-US", [], ["XAUUSD", "BTCUSDT"]);
    expect(sent[0]).toMatchObject({ morning: true, context: { symbols: ["XAUUSD", "BTCUSDT"] } });
  });
});

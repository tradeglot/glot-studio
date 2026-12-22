import { describe, expect, it } from "vitest";
import { parseCommand } from "../src/trader/command";
import { BUILT_IN } from "../src/trader/lexicon";
import { Talk, cardsOf, usageOf, type HubCall, type TalkContext } from "../src/trader/talk";

const ctx: TalkContext = {
  symbol: "XAUUSD",
  venue: "paper",
  positions: [],
  balance: { equity: 10000, currency: "USD" },
  riskPct: 1,
};
const answer = (body: Record<string, unknown>) => ({
  content: [{ type: "text", text: JSON.stringify(body) }],
  structuredContent: body,
});

describe("talk commands", () => {
  it("questions to think about are talk, orders and charts stay commands", () => {
    const read = (x: string) => parseCommand(x, BUILT_IN);
    expect(read("phân tích bitcoin giúp anh, có nên vào không")).toMatchObject({
      kind: "talk",
      symbol: "BTCUSDT",
      fallback: { kind: "price", symbol: "BTCUSDT" },
    });
    expect(read("why is gold falling")).toMatchObject({ kind: "talk", symbol: "XAUUSD" });
    expect(read("nên vào lệnh ở đâu")).toEqual({ kind: "talk", symbol: null, fallback: null });
    expect(read("buy 0.01 gold")?.kind).toBe("order");
    expect(read("biểu đồ vàng 1 phút")?.kind).toBe("chart");
  });
});

describe("cardsOf and usageOf", () => {
  it("keeps checked chart and order cards; an order needs a stop", () => {
    const cards = cardsOf([
      { kind: "chart", symbol: "xauusd", timeframe: "M1" },
      { kind: "chart", symbol: "BTCUSDT", timeframe: "W1" },
      {
        kind: "order",
        symbol: "XAUUSD",
        side: "BUY",
        type: "limit",
        entry: 4100,
        sl: 4090,
        tp: 4130,
        risk_pct: 0.5,
        reason: "support",
      },
      { kind: "order", symbol: "XAUUSD", side: "SELL" },
    ]);
    expect(cards).toHaveLength(3);
    expect(cards[0]).toEqual({ kind: "chart", symbol: "XAUUSD", tf: "M1" });
    expect(cards[1]).toEqual({ kind: "chart", symbol: "BTCUSDT", tf: "M5" });
    expect(cards[2]).toMatchObject({
      kind: "order",
      riskPct: 0.5,
      reason: "support",
      order: { price: 4100, sl: 4090, tp: 4130, type: "limit" },
    });
    expect(usageOf({ used: 10, limit: null, left: null })).toEqual({
      used: 10,
      limit: null,
      left: null,
      resetsAt: undefined,
    });
    expect(usageOf({})).toBeNull();
  });
});

describe("Talk", () => {
  it("sends the conversation and context, keeps the answer and the usage", async () => {
    const calls: { tool: string; args: Record<string, unknown> }[] = [];
    const hub: HubCall = (tool, args) => {
      calls.push({ tool, args });
      return Promise.resolve(
        answer({
          text: "Gold is rising.",
          cards: [],
          usage: { used: 500, limit: 60000, left: 59500 },
        }),
      );
    };
    const talk = new Talk(() => hub);
    talk.remember("user", "gold price");
    const a = await talk.ask("how is gold doing?", ctx, "en-US");
    expect(a).toMatchObject({ ok: true, text: "Gold is rising." });
    expect(talk.usage?.used).toBe(500);
    const args = calls[0]!.args as { messages: { role: string }[]; context: { venue: string } };
    expect(args.messages.map((m) => m.role)).toEqual(["user", "user"]);
    expect(args.context.venue).toBe("paper");
    await talk.ask("and silver?", ctx, "en-US");
    const second = calls[1]!.args as { messages: { content: string }[] };
    expect(second.messages.map((m) => m.content)).toContain("Gold is rising.");
  });

  it("an unknown tool turns chat mode off for a while; limits and failures say so", async () => {
    const off = new Talk(
      () => () =>
        Promise.resolve({ isError: true, content: [{ type: "text", text: "unknown tool: chat" }] }),
    );
    expect(await off.ask("hi", ctx, "en-US")).toEqual({ ok: false, reason: "off" });
    expect(off.available).toBe(false);
    const limited = new Talk(
      () => () =>
        Promise.resolve({
          isError: true,
          ...answer({
            text: "",
            cards: [],
            limited: true,
            usage: { used: 60000, limit: 60000, left: 0 },
          }),
        }),
    );
    expect(await limited.ask("hi", ctx, "en-US")).toEqual({ ok: false, reason: "limited" });
    expect(new Talk(() => null).available).toBe(false);
  });

  it("sends the conversation id and attachments; a new conversation gets a new id", async () => {
    const calls: Record<string, unknown>[] = [];
    const hub: HubCall = (_tool, args) => {
      calls.push(args);
      return Promise.resolve(answer({ text: "ok", cards: [] }));
    };
    const talk = new Talk(() => hub);
    const first = talk.conversation;
    await talk.ask("read this", ctx, "en-US", [{ kind: "link", url: "https://example.com/a" }]);
    expect(calls[0]).toMatchObject({
      conversation_id: first,
      attachments: [{ kind: "link", url: "https://example.com/a" }],
    });
    talk.newChat();
    expect(talk.conversation).not.toBe(first);
    await talk.ask("hi", ctx, "en-US");
    expect(calls[1]!.conversation_id).toBe(talk.conversation);
    expect(calls[1]).not.toHaveProperty("attachments");
    expect((calls[1]!.messages as unknown[]).length).toBe(1);
  });
});

describe("usage windows", () => {
  it("reads the 5-hour and weekly windows and the conversation", () => {
    const u = usageOf({
      used: 900,
      limit: 1000,
      left: 100,
      binding: "week",
      session: { used: 300, limit: 40000, left: 39700, resetsAt: 5 },
      week: { used: 900, limit: 1000, left: 100, resetsAt: 9 },
      conversation: { id: "c1", used: 120, calls: 2 },
    });
    expect(u?.binding).toBe("week");
    expect(u?.session).toEqual({ used: 300, limit: 40000, left: 39700, resetsAt: 5 });
    expect(u?.week?.left).toBe(100);
    expect(u?.conversation).toEqual({ id: "c1", used: 120, calls: 2 });
  });
});

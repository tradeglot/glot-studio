import { describe, expect, it } from "vitest";
import {
  fromHub,
  parseCommand,
  parseNumber,
  readCommand,
  readLocal,
  tfIn,
  withPrices,
  type OrderCommand,
} from "../src/trader/command";
import { BUILT_IN, type Word } from "../src/trader/lexicon";

const read = (text: string, words: readonly Word[] = BUILT_IN) => parseCommand(text, words);
const order = (text: string) => read(text) as OrderCommand;

describe("parseNumber", () => {
  it("reads thousands separators and decimal commas", () => {
    expect(parseNumber("4080")).toBe(4080);
    expect(parseNumber("4,080.50")).toBe(4080.5);
    expect(parseNumber("0,01")).toBe(0.01);
    expect(parseNumber("0.02")).toBe(0.02);
    expect(parseNumber("abc")).toBeNull();
  });
});

describe("parseCommand: orders", () => {
  it("reads the English example", () => {
    expect(read("buy 0.01 gold stop 4080")).toEqual({
      kind: "order",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 0.01,
      type: "market",
      price: null,
      sl: 4080,
      tp: null,
      slDist: null,
      tpDist: null,
    });
  });

  it("reads Vietnamese slang with stop and target", () => {
    expect(order("múc 0.02 vàng cắt lỗ 4096 chốt 4140")).toMatchObject({
      symbol: "XAUUSD",
      side: "BUY",
      lots: 0.02,
      sl: 4096,
      tp: 4140,
    });
    expect(order("xả 0.1 bít sl 70,500 tp 65,000")).toMatchObject({
      symbol: "BTCUSDT",
      side: "SELL",
      lots: 0.1,
      sl: 70500,
      tp: 65000,
    });
    expect(order("bán vàng 0,05 lot")).toMatchObject({ side: "SELL", lots: 0.05 });
  });

  it("reads sl and tp as distances", () => {
    expect(order("mua 0.01 vàng sl 20 giá tp 40 giá")).toMatchObject({
      sl: null,
      slDist: 20,
      tpDist: 40,
    });
    expect(order("sell 0.01 eth sl 15 points")).toMatchObject({ slDist: 15, side: "SELL" });
  });

  it("reads limit and stop orders, defaults the lots", () => {
    expect(order("buy gold limit 4100 sl 4090")).toMatchObject({
      type: "limit",
      price: 4100,
      sl: 4090,
      lots: 0.01,
    });
    expect(order("sell stop 4080 gold sl 4095")).toMatchObject({
      type: "stop",
      price: 4080,
      sl: 4095,
    });
    expect(order("buy btc take profit 70000 stop loss 60000")).toMatchObject({
      tp: 70000,
      sl: 60000,
    });
  });

  it("does not take 'bạn' (you) for sell when the text says buy", () => {
    expect(order("bạn mua 0.01 vàng")).toMatchObject({ side: "BUY", symbol: "XAUUSD" });
  });
});

describe("parseCommand: words that only look like buy or sell", () => {
  it("never fills a ticket from them", () => {
    for (const q of [
      "số dư",
      "so du",
      "dữ liệu vàng",
      "mức hỗ trợ vàng",
      "muc ho tro vang",
      "mục tiêu vàng hôm nay",
      "cảm ơn bạn",
      "bạn tên gì",
      "bản đồ nhiệt vàng",
      "mùa này vàng sao",
      "vàng còn xa đỉnh không",
      "gold is up",
      "is gold going up or down",
    ])
      expect(read(q)?.kind, q).not.toBe("order");
    expect(read("số dư")).toEqual({ kind: "talk", symbol: null, fallback: null });
  });

  it("still reads the real words, with or without accents", () => {
    for (const q of ["đu vàng 0.02 lot", "múc 0.02 vàng", "muc 0.02 vang", "xúc 0.02 lot vàng"])
      expect(order(q), q).toMatchObject({ kind: "order", side: "BUY", lots: 0.02 });
    for (const q of ["úp 0.02 lot vàng", "xả 0.02 vàng", "ban 0.02 vang", "bản 0.02 vàng"])
      expect(order(q), q).toMatchObject({ kind: "order", side: "SELL", lots: 0.02 });
  });

  it("a word the person taught wins", () => {
    const own: Word[] = [{ word: "dư", kind: "action", meaning: "BUY", layer: "yours" }];
    expect(read("dư vàng", [...own, ...BUILT_IN])).toMatchObject({ kind: "order", side: "BUY" });
  });
});

describe("parseCommand: direction questions go to the chat", () => {
  it("keeps the price as the answer without the chat", () => {
    const price = { kind: "price", symbol: "XAUUSD", tf: null };
    for (const q of ["vàng tăng hay giảm", "is gold going up or down"])
      expect(read(q), q).toEqual({ kind: "talk", symbol: "XAUUSD", fallback: price });
    expect(read("đang tăng hay giảm")).toMatchObject({ kind: "talk", fallback: { symbol: null } });
  });
});

describe("parseCommand: other commands", () => {
  it("reads close, cancel, price and signal commands", () => {
    expect(read("close all")).toEqual({ kind: "close", symbol: null, fraction: 1 });
    expect(read("xả hết")).toEqual({ kind: "close", symbol: null, fraction: 1 });
    expect(read("chốt hết")).toEqual({ kind: "close", symbol: null, fraction: 1 });
    expect(read("close half gold")).toEqual({ kind: "close", symbol: "XAUUSD", fraction: 0.5 });
    expect(read("cắt nửa vàng")).toEqual({ kind: "close", symbol: "XAUUSD", fraction: 0.5 });
    expect(read("hủy hết")).toEqual({ kind: "cancelAll" });
    expect(read("giá vàng")).toEqual({ kind: "price", symbol: "XAUUSD", tf: null });
    expect(read("gold today")).toEqual({ kind: "price", symbol: "XAUUSD", tf: null });
    expect(read("tín hiệu bít")).toEqual({ kind: "signals", symbol: "BTCUSDT" });
    expect(read("hello there")).toBeNull();
  });
});

describe("parseCommand: charts, timeframes and the price now", () => {
  it("reads timeframes, 1 minute included", () => {
    expect(read("biểu đồ vàng 1 phút")).toEqual({ kind: "chart", symbol: "XAUUSD", tf: "M1" });
    expect(read("chart btc 1m")).toEqual({ kind: "chart", symbol: "BTCUSDT", tf: "M1" });
    expect(read("cho xem nến 1p vàng")).toEqual({ kind: "chart", symbol: "XAUUSD", tf: "M1" });
    expect(read("khung 15 phút")).toEqual({ kind: "chart", symbol: null, tf: "M15" });
    expect(read("biểu đồ 4 tiếng")).toEqual({ kind: "chart", symbol: null, tf: "H4" });
    expect(read("chart gold daily")).toEqual({ kind: "chart", symbol: "XAUUSD", tf: "D1" });
    expect(read("biểu đồ vàng")).toEqual({ kind: "chart", symbol: "XAUUSD", tf: null });
    expect(tfIn("3 phut")).toBe("M1");
    expect(tfIn("h1")).toBe("H1");
    expect(tfIn("5m")).toBe("M5");
  });

  it("reads price questions without a symbol", () => {
    expect(read("giá hiện tại")).toEqual({ kind: "price", symbol: null, tf: null });
    expect(read("bây giờ bao nhiêu rồi")).toEqual({ kind: "price", symbol: null, tf: null });
    expect(read("how much now")).toEqual({ kind: "price", symbol: null, tf: null });
    expect(read("giá vàng khung 1 phút")).toEqual({ kind: "chart", symbol: "XAUUSD", tf: "M1" });
    expect(readLocal("giá hiện tại", BUILT_IN).unknown).toBeNull();
  });

  it("does not ask the hub about charts and prices", async () => {
    let asked = false;
    const remote = () => {
      asked = true;
      return Promise.resolve(null);
    };
    const r = await readCommand("biểu đồ vàng 1 phút", { words: BUILT_IN, remote });
    expect(r.command).toEqual({ kind: "chart", symbol: "XAUUSD", tf: "M1" });
    expect(asked).toBe(false);
  });
});

describe("readLocal", () => {
  it("asks about an unknown word only when the command needs it", () => {
    expect(readLocal("kim loại hôm nay sao", BUILT_IN).unknown).toBe("kim loại");
    expect(readLocal("buy 0.01 gold", BUILT_IN).unknown).toBeNull();
    const learned: Word[] = [
      { word: "kim loại", kind: "symbol", meaning: "XAUUSD", layer: "yours" },
      ...BUILT_IN,
    ];
    expect(readLocal("kim loại hôm nay sao", learned)).toEqual({
      command: { kind: "price", symbol: "XAUUSD", tf: null },
      unknown: null,
      via: "local",
    });
  });
});

describe("hub reader", () => {
  const hub = (body: Record<string, unknown>) => ({
    content: [{ type: "text", text: JSON.stringify(body) }],
    structuredContent: body,
  });

  it("maps a confident hub answer", () => {
    expect(
      fromHub(
        hub({
          kind: "order",
          side: "SELL",
          symbol: "xauusd",
          lots: 0.02,
          sl_dist: 20,
          confidence: 0.9,
        }),
      ),
    ).toMatchObject({
      via: "hub",
      command: { kind: "order", side: "SELL", symbol: "XAUUSD", lots: 0.02, slDist: 20 },
    });
    expect(fromHub(hub({ kind: "closeAll", confidence: 0.8 }))?.command).toEqual({
      kind: "close",
      symbol: null,
      fraction: 1,
    });
    expect(fromHub(hub({ kind: "unknown", unknown_word: "kim loại" }))).toMatchObject({
      unknown: "kim loại",
    });
  });

  it("drops unsure and failed answers", () => {
    expect(fromHub(hub({ kind: "order", side: "BUY", confidence: 0.3 }))).toBeNull();
    expect(fromHub({ isError: true, content: [{ type: "text", text: "down" }] })).toBeNull();
    expect(fromHub(null)).toBeNull();
  });

  it("falls back to the local reader when the hub is slow or fails", async () => {
    const slow = () =>
      new Promise<unknown>((ok) =>
        setTimeout(() => ok(hub({ kind: "order", side: "SELL", confidence: 1 })), 200),
      );
    const r = await readCommand("buy 0.01 gold", { words: BUILT_IN, remote: slow, timeoutMs: 20 });
    expect(r.via).toBe("local");
    expect(r.command).toMatchObject({ side: "BUY" });
    const failing = () => Promise.reject(new Error("503"));
    expect((await readCommand("buy gold", { words: BUILT_IN, remote: failing })).via).toBe("local");
  });

  it("uses the hub answer and fills a symbol from the dictionary", async () => {
    const remote = async () => hub({ kind: "order", side: "BUY", lots: 0.03, confidence: 0.9 });
    const r = await readCommand("múc vàng 3 xu", { words: BUILT_IN, remote });
    expect(r).toMatchObject({ via: "hub", command: { symbol: "XAUUSD", lots: 0.03 } });
  });
});

describe("withPrices", () => {
  it("turns distances into prices from the entry", () => {
    const c = order("mua 0.01 vàng sl 20 giá tp 40 giá");
    expect(withPrices(c, 4116.62, 2)).toMatchObject({ sl: 4096.62, tp: 4156.62, slDist: null });
    const s = order("sell 0.01 gold limit 4120 sl 10 points");
    expect(withPrices(s, 4100, 2)).toMatchObject({ sl: 4130 });
    expect(withPrices(c, null, 2)).toBe(c);
  });
});

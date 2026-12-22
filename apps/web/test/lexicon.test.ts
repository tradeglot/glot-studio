import { describe, expect, it } from "vitest";
import {
  BUILT_IN,
  LOCAL_KEY,
  Lexicon,
  checkWord,
  expand,
  norm,
  symbolIn,
  unknownIn,
  type LexiconApi,
  type Word,
} from "../src/trader/lexicon";

class Memory {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const mine = (word: string, meaning: string): Word => ({
  word,
  kind: "symbol",
  meaning,
  layer: "yours",
});

describe("norm", () => {
  it("drops accents, case and punctuation but keeps numbers", () => {
    expect(norm("Múc 0.02 VÀNG, cắt lỗ 4,096!")).toBe("muc 0.02 vang cat lo 4,096");
    expect(norm("Đóng   hết.")).toBe("dong het");
  });
});

describe("symbolIn", () => {
  it("reads Vietnamese and English names", () => {
    expect(symbolIn(BUILT_IN, "múc 0.01 vàng")).toBe("XAUUSD");
    expect(symbolIn(BUILT_IN, "buy 0.01 gold stop 4080")).toBe("XAUUSD");
    expect(symbolIn(BUILT_IN, "giá bít")).toBe("BTCUSDT");
    expect(symbolIn(BUILT_IN, "sell btc")).toBe("BTCUSDT");
    expect(symbolIn(BUILT_IN, "ê thờ hôm nay")).toBe("ETHUSDT");
  });
  it("prefers the longest phrase and the person's words", () => {
    const words = [mine("kim loại", "XAGUSD"), ...BUILT_IN];
    expect(symbolIn(words, "kim loại hôm nay sao")).toBe("XAGUSD");
    expect(symbolIn([mine("gold", "GOLD.M"), ...BUILT_IN], "gold")).toBe("GOLD.M");
  });
  it("reads a code typed as is", () => {
    expect(symbolIn(BUILT_IN, "buy xauusd 0.1")).toBe("XAUUSD");
    expect(symbolIn(BUILT_IN, "buy abcd", new Set(["ABCD"]))).toBe("ABCD");
    expect(symbolIn(BUILT_IN, "buy something")).toBeNull();
  });
});

describe("expand", () => {
  it("turns slang into plain words, longest phrase first", () => {
    expect(expand(BUILT_IN, "múc 0.02 vàng cắt lỗ 4096 chốt 4140")).toBe(
      "buy 0.02 vang sl 4096 tp 4140",
    );
    expect(expand(BUILT_IN, "xả hết")).toBe("close all");
    expect(expand(BUILT_IN, "xả 0.1 bít")).toBe("sell 0.1 bit");
    expect(expand(BUILT_IN, "chốt hết")).toBe("close all");
    expect(expand(BUILT_IN, "cắt nửa vàng")).toBe("close half vang");
  });
});

describe("unknownIn", () => {
  it("finds the first run of unknown words, skipping filler and numbers", () => {
    expect(unknownIn(BUILT_IN, "kim loại hôm nay sao")).toBe("kim loại");
    expect(unknownIn(BUILT_IN, "buy 0.01 gold stop 4080")).toBeNull();
    expect(unknownIn(BUILT_IN, "múc 0.01 vàng cắt lỗ 4080")).toBeNull();
    expect(unknownIn(BUILT_IN, "price of dogecoinz please")).toBe("dogecoinz");
  });
});

describe("checkWord", () => {
  it("accepts symbols and the actions ID stores", () => {
    expect(checkWord("kim loại", "symbol", "XAUUSD")).toBeNull();
    expect(checkWord("vô", "action", "BUY")).toBeNull();
    expect(checkWord("x", "action", "STOP")).toBe("action");
    expect(checkWord("", "symbol", "XAUUSD")).toBe("word");
    expect(checkWord("a/b", "symbol", "XAUUSD")).toBe("word");
  });
});

describe("Lexicon", () => {
  it("keeps the person's words in this browser while signed out", async () => {
    const store = new Memory();
    const lex = new Lexicon(store);
    await lex.add("Kim Loại", "symbol", "xauusd");
    expect(lex.mine[0]).toMatchObject({ word: "kim loại", meaning: "XAUUSD", layer: "yours" });
    expect(lex.all()[0]!.word).toBe("kim loại");
    const again = new Lexicon(store);
    expect(again.mine.map((w) => w.word)).toEqual(["kim loại"]);
    await again.remove("kim loại");
    expect(JSON.parse(store.getItem(LOCAL_KEY)!)).toEqual([]);
  });

  it("refuses words ID would refuse", async () => {
    const lex = new Lexicon(new Memory());
    await expect(lex.add("cắt", "action", "STOP")).rejects.toThrow("invalid_word");
  });

  it("reads and writes through ID when signed in", async () => {
    const calls: string[] = [];
    const api: LexiconApi = {
      list: async () => [{ word: "kèo thơm", kind: "action", meaning: "SIGNAL", updatedAt: 1 }],
      put: async (w, k, m) => void calls.push(`put ${w} ${k} ${m}`),
      remove: async (w) => void calls.push(`delete ${w}`),
    };
    const store = new Memory();
    const lex = new Lexicon(store);
    let changes = 0;
    lex.subscribe(() => changes++);
    await lex.useAccount(api);
    expect(lex.signedIn).toBe(true);
    expect(lex.mine.map((w) => w.word)).toEqual(["kèo thơm"]);
    await lex.add("kim loại", "symbol", "XAUUSD");
    await lex.remove("kèo thơm");
    expect(calls).toEqual(["put kim loại symbol XAUUSD", "delete kèo thơm"]);
    expect(store.getItem(LOCAL_KEY)).toBeNull();
    expect(changes).toBe(3);
  });
});

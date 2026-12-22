import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import { AlertBook } from "../src/trader/alerts";
import { keyBytes, pushOn } from "../src/trader/push";
import { ServerAlerts } from "../src/trader/server-alerts";

describe("push helpers", () => {
  it("decodes a base64url key", () => {
    expect([...keyBytes("AQID_w")]).toEqual([1, 2, 3, 255]);
  });
  it("reads the on flag", () => {
    const store = new Map<string, string>([["glot.push.v1", "on"]]);
    expect(
      pushOn({ getItem: (k) => store.get(k) ?? null, setItem: () => {}, removeItem: () => {} }),
    ).toBe(true);
    expect(pushOn(null)).toBe(false);
  });
});

describe("server alerts", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };
  it("mirrors one-shot alerts, keeps repeating ones local, deletes removed copies", async () => {
    const calls: [string, string, unknown][] = [];
    const api = (async (path: string, init: { method?: string; body?: unknown } = {}) => {
      calls.push([init.method ?? "GET", path, init.body]);
      if (init.method === "POST") {
        const b = init.body as { symbol: string };
        if (b.symbol === "BTCUSDT") throw new AccountError("unknown_symbol", 400);
        return { alert: { id: "srv1" } };
      }
      return { ok: true };
    }) as never;
    const book = new AlertBook(memory(), () => 1000);
    const gold = book.add(
      { symbol: "XAUUSD", value: "live:tg:XAUUSD", dir: "above", price: 4120 },
      null,
    ) as { id: string };
    book.add(
      { symbol: "XAUUSD", value: "live:tg:XAUUSD", dir: "below", price: 4000, repeat: true },
      null,
    );
    book.add(
      { symbol: "BTCUSDT", value: "live:binance:BTCUSDT", dir: "above", price: 99000 },
      null,
    );
    const sync = new ServerAlerts(book, api, () => 2);
    await sync.start();
    await sync.sync();
    const posts = calls.filter((c) => c[0] === "POST");
    expect(posts.map((c) => (c[2] as { symbol: string; price: string }).price)).toEqual([
      "99000.00",
      "4120.00",
    ]);
    expect(book.list().map((a) => a.serverId)).toEqual([null, null, "srv1"]);
    book.remove(gold.id);
    await sync.sync();
    expect(calls.at(-1)).toEqual(["DELETE", "account/alerts/srv1", undefined]);
  });
});

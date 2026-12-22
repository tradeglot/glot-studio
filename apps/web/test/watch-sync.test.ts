import { describe, expect, it } from "vitest";
import { AccountError } from "../src/account/api";
import { AlertBook } from "../src/trader/alerts";
import { ServerAlerts } from "../src/trader/server-alerts";
import { WatchSync, type Market } from "../src/trader/watch-sync";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const MARKETS: Market[] = ["XAUUSD", "EURUSD", "BTCUSDT", "ETHUSDT"].map((symbol) => ({
  symbol,
  value: `live:x:${symbol}`,
}));
const values = (...names: string[]) => names.map((n) => `live:x:${n}`);

function setup(symbols: string[] | null, own: string[] | null, limit = 20) {
  const id = { symbols, pins: symbols?.slice(0, 1) ?? [], updatedAt: symbols ? 1 : null, puts: 0 };
  const w = { list: own, markets: MARKETS };
  const api = (async (_path: string, init: { method?: string; body?: unknown } = {}) => {
    if (init.method !== "PUT") return structuredClone(id);
    const b = init.body as { symbols: string[]; pins: string[]; baseUpdatedAt: number | null };
    if (b.baseUpdatedAt !== id.updatedAt)
      throw new AccountError("stale", 409, structuredClone(id) as never);
    const at = (id.updatedAt ?? 0) + 1;
    Object.assign(id, { symbols: b.symbols, pins: b.pins, updatedAt: at, puts: id.puts + 1 });
    return { updatedAt: at };
  }) as never;
  const view = {
    own: () => w.list,
    adopt: (v: string[]) => void (w.list = v),
    onChange: () => undefined,
  };
  return { id, w, sync: new WatchSync(view, api, () => w.markets, memory(), limit) };
}

describe("watch list sync", () => {
  it("the defaults are not saved; the phone's list is taken", async () => {
    const none = setup(null, null);
    await none.sync.sync();
    expect(none.id.puts).toBe(0);
    const phone = setup(["BTCUSDT", "XAUUSD"], null);
    await phone.sync.sync();
    expect(phone.w.list).toEqual(values("BTCUSDT", "XAUUSD"));
    expect(phone.id.puts).toBe(0);
  });

  it("changes on both sides stay, removals too, and pins are kept", async () => {
    const s = setup(["XAUUSD", "EURUSD"], values("BTCUSDT"));
    await s.sync.sync();
    expect(s.id.symbols).toEqual(["XAUUSD", "EURUSD", "BTCUSDT"]);
    s.w.list = values("XAUUSD", "BTCUSDT");
    Object.assign(s.id, { symbols: ["XAUUSD", "EURUSD", "BTCUSDT", "ETHUSDT"], updatedAt: 9 });
    await s.sync.sync();
    expect(s.id.symbols).toEqual(["XAUUSD", "BTCUSDT", "ETHUSDT"]);
    expect(s.w.list).toEqual(values("XAUUSD", "BTCUSDT", "ETHUSDT"));
    expect(s.id.pins).toEqual(["XAUUSD"]);
    s.w.list = values("ETHUSDT", "XAUUSD", "BTCUSDT");
    await s.sync.sync();
    expect(s.id.symbols).toEqual(["ETHUSDT", "XAUUSD", "BTCUSDT"]);
    const puts = s.id.puts;
    await s.sync.sync();
    expect(s.id.puts).toBe(puts);
  });

  it("names without a market here, over the limit or with a feed down stay in the account", async () => {
    const s = setup(["XAUUSD", "SOLUSDT", "EURUSD", "BTCUSDT"], null, 2);
    await s.sync.sync();
    expect(s.w.list).toEqual(values("XAUUSD", "EURUSD"));
    s.w.list = values("EURUSD");
    await s.sync.sync();
    expect(s.id.symbols).toEqual(["SOLUSDT", "EURUSD", "BTCUSDT"]);
    s.w.markets = [];
    await s.sync.sync();
    expect(s.id.symbols).toEqual(["SOLUSDT", "EURUSD", "BTCUSDT"]);
    expect(s.w.list?.length).toBeGreaterThan(0);
  });
});

describe("alerts made elsewhere", () => {
  it("arrive, fire and go with the account's copy", async () => {
    const mk = (id: string, name: string) => ({
      ...{ id, name, op: "above", price: "4120.00", note: "" },
      ...{ createdAt: 1, firedAt: null as number | null },
    });
    let there = [mk("a", "XAUUSD"), mk("b", "UNKNOWN"), mk("c", "XAUUSD")];
    const calls: string[] = [];
    const api = (async (path: string, init: { method?: string } = {}) => {
      calls.push(`${init.method ?? "GET"} ${path}`);
      return { alerts: there };
    }) as never;
    const book = new AlertBook(memory(), () => 5);
    const valueOf = (s: string) => (s === "XAUUSD" ? "live:x:XAUUSD" : null);
    const sync = new ServerAlerts(book, api, () => 2, valueOf);
    await sync.start();
    expect(book.list().map((a) => a.serverId)).toEqual(["c", "a"]);
    there = [{ ...mk("a", "XAUUSD"), firedAt: 77 }];
    await sync.pull();
    expect(book.list()).toMatchObject([{ serverId: "a", active: false, hit: 77 }]);
    expect(calls.every((c) => c.startsWith("GET"))).toBe(true);
    book.remove(book.list()[0]!.id);
    await sync.sync();
    expect(calls.at(-1)).toBe("DELETE account/alerts/a");
  });
});

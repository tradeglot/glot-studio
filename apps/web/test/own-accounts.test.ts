import { describe, expect, it } from "vitest";
import { AccountError, type accountApi } from "../src/account/api";
import { ACTIVE_KEY, ActiveAccount } from "../src/trader/active-account";
import {
  brokerSymbol,
  closedSince,
  fromMt5,
  fromVenues,
  joinAccounts,
  lotsByRisk,
  parseQuotes,
  signMt5Url,
  whyNoOrders,
} from "../src/trader/own-accounts";

const demo = {
  id: "mt5_a",
  no: "10011640",
  server: "MetaQuotes-Demo",
  kind: "trade",
  money: "demo",
} as const;
const values = {
  venues: [
    { venue: "fxbookcopy", name: "FxBookCopy", balances: [{ account: "9001", value: "500.00" }] },
    {
      venue: "okx",
      name: "OKX",
      equity: "1200.50",
      balances: [{ asset: "USDT", free: "1200.5", locked: "0", value: "1200.50" }, { asset: 3 }],
    },
  ],
};

describe("own accounts in one shape", () => {
  it("lists demo first and each account once", () => {
    const { accounts, assets } = fromVenues(values);
    const all = joinAccounts(accounts, accounts, fromMt5([demo]));
    expect(all.map((a) => [a.key, a.money, a.trades])).toEqual([
      ["mt5:mt5_a", "demo", true],
      ["fxbookcopy:9001", "real", true],
      ["venue:okx", "real", false],
    ]);
    expect(assets.get("venue:okx")).toHaveLength(1);
    expect(fromVenues(null).accounts).toEqual([]);
  });

  it("says why an account takes no order", () => {
    const [mt5, fx, okx] = joinAccounts(fromMt5([demo]), fromVenues(values).accounts);
    expect(whyNoOrders(mt5!, false)).toBeNull();
    expect(whyNoOrders(fx!, false)).toBe("own.why.realOff");
    expect(whyNoOrders(fx!, true)).toBeNull();
    expect(whyNoOrders(okx!, true)).toBe("own.why.balances");
  });

  it("sizes by risk only where the result is in dollars", () => {
    const o = { equity: 10_000, pct: 1, entry: 2000, stop: 1995, unit: 100, symbol: "XAUUSD" };
    expect(lotsByRisk(o)).toBe(0.2);
    expect(lotsByRisk({ ...o, symbol: "USDJPY" })).toBeNull();
    expect(lotsByRisk({ ...o, stop: 2000 })).toBeNull();
    expect(lotsByRisk({ ...o, equity: 10 })).toBeNull();
  });

  it("reads quotes, sums what closed today and names broker symbols", () => {
    expect(parseQuotes({ quotes: [{ symbol: "EURUSD", bid: "1.1", ask: 2 }, null] })).toEqual([
      { symbol: "EURUSD", bid: "1.1", ask: null, at: null, unit: null },
    ]);
    const c = { id: "1", symbol: "X", side: "BUY", lots: null, entry: null, exit: null } as const;
    const rows = [
      { ...c, pnl: "5.5", at: 20 },
      { ...c, pnl: "-2", at: 10 },
    ];
    expect(closedSince(rows, 15)).toBe(5.5);
    expect(closedSince(null, 0)).toBeNull();
    expect(brokerSymbol("BTCUSDT")).toBe("BTCUSD");
    expect(brokerSymbol("XAUUSD.X")).toBe("XAUUSD");
  });

  it("opens the signing page with what was typed", () => {
    const u = new URL(
      signMt5Url("https://id.example", "mt5_a", "open", { lots: "0.10", stop: null }, "vi"),
    );
    expect(u.pathname).toBe("/sign/mt5");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      a: "mt5_a",
      do: "open",
      lots: "0.10",
      lang: "vi",
    });
  });
});

type Call = { path: string; method: string; body?: unknown };

function setup(answer: (path: string, method: string) => unknown, money = "demo") {
  const calls: Call[] = [];
  const kept = new Map<string, string>();
  const api = (async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? "GET";
    calls.push({ path, method, body: init.body });
    if (path === "account/mt5-accounts")
      return { on: true, servers: [], accounts: [{ ...demo, money }] };
    const a = answer(path, method);
    if (a === undefined) throw new AccountError("not_found", 404);
    return a;
  }) as typeof accountApi;
  const store = new ActiveAccount({
    api,
    signedIn: async () => true,
    storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
    now: () => 1_000_000,
  });
  return { store, calls, kept };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

describe("the account in use", () => {
  it("starts on paper, keeps the choice and ignores an account that is not there", async () => {
    const { store, kept } = setup(() => undefined);
    await store.reload();
    expect(store.current).toBeNull();
    store.choose("mt5:other");
    expect(store.current).toBeNull();
    store.choose("mt5:mt5_a");
    expect(store.current?.no).toBe("10011640");
    expect(kept.get(ACTIVE_KEY)).toBe("mt5:mt5_a");
    store.choose(null);
    expect(store.current).toBeNull();
    expect(kept.get(ACTIVE_KEY)).toBe("");
  });

  it("sends a demo order once, with its own reference", async () => {
    const { store, calls } = setup((_, m) =>
      m === "POST" ? { order: { state: "done", code: 10009 } } : undefined,
    );
    await store.reload();
    store.choose("mt5:mt5_a");
    await settle();
    const [first, second] = await Promise.all([
      store.send("open", { symbol: "EURUSD" }),
      store.send("open", { symbol: "EURUSD" }),
    ]);
    expect(first?.done).toBe(true);
    expect(second).toBeNull();
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.path).toBe("account/mt5-accounts/mt5_a/open");
    expect((posts[0]!.body as { ref: string }).ref).toMatch(/^[0-9a-f-]{36}$/);
    store.choose(null);
  });

  it("never sends an order for a real account", async () => {
    const { store, calls } = setup(() => undefined, "real");
    await store.reload();
    store.choose("mt5:mt5_a");
    await settle();
    expect(store.current?.money).toBe("real");
    expect(await store.send("open", { symbol: "EURUSD" })).toBeNull();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    store.choose(null);
  });

  it("does not say an order failed when the answer was lost", async () => {
    const { store } = setup((_, m) => {
      if (m === "POST") throw new TypeError("network");
      return undefined;
    });
    await store.reload();
    store.choose("mt5:mt5_a");
    await settle();
    expect((await store.send("open", {}))?.text).toBe("acct.mt5login.unknown");
    store.choose(null);
  });

  it("asks an MT5 server for the history at most every ten minutes", async () => {
    const { store, calls } = setup((p) => (p.endsWith("/history") ? { closed: [] } : undefined));
    await store.reload();
    store.choose("mt5:mt5_a");
    await store.loadHistory();
    await store.loadHistory();
    expect(calls.filter((c) => c.path.endsWith("/history"))).toHaveLength(1);
    store.choose(null);
  });
});

import { describe, expect, it } from "vitest";
import type { AccountState } from "../src/account/account";
import { AccountError } from "../src/account/api";
import { ScoreFeed } from "../src/trader/score-feed";
import {
  ageMinutes,
  latestSignal,
  orderTypeFor,
  parseSymbols,
  planFor,
  reasonOfError,
  reasonOfStatus,
  signalState,
  partnerSymbolFor,
  type Signal,
  type ToolResult,
} from "../src/trader/scores";
import { setPartner } from "../src/partner";

// A made-up AI analytics partner.
setPartner({ id: "acme", name: "Acme" });

// Made-up numbers in the hub's answer shape; not market data.
const NOTICE = { type: "text", text: "Source: Acme, a third-party data partner." };
const result = (body: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(body) }, NOTICE],
});
const signal = (o: Partial<Record<string, unknown>> = {}) => ({
  time: 1000,
  symbol: "BTCUSD",
  tf: "M15",
  direction: "BUY",
  price: 100,
  score: 74,
  sl: 95,
  tp: [110, 120],
  reasons: ["Example reason"],
  strategy_code: "SC-X-01",
  ...o,
});
const buy: Signal = {
  symbol: "BTCUSD",
  tf: "M15",
  side: "BUY",
  score: 74,
  time: 1000,
  timeBasis: "broker_server",
  entry: 100,
  sl: 95,
  tp: 110,
  reasons: [],
  strategy: "",
};
const sell: Signal = { ...buy, side: "SELL", sl: 105, tp: 90 };

describe("hub answers", () => {
  it("reads the symbols Acme lists", () => {
    const r = result({ symbols: [{ symbol: "XAUUSD" }, { symbol: "BTCUSD" }, { symbol: 3 }] });
    expect(parseSymbols(r)).toEqual(["XAUUSD", "BTCUSD"]);
    expect(parseSymbols({ content: [] })).toEqual([]);
    expect(parseSymbols(null)).toEqual([]);
  });

  it("takes the newest valid signal", () => {
    const r = result({
      time_basis: "broker_server",
      signals: [signal(), signal({ time: 3000, score: 85.4, direction: "SELL" }), { bad: 1 }],
    });
    const s = latestSignal(r)!;
    expect(s.time).toBe(3000);
    expect(s.side).toBe("SELL");
    expect(s.score).toBe(85);
    expect(s.tp).toBe(110);
    expect(s.timeBasis).toBe("broker_server");
    expect(latestSignal(result({ signals: [] }))).toBeNull();
    expect(latestSignal({ content: [{ type: "text", text: "not json" }] })).toBeNull();
  });

  it("clamps scores and drops a signal without a side", () => {
    expect(latestSignal(result({ signals: [signal({ score: 140 })] }))!.score).toBe(100);
    expect(latestSignal(result({ signals: [signal({ direction: "HOLD" })] }))).toBeNull();
  });

  it("names why scores are hidden", () => {
    const err = (text: string) => ({ content: [{ type: "text", text }], isError: true });
    expect(reasonOfError(err("Acme is not linked yet. Open the page."))).toBe("notLinked");
    expect(reasonOfError(err("Sharing your balance with Acme is off; turn it on."))).toBe(
      "sharingOff",
    );
    expect(reasonOfError(err("Acme could not be reached."))).toBe("error");
    expect(reasonOfStatus(401)).toBe("signedOut");
    expect(reasonOfStatus(502)).toBe("error");
  });

  it("matches paper symbols to Acme's", () => {
    const listed = ["XAUUSD", "BTCUSD"];
    expect(partnerSymbolFor("XAUUSD", listed)).toBe("XAUUSD");
    expect(partnerSymbolFor("BTCUSDT", listed)).toBeNull(); // another market, another price
    expect(partnerSymbolFor("BTCUSD.KRAKEN", listed)).toBeNull();
    expect(partnerSymbolFor("SOLUSDT", listed)).toBeNull();
  });
});

describe("state and plan", () => {
  it("reads the state from the last price", () => {
    expect(signalState(buy, null)).toBe("waiting");
    expect(signalState(buy, 100.5)).toBe("ready");
    expect(signalState(buy, 103)).toBe("waiting");
    expect(signalState(buy, 106)).toBe("ending");
    expect(signalState(buy, 95)).toBe("over");
    expect(signalState(buy, 111)).toBe("over");
    expect(signalState(sell, 99.5)).toBe("ready");
    expect(signalState(sell, 94)).toBe("ending");
    expect(signalState(sell, 105)).toBe("over");
  });

  it("picks the ticket order type", () => {
    expect(orderTypeFor(buy, "ready", 100.5)).toBe("market");
    expect(orderTypeFor(buy, "waiting", 103)).toBe("limit");
    expect(orderTypeFor(buy, "waiting", 98)).toBe("stop");
    expect(orderTypeFor(sell, "waiting", 98)).toBe("limit");
    expect(orderTypeFor(sell, "waiting", 103)).toBe("stop");
  });

  it("sizes by the money rules and caps at the largest size", () => {
    // 1% of 10,000 = 100; 5 a unit of stop → 20 units; at 1 unit a lot that is 20 lots, capped.
    expect(planFor(buy, { maxRiskPct: 1, maxLots: 5 }, 1, 10_000)).toEqual({
      lots: 5,
      riskPct: 0.25,
    });
    const p = planFor(buy, { maxRiskPct: 1, maxLots: 50 }, 1, 10_000);
    expect(p.lots).toBe(20);
    expect(p.riskPct).toBeCloseTo(1);
    expect(planFor(buy, { maxRiskPct: 1, maxLots: 5 }, null, 10_000).lots).toBeNull();
    expect(planFor({ ...buy, sl: null }, { maxRiskPct: 1, maxLots: 5 }, 1, 10_000).lots).toBeNull();
  });

  it("gives an age only on a UTC clock", () => {
    expect(ageMinutes(buy, 2_000_000)).toBeNull();
    expect(ageMinutes({ ...buy, timeBasis: "utc" }, 1000 * 1000 + 12 * 60_000)).toBe(12);
  });
});

const me = (user: boolean, providers = ["github"]): AccountState =>
  ({
    user: user ? { id: "u1", email: null, displayName: "A", avatarUrl: null, tier: "free" } : null,
    providers,
    methods: providers,
    signInOrigin: null,
    aiLimits: { anon: 10 },
  }) as unknown as AccountState;

describe("ScoreFeed", () => {
  it("asks nothing when signed out or accounts are off", async () => {
    const calls: string[] = [];
    const hub = async (tool: string) => (calls.push(tool), result({}));
    const out = new ScoreFeed(
      () => ["BTCUSDT"],
      hub,
      async () => me(false),
    );
    await out.refresh();
    expect(out.status).toBe("signedOut");
    const off = new ScoreFeed(
      () => ["BTCUSDT"],
      hub,
      async () => me(false, []),
    );
    await off.refresh();
    expect(off.status).toBe("accountsOff");
    expect(calls).toEqual([]);
  });

  it("loads signals for listed symbols only", async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const hub = async (tool: string, args: Record<string, unknown>) => {
      calls.push([tool, args]);
      if (tool === "acme_list_symbols") return result({ symbols: [{ symbol: "BTCUSDT" }] });
      return result({ signals: [signal()] });
    };
    const feed = new ScoreFeed(
      () => ["BTCUSDT", "SOLUSDT"],
      hub,
      async () => me(true),
    );
    let seen = 0;
    feed.subscribe(() => seen++);
    await feed.refresh();
    expect(feed.status).toBe("ok");
    expect(feed.signals.get("BTCUSDT")?.score).toBe(74);
    expect(feed.signals.has("SOLUSDT")).toBe(false);
    expect(calls.map((c) => c[0])).toEqual(["acme_list_symbols", "acme_get_signals"]);
    expect(calls[1]![1]).toMatchObject({ symbol: "BTCUSDT", tf: "M15" });
    expect(seen).toBe(1);
    await feed.refresh();
    expect(calls.filter((c) => c[0] === "acme_list_symbols")).toHaveLength(1);
  });

  it("hides scores when not linked or the bridge fails", async () => {
    const notLinked = async () => ({
      content: [{ type: "text", text: "Acme is not linked yet." }],
      isError: true,
    });
    const a = new ScoreFeed(
      () => ["BTCUSDT"],
      notLinked,
      async () => me(true),
    );
    await a.refresh();
    expect(a.status).toBe("notLinked");
    const down = async (): Promise<ToolResult> => {
      throw new AccountError("hub_unavailable", 502);
    };
    const b = new ScoreFeed(
      () => ["BTCUSDT"],
      down,
      async () => me(true),
    );
    await b.refresh();
    expect(b.status).toBe("error");
    expect(b.signals.size).toBe(0);
    const gone = async (): Promise<ToolResult> => {
      throw new AccountError("signed_out", 401);
    };
    const c = new ScoreFeed(
      () => ["BTCUSDT"],
      gone,
      async () => me(true),
    );
    await c.refresh();
    expect(c.status).toBe("signedOut");
  });
});

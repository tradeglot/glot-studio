import { describe, expect, it } from "vitest";
import { parseSessions, sessionBody, type FormValues } from "../src/trader/auto-sessions";
import { editBody, timeframesOf } from "../src/trader/session-edit";

const row = {
  id: "pss_1",
  name: "Gold",
  symbol: "XAUUSD",
  timeframe: "M15",
  state: "running",
  config: {
    riskPct: 0.5,
    maxPositions: 2,
    stopPct: 1,
    targetPct: null,
    rule: { type: "ma_cross", fast: 9, slow: 21 },
  },
};
const one = (over: object = {}) => parseSessions({ sessions: [{ ...row, ...over }] }).sessions[0]!;
const same = {
  name: "Gold",
  timeframe: "M15",
  riskPct: "0.5",
  maxPositions: "2",
  stopPct: "1",
  targetPct: "",
  fast: "9",
  slow: "21",
};

describe("changing a bot", () => {
  it("sends only what changed", () => {
    expect(editBody(one(), same)).toEqual({ body: {} });
    expect(editBody(one(), { ...same, riskPct: "0.25", slow: "50", targetPct: "2" })).toEqual({
      body: { riskPct: 0.25, targetPct: 2, rule: { type: "ma_cross", fast: 9, slow: 50 } },
    });
  });

  it("clears a target and checks numbers like a new bot", () => {
    const s = one({ config: { ...row.config, targetPct: 2 } });
    expect(editBody(s, same)).toEqual({ body: { targetPct: null } });
    expect(editBody(s, { ...same, stopPct: "" })).toEqual({ problem: "stopPct" });
    expect(editBody(s, { ...same, fast: "30" })).toEqual({ problem: "rule" });
  });

  it("leaves the code of a bot with its own program alone", () => {
    const s = one({ config: { riskPct: 0.5, maxPositions: 2, stopPct: 1, source: "strategy" } });
    expect(editBody(s, { ...same, fast: "", slow: "", name: "Mine" })).toEqual({
      body: { name: "Mine" },
    });
  });

  it("knows whose money a bot trades", () => {
    expect(one().money).toBe("paper");
    expect(one({ demoAccount: "mt5_a", accountNo: "1001" })).toMatchObject({
      money: "demo",
      accountNo: "1001",
    });
    expect(one({ account: "real", unsigned: true })).toMatchObject({
      money: "real",
      unsigned: true,
    });
    expect(timeframesOf(one({ demoAccount: "mt5_a" }))).toEqual(["M1", "M5", "M15", "H1"]);
  });
});

describe("a new bot on an MT5 demo account", () => {
  const form = {
    ...same,
    symbol: "XAUUSDm",
    strategy: "rule",
    source: "",
    level: "A2",
    demoAccount: "mt5_a",
  } as FormValues;
  it("keeps the broker's name of the symbol and names the account", () => {
    expect(sessionBody(form)).toMatchObject({ body: { symbol: "XAUUSDm", demoAccount: "mt5_a" } });
    expect(sessionBody({ ...form, timeframe: "H4" })).toEqual({ problem: "timeframe" });
  });
  it("sends no account for paper", () => {
    const r = sessionBody({ ...form, demoAccount: "", symbol: "xauusd" });
    expect(r).toMatchObject({ body: { symbol: "XAUUSD" } });
    expect("body" in r && "demoAccount" in r.body).toBe(false);
  });
});

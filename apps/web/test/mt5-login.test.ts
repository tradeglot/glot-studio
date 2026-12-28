import { describe, expect, it } from "vitest";
import {
  levelOf,
  loginInputError,
  mt5Error,
  outcomeKey,
  parseMt5Live,
  parseMt5Login,
  parseMt5Outcome,
  readMt5Order,
} from "../src/trader/mt5-login";

const account = { id: "mt5_a1", server: "MetaQuotes-Demo", no: "117000001", kind: "trade" };
const position = {
  ticket: "900",
  symbol: "EURUSD",
  side: "BUY",
  lots: "0.01",
  entry: "1.17000",
  price: "1.17100",
  stop: null,
  target: "1.20000",
  profit: "1.00",
};

describe("MT5 demo accounts by password", () => {
  it("reads as off when the service does not answer; an unknown kind never trades", () => {
    expect(parseMt5Login(null)).toEqual({ on: false, servers: [], real: [], accounts: [] });
    const l = parseMt5Login({
      on: true,
      servers: ["MetaQuotes-Demo", 3],
      accounts: [account, { ...account, kind: "admin" }, { ...account, id: "../x" }, null],
    });
    expect(l.servers).toEqual(["MetaQuotes-Demo"]);
    expect(l.accounts.map((a) => a.kind)).toEqual(["trade", "view"]);
  });

  it("reads the account; a malformed position is left out", () => {
    const live = { balance: "10000.00", equity: "10001.00", currency: "USD", waiting: 1 };
    const l = parseMt5Live({ live: { ...live, positions: [position, { ticket: "1" }] } });
    expect(l?.positions).toEqual([position]);
    expect(parseMt5Live({ error: "mt5_off" })).toBeNull();
  });

  it("treats an unclear outcome as unknown", () => {
    expect(parseMt5Outcome({ order: { state: "done", code: 10009 } }).state).toBe("done");
    for (const body of [null, {}, { order: { state: "sending" } }])
      expect(outcomeKey(parseMt5Outcome(body))).toBe("acct.mt5login.unknown");
    const refused = (code: number) =>
      outcomeKey(parseMt5Outcome({ order: { state: "refused", code } }));
    expect(refused(10021)).toBe("acct.mt5login.refused.10021");
    expect(refused(10099)).toBe("acct.mt5login.refused.other");
    expect(mt5Error("http_500")).toBe("acct.mt5login.err.mt5_unreachable");
  });

  it("checks what was typed before anything is sent", () => {
    expect(loginInputError("12a", "x")).toBe("acct.mt5login.err.invalid_account");
    expect(loginInputError("123", "")).toBe("acct.mt5login.err.invalid_pass");
    expect(loginInputError(" 123 ", "x")).toBeNull();
    expect([levelOf(""), levelOf("4,116.40"), levelOf("1,16"), levelOf("-1")]).toEqual([
      null,
      "4116.40",
      undefined,
      undefined,
    ]);
    const f = { symbol: "EURUSD", lots: "0.01", stop: "", target: "1.2" };
    expect(readMt5Order("SELL", f)).toEqual({ ...f, side: "SELL", stop: null });
    expect(readMt5Order("BUY", { ...f, lots: "0" })).toBe("acct.mt5login.err.mt5_lots");
    expect(readMt5Order("BUY", { ...f, stop: "abc" })).toBe("acct.mt5login.err.bad_request");
  });
});

import { describe, expect, it } from "vitest";
import {
  parsePassAccounts,
  parsePassHistory,
  passError,
  passInputError,
  realOrdersIn,
  signOrderUrl,
} from "../src/trader/pass-accounts";

const account = { venue: "fxbookcopy", no: "2391740", kind: "trade", equity: "3010.5", addedAt: 5 };
const order = { id: "7", symbol: "XAUUSD", side: "BUY", lots: "0.02", entry: "4116.4", stop: "0" };

describe("accounts opened with a pass", () => {
  it("reads the list, leaves malformed rows out and never reads an unknown kind as trade", () => {
    const list = parsePassAccounts({
      accounts: [account, { ...account, no: "2", kind: "admin" }, { ...account, no: "a/b" }, null],
    });
    expect(list.map((a) => [a.no, a.kind])).toEqual([
      ["2391740", "trade"],
      ["2", "view"],
    ]);
    expect(list[0]).toMatchObject({ equity: "3010.5", balance: null, error: null });
    expect(parsePassAccounts({ error: "signed_out" })).toEqual([]);
  });

  it("reads open and closed orders; a stop of 0 is no stop", () => {
    const d = parsePassHistory({ account, open: [order, { id: "8" }], closed: [] })!;
    expect(d.open).toHaveLength(1);
    expect(d.open[0]).toMatchObject({ entry: "4116.4", stop: null, pnl: null });
    expect(parsePassHistory({ error: "pass_off" })).toBeNull();
  });

  it("has words for every code and checks the form before sending", () => {
    expect(passError("pass_wrong")).toBe("acct.pass.err.pass_wrong");
    expect(passError("not_linked")).toBe("acct.pass.err.pass_ended");
    expect(passError("http_500")).toBe("acct.pass.err.venue_unreachable");
    expect(passInputError(" ", "V-1")).toBe("acct.pass.err.invalid_account");
    expect(passInputError("123", " ")).toBe("acct.pass.err.invalid_pass");
    expect(passInputError(" 123 ", "V-1")).toBeNull();
  });

  it("names the account on the signing page and refuses text that is no symbol", () => {
    const o = { no: "2391740", symbol: " xauusd ", side: "SELL" as const, lang: "vi" };
    expect(signOrderUrl("https://id.tradeglot.com", o)).toBe(
      "https://id.tradeglot.com/sign/order?s=XAUUSD&side=SELL&a=2391740&lang=vi",
    );
    expect(signOrderUrl("https://id.tradeglot.com", { ...o, symbol: "a&b=1" })).toBeNull();
  });

  it("real orders need the country's level and the global switch", () => {
    expect(realOrdersIn({ realA2: true, realOrders: true })).toBe(true);
    expect(realOrdersIn({ realA2: false, realOrders: true })).toBe(false);
    expect(realOrdersIn({ realA2: true })).toBe(false);
  });
});

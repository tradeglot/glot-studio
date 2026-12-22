import { describe, expect, it } from "vitest";
import { parseActionQuery } from "../src/ui/symbol-actions";

describe("parseActionQuery", () => {
  it("offers no action for a plain symbol query", () => {
    expect(parseActionQuery("btc usdt")).toEqual({ symbolQuery: "btc usdt", actions: [] });
    expect(parseActionQuery("")).toEqual({ symbolQuery: "", actions: [] });
    expect(parseActionQuery("sol")).toEqual({ symbolQuery: "sol", actions: [] });
  });

  it("takes action words out of the symbol query", () => {
    expect(parseActionQuery("eth watch")).toEqual({ symbolQuery: "eth", actions: ["watch"] });
    expect(parseActionQuery("alert BTC")).toEqual({ symbolQuery: "BTC", actions: ["alert"] });
    expect(parseActionQuery("gold draw line")).toEqual({ symbolQuery: "gold", actions: ["hline"] });
  });

  it("lists several actions in a fixed order", () => {
    expect(parseActionQuery("line alert add").actions).toEqual(["watch", "alert", "hline"]);
  });

  it("matches the start of a word from three letters on", () => {
    expect(parseActionQuery("btc wat").actions).toEqual(["watch"]);
    expect(parseActionQuery("btc hor").actions).toEqual(["hline"]);
    expect(parseActionQuery("btc wa")).toEqual({ symbolQuery: "btc wa", actions: [] });
  });

  it("knows Vietnamese words with or without accents", () => {
    expect(parseActionQuery("vàng cảnh báo")).toEqual({ symbolQuery: "vàng", actions: ["alert"] });
    expect(parseActionQuery("btc theo doi").actions).toEqual(["watch"]);
    expect(parseActionQuery("btc vẽ đường ngang").actions).toEqual(["hline"]);
  });

  it("offers no trading action", () => {
    for (const q of ["buy", "sell", "order", "trade", "mua", "bán"])
      expect(parseActionQuery(`btc ${q}`).actions).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { CLIENTS, EXPOSURE } from "../src/broker/data";
import { BrokerDemo, exposureCsv, filterClients, marginState, net } from "../src/broker/model";
import { brokerSection } from "../src/ui/broker/sections";

const demo = () => new BrokerDemo(() => new Date(2026, 0, 5, 9, 7));

describe("broker demo", () => {
  it("nets client lots and flags symbols at or past the alert level", () => {
    expect(EXPOSURE.map(net)).toEqual([114.5, -13.4, 12.6, -6.2]);
    const d = demo();
    expect(d.breaches().map((e) => e.symbol)).toEqual(["XAUUSD"]);
    // A net short counts by its size.
    expect(d.setThreshold("EURUSD", 13.4)).toBe(true);
    expect(d.breaches().map((e) => e.symbol)).toEqual(["XAUUSD", "EURUSD"]);
  });

  it("refuses an alert level that is not a positive number and logs a real change once", () => {
    const d = demo();
    const before = d.audit.length;
    for (const bad of [0, -1, NaN, Infinity]) expect(d.setThreshold("XAUUSD", bad)).toBe(false);
    expect(d.setThreshold("NOPE", 5)).toBe(false);
    expect(d.setThreshold("XAUUSD", 100)).toBe(true);
    expect(d.audit).toHaveLength(before);
    d.setThreshold("XAUUSD", 120);
    expect(d.audit[0]).toEqual({
      time: "09:07",
      who: "you",
      kind: "threshold",
      detail: "XAUUSD: 120.0",
    });
    expect(d.breaches()).toEqual([]);
  });

  it("grades margin levels at the edges", () => {
    expect([null, 130, 131, 150, 151].map(marginState)).toEqual([
      "none",
      "urgent",
      "watch",
      "watch",
      "ok",
    ]);
  });

  it("filters accounts by number, country and state, lowest margin first", () => {
    const ids = (q: string, f: Parameters<typeof filterClients>[1]) =>
      filterClients(q, f).map((c) => c.account);
    expect(ids("", "margin")).toEqual(["20418", "20977", "20702"]);
    expect(ids("#20388", "all")).toEqual(["20388"]);
    expect(ids("my", "demo")).toEqual(["50311"]);
    expect(ids("", "verify")).toEqual(["20655", "20819"]);
    expect(ids("", "all")).toHaveLength(CLIENTS.length);
  });

  it("takes an account off the list once its notice is out", () => {
    const d = demo();
    expect(d.marginCalls().map((c) => c.account)).toEqual(["20418", "20977"]);
    d.notice("20418");
    expect(d.marginCalls().map((c) => c.account)).toEqual(["20977"]);
  });

  it("logs a symbol only when it changes", () => {
    const d = demo();
    const before = d.audit.length;
    d.setShown("XAUUSD", true);
    expect(d.audit).toHaveLength(before);
    d.setShown("XAUUSD", false);
    expect(d.hidden.has("XAUUSD")).toBe(true);
    d.setShown("XAUUSD", true);
    expect(d.audit.slice(0, 2).map((a) => a.kind)).toEqual(["product.show", "product.hide"]);
  });

  it("marks the CSV as sample data", () => {
    const lines = exposureCsv(demo()).split("\n");
    expect(lines[0]).toContain("SAMPLE DATA");
    expect(lines[2]).toBe("XAUUSD,412.6,298.1,114.5,100.0");
  });

  it("reads only its own addresses", () => {
    expect(brokerSection("#broker")).toBe("overview");
    expect(brokerSection("#broker/risk")).toBe("risk");
    expect(brokerSection("#broker/nope")).toBe("overview");
    expect(brokerSection("#brokers")).toBeNull();
    expect(brokerSection("#trade/market")).toBeNull();
  });
});

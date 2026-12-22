import { describe, expect, it } from "vitest";
import {
  OLD_KEY,
  STORE_KEY,
  freshState,
  loadAccount,
  saveAccount,
  type StorageLike,
} from "./store";

function memory(init: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("store", () => {
  it("starts fresh with 10,000 and the default rules", () => {
    const s = loadAccount(memory());
    expect(s.balance).toBe(10_000);
    expect(s.rules).toEqual({
      maxRiskPct: 1,
      requireStop: true,
      maxLots: 1,
      dailyLossPct: 3,
      maxOpen: 3,
      pauseDrawdownPct: 8,
    });
  });

  it("round-trips a state", () => {
    const m = memory();
    const s = freshState();
    s.balance = 9_876.54;
    s.journal.push({ id: 1, at: 5, kind: "reset", source: "me", text: "t", ref: null });
    saveAccount(m, s);
    expect(loadAccount(m)).toEqual(s);
  });

  it("keeps an unknown version under the old key and starts fresh", () => {
    const blob = JSON.stringify({ version: 2, balance: 1 });
    const m = memory({ [STORE_KEY]: blob });
    expect(loadAccount(m).balance).toBe(10_000);
    expect(m.data[OLD_KEY]).toBe(blob);
  });

  it("keeps a broken blob too", () => {
    const m = memory({ [STORE_KEY]: "{not json" });
    expect(loadAccount(m).version).toBe(1);
    expect(m.data[OLD_KEY]).toBe("{not json");
  });

  it("fills rules added later with defaults", () => {
    const s = freshState() as unknown as Record<string, unknown>;
    s.rules = { maxRiskPct: 2, requireStop: false, maxLots: 1, dailyLossPct: 3 };
    const m = memory({ [STORE_KEY]: JSON.stringify(s) });
    expect(loadAccount(m).rules).toMatchObject({ maxRiskPct: 2, maxOpen: 3 });
  });
});

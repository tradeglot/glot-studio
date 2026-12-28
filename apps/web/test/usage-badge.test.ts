import { describe, expect, it } from "vitest";
import { lastOf } from "../src/trader/talk";
import { usedPct } from "../src/ui/assistant/usage-window";

describe("assistant allowance", () => {
  it("rounds the share used and has none without a limit", () => {
    expect(usedPct({ used: 12_300, limit: 60_000, left: 47_700 })).toBe(21);
    expect(usedPct({ used: 70_000, limit: 60_000, left: 0 })).toBe(100);
    expect(usedPct({ used: 5, limit: null, left: null })).toBeNull();
  });
  it("reads the model and seconds of the last answer", () => {
    expect(lastOf({ model: "qwen3.6-35b", timing: { total_ms: 3_456 } })).toEqual({
      model: "qwen3.6-35b",
      seconds: 3.5,
    });
    expect(lastOf({})).toEqual({ model: null, seconds: null });
  });
});

describe("chat mode turning on after sign-in", () => {
  it("tells listeners when the account becomes known", async () => {
    const { Talk } = await import("../src/trader/talk");
    let hub: null | (() => Promise<unknown>) = null;
    const talk = new Talk(() => hub);
    let seen = 0;
    const off = talk.onChange(() => (seen += talk.available ? 1 : 0));
    hub = async () => ({});
    talk.changed();
    off();
    talk.changed();
    expect(seen).toBe(1);
  });
});

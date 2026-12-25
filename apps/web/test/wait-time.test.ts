import { describe, expect, it } from "vitest";
import { clockText, expectedWait, rangeText, recordWait } from "../src/ui/wait-time";

function memory(start: string | null = null) {
  let v = start;
  return { getItem: () => v, setItem: (_k: string, x: string) => void (v = x) };
}
const fallback = { low: 15, high: 120 };

describe("wait time", () => {
  it("uses the default until there are three answers of the same kind", () => {
    const store = memory();
    recordWait("a", 10, store);
    recordWait("a", 12, store);
    recordWait("b", 90, store);
    expect(expectedWait("a", fallback, store)).toEqual(fallback);
    recordWait("a", 20, store);
    expect(expectedWait("a", fallback, store)).toEqual({ low: 10, high: 24 });
    expect(expectedWait("b", fallback, store)).toEqual(fallback);
  });

  it("keeps the last ten answers and survives a broken store", () => {
    const store = memory("not json");
    for (let i = 0; i < 12; i++) recordWait("a", i < 2 ? 500 : 10, store);
    expect(expectedWait("a", fallback, store)).toEqual({ low: 10, high: 15 });
    expect(expectedWait("a", fallback, memory('{"a":"x"}'))).toEqual(fallback);
    expect(() => recordWait("a", 5, null)).not.toThrow();
  });

  it("says the range in seconds or minutes", () => {
    expect(rangeText({ low: 6, high: 20 })).toBe("5 to 20 seconds");
    expect(rangeText({ low: 2, high: 7 })).toBe("under 10 seconds");
    expect(rangeText({ low: 20, high: 58 })).toBe("under 1 minute");
    expect(rangeText({ low: 15, high: 120 })).toBe("under 2 minutes");
    expect(rangeText({ low: 70, high: 290 })).toBe("1 to 5 minutes");
  });

  it("shows elapsed time as a clock", () => {
    expect(clockText(7.9)).toBe("0:07");
    expect(clockText(65)).toBe("1:05");
  });
});

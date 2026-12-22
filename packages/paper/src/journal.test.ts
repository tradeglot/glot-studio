import { describe, expect, it } from "vitest";
import { Journal } from "./journal";

const entry = { at: 1, kind: "fill" as const, source: "me" as const, text: "x", ref: null };

describe("Journal", () => {
  it("appends with increasing ids and keeps order", () => {
    const j = new Journal();
    expect(j.append(entry).id).toBe(1);
    expect(j.append({ ...entry, text: "y" }).id).toBe(2);
    expect(j.entries().map((e) => e.text)).toEqual(["x", "y"]);
    expect(j.size).toBe(2);
  });

  it("has no mutator: only append, entries and size", () => {
    const names = Object.getOwnPropertyNames(Journal.prototype).filter((n) => n !== "constructor");
    expect(names.sort()).toEqual(["append", "entries", "size"]);
  });

  it("returns frozen entries and a frozen list", () => {
    const j = new Journal();
    j.append(entry);
    const list = j.entries();
    expect(Object.isFrozen(list)).toBe(true);
    expect(Object.isFrozen(list[0])).toBe(true);
    expect(() => (list as unknown as unknown[]).pop()).toThrow();
  });

  it("continues ids after loaded entries", () => {
    const j = new Journal([{ ...entry, id: 7 }]);
    expect(j.append(entry).id).toBe(8);
  });
});

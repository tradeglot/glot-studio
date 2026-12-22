import { describe, expect, it } from "vitest";
import { findTests } from "../src/ui/tests-view";

describe("findTests", () => {
  it("finds test blocks with their lines", () => {
    expect(
      findTests('glot 0.3\n\ntest "a" {\n}\n  test "b c" (timeout = 5s) {\n}\nlet test = 1'),
    ).toEqual([
      { name: "a", line: 3 },
      { name: "b c", line: 5 },
    ]);
  });
});

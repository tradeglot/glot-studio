import { describe, expect, it } from "vitest";
import { outline } from "../src/workspace/outline";
import { searchFiles } from "../src/workspace/search";

const SRC = `glot 0.3

strategy "cross" (overlay = true)

input fast = 10
const K = 2 // two
fn twice(x: float) -> float {
    let inner = x * K
    return inner
}
let f = ta.sma(close, fast)
plot(f, "fast line")

test "adds" {
    let r = 1
}
`;

describe("outline", () => {
  it("lists top-level declarations, plots and tests", () => {
    expect(outline(SRC)).toEqual([
      { kind: "program", name: "cross", line: 3 },
      { kind: "input", name: "fast", line: 5 },
      { kind: "const", name: "K", line: 6 },
      { kind: "fn", name: "twice", line: 7 },
      { kind: "value", name: "f", line: 11 },
      { kind: "plot", name: "fast line", line: 12 },
      { kind: "test", name: "adds", line: 14 },
    ]);
  });
});

describe("search", () => {
  const files = new Map([
    ["a.glot", "let Fast = 1\nlet fast = 2"],
    ["data.csv", "fast,fast"],
  ]);
  it("finds plain text, skips price data and honours options", () => {
    const all = searchFiles(files, "fast");
    expect(Array.isArray(all) && all.map((m) => [m.line, m.col])).toEqual([
      [1, 5],
      [2, 5],
    ]);
    const exact = searchFiles(files, "fast", { caseSensitive: true });
    expect(Array.isArray(exact) && exact.length).toBe(1);
    expect(searchFiles(files, "(", { regex: true })).toMatch(/Invalid|Unterminated|group/i);
    const word = searchFiles(new Map([["b.glot", "fastest fast"]]), "fast", { wholeWord: true });
    expect(Array.isArray(word) && word[0]!.col).toBe(9);
  });
});

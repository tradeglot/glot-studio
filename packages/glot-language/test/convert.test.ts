import { describe, expect, it } from "vitest";
import { MarkerSeverity, hoverMarkdown, toLspPosition, toMarker } from "../src/convert";
import { KEYWORDS } from "../src/monarch";
import { toMonacoRange } from "../src/lsp-edit";

describe("toMarker", () => {
  it("converts 0-based LSP ranges to 1-based markers and keeps the GLT code", () => {
    const m = toMarker({
      range: { start: { line: 2, character: 4 }, end: { line: 2, character: 5 } },
      severity: 1,
      code: "GLT-E0001",
      message: "expected a name",
    });
    expect(m).toMatchObject({
      severity: MarkerSeverity.Error,
      code: "GLT-E0001",
      startLineNumber: 3,
      startColumn: 5,
      endColumn: 6,
    });
  });

  it("widens empty ranges so the squiggle is visible", () => {
    const m = toMarker({
      range: { start: { line: 0, character: 3 }, end: { line: 0, character: 3 } },
      severity: 2,
      message: "w",
    });
    expect(m.severity).toBe(MarkerSeverity.Warning);
    expect(m.endColumn).toBe(5);
  });
});

describe("helpers", () => {
  it("maps positions and hover contents", () => {
    expect(toLspPosition({ lineNumber: 1, column: 1 })).toEqual({ line: 0, character: 0 });
    expect(hoverMarkdown({ kind: "markdown", value: "x" })).toEqual(["x"]);
    expect(hoverMarkdown([{ language: "glot", value: "a" }, "b"])).toEqual([
      "```glot\na\n```",
      "b",
    ]);
  });

  it("has the 37 keywords of grammar 0.3", () => {
    expect(KEYWORDS).toHaveLength(37);
  });
});

describe("toMonacoRange", () => {
  it("moves 0-based LSP ranges to 1-based Monaco ranges", () => {
    expect(
      toMonacoRange({ start: { line: 0, character: 4 }, end: { line: 2, character: 0 } }),
    ).toEqual({ startLineNumber: 1, startColumn: 5, endLineNumber: 3, endColumn: 1 });
  });
});

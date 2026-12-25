import { MarkerSeverity } from "@glot-studio/glot-language";
import { afterEach, describe, expect, it } from "vitest";
import { explain, hoverText } from "../src/errors/problem-text";
import { setLang } from "../src/i18n";
import { FILE_TEMPLATES } from "../src/workspace/templates";

const SCORE =
  "portability score 55/100; to raise it: risk_sizing (+30): size with risk_pct(...) or " +
  "equity_pct(...) instead of lots(...); slippage_and_risk_block (+15): add a risk block and " +
  "max_slippage (in the block or on every order)\nFix: See the list of fixes in the portability score report";

afterEach(() => setLang("en"));

describe("explain", () => {
  it("keeps the score and the points of each fix", () => {
    const r = explain({ code: "GLT-W1101", message: SCORE });
    expect(r.message).toContain("55/100");
    expect(r.fix).toContain("(+30 points)");
    expect(r.fix).toContain("(+15 points)");
    setLang("vi");
    expect(explain({ code: "GLT-W1101", message: SCORE }).fix).toContain("(+30 điểm)");
  });

  it("falls back to the engine's words for a score it cannot read or an unknown code", () => {
    expect(explain({ code: "GLT-W1101", message: "new wording" }).message).toBe("new wording");
    expect(explain({ code: "GLT-W9999", message: "text\nFix: do this" })).toEqual({
      message: "text",
      fix: "do this",
    });
  });

  it("says in the editor whether the program still runs", () => {
    const at = { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 2 };
    const m = { code: "GLT-W0301", message: "x\nFix: y", ...at };
    expect(hoverText({ ...m, severity: MarkerSeverity.Warning })).toMatch(/still runs/);
    expect(hoverText({ ...m, code: "GLT-E0001", severity: MarkerSeverity.Error })).toMatch(
      /cannot run/,
    );
  });
});

it("new files from a template do not size with lots, which the checker warns about", () => {
  for (const text of Object.values(FILE_TEMPLATES)) expect(text).not.toMatch(/\blots\(/);
});

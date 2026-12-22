import { describe, expect, it } from "vitest";
import { mockConvertMql, mockConvertPine } from "../src";
import { mockParse } from "../src/syntax";

describe("mockConvertPine", () => {
  it("converts simple Pine and reports unknown lines", () => {
    const r = mockConvertPine(
      '//@version=5\nindicator("Demo")\nlen = input.int(14, "Length")\navg = ta.sma(close, len)\nplot(avg)\nalertcondition(avg > 0)',
    );
    expect(r.glot).toContain('indicator "Demo"');
    expect(r.glot).toContain("input len = 14");
    expect(r.glot).toContain("let avg = ta.sma(close, len)");
    expect(r.summary).toMatchObject({ converted: 4, notConverted: 1 });
    expect(r.items![0]!.line).toBe(6);
    expect(mockParse(r.glot)).toBeNull();
  });
});

describe("mockConvertMql", () => {
  it("names the indicator and keeps inputs", () => {
    const r = mockConvertMql(
      '#property description "Demo MQL"\ninput int InpPeriod = 14;\nint OnCalculate() { return 0; }',
      "mql5",
    );
    expect(r.glot).toContain('indicator "Demo MQL"');
    expect(r.glot).toContain("input InpPeriod = 14");
    expect(r.items![0]!.line).toBe(3);
    expect(mockParse(r.glot)).toBeNull();
  });
});

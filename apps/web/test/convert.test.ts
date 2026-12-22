import { describe, expect, it } from "vitest";
import { linePairs } from "../src/convert/review";
import { detectLanguage, glotName, mqlTitle, sourceTitle } from "../src/convert/service";

describe("detectLanguage", () => {
  it("trusts the file extension first", () => {
    expect(detectLanguage("", "Trend.mq5")).toBe("mql5");
    expect(detectLanguage("", "old.MQ4")).toBe("mql4");
    expect(detectLanguage("#property strict", "x.pine")).toBe("pine");
  });
  it("reads telltale code when pasted", () => {
    expect(detectLanguage('//@version=6\nindicator("x")', null)).toBe("pine");
    expect(detectLanguage("#property indicator_chart_window\nint OnCalculate(", null)).toBe("mql5");
    expect(detectLanguage("void OnTick()\n{\n}", null)).toBe("mql5");
    expect(detectLanguage("extern int Period = 14;\nint start()\n{", null)).toBe("mql4");
    expect(detectLanguage("#property strict\nint start()\n{", null)).toBe("mql4");
    expect(detectLanguage("plot(close)", null)).toBe("pine");
  });
});

describe("mqlTitle", () => {
  it("takes the short name, then the description", () => {
    expect(mqlTitle('IndicatorSetString(INDICATOR_SHORTNAME, "RSI Pro");')).toBe("RSI Pro");
    expect(mqlTitle('#property copyright "Me"\n#property description "Trend Bands"')).toBe(
      "Trend Bands",
    );
    expect(mqlTitle("void OnTick() {}")).toBeNull();
    expect(sourceTitle('#property description "EA X"', "mql4")).toBe("EA X");
    expect(glotName("Trend Bands.mq5", [])).toBe("src/trend_bands.glot");
  });
});

describe("linePairs", () => {
  it("maps both ways, unmapped lines to the nearest mapped line above", () => {
    const p = linePairs([
      [2, 3],
      [5, 4],
      [8, 9],
    ]);
    expect(p.toGlot(5)).toBe(4);
    expect(p.toGlot(6)).toBe(4);
    expect(p.toGlot(1)).toBeNull();
    expect(p.toSource(9)).toBe(8);
    expect(p.toSource(7)).toBe(5);
  });
});

import { describe, expect, it } from "vitest";
import { mockExport } from "@glot-studio/engine-mock";
import { exportName } from "../src/convert/export";

describe("exportName", () => {
  it("takes the file name and the target's extension", () => {
    expect(exportName("src/sma_cross.glot", "pine-v6")).toBe("sma_cross.pine");
    expect(exportName("a.b.glot", "mql5")).toBe("a.b.mq5");
    expect(exportName("a.b.glot", "mql4")).toBe("a.b.mq4");
    expect(exportName("src/.glot", "mql5")).toBe("script.mq5");
  });
});

describe("mockExport", () => {
  it("is incomplete while a TODO stands in the code", () => {
    const source = 'glot 1.0\nindicator "x"\nlet m = ml.load("m.glotml")\n';
    const r = mockExport({ source, target: "pine-v6" });
    expect(r.summary).toMatchObject({ statements: 2, none: 1, complete: false });
    expect(r.items[0]).toMatchObject({ line: 3, level: "none" });
  });
});

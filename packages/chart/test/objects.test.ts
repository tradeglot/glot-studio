import { describe, expect, it } from "vitest";
import { drawLines, fontPx } from "../src/objects";
import { placement } from "../src/tables";
import type { ChartTheme } from "../src/theme";

const th = { up: "UP", down: "DOWN", accent: "ACC", muted: "MUTED", text: "T" } as ChartTheme;

/** A canvas context that records path points. */
function recorder() {
  const pts: [string, number, number][] = [];
  const ctx = {
    setLineDash: () => undefined,
    beginPath: () => undefined,
    stroke: () => undefined,
    moveTo: (x: number, y: number) => pts.push(["M", x, y]),
    lineTo: (x: number, y: number) => pts.push(["L", x, y]),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, pts };
}

describe("drawing objects", () => {
  it("maps size words to pixels", () => {
    expect(fontPx("tiny")).toBe(9);
    expect(fontPx("huge")).toBe(18);
    expect(fontPx("auto")).toBe(11);
  });

  it("extends a line to the right edge along its slope", () => {
    const { ctx, pts } = recorder();
    const line = {
      x1: 0,
      y1: 0,
      x2: 1,
      y2: 10,
      extend: "right",
      color: null,
      style: "dashed",
      width: 1,
    };
    // x: 10 px per bar; y: identity.
    drawLines(
      ctx,
      [line],
      th,
      (i) => i * 10,
      (p) => p,
      100,
    );
    expect(pts).toEqual([
      ["M", 0, 0],
      ["L", 100, 100],
    ]);
  });

  it("places tables at the nine positions", () => {
    expect(placement("top_right")).toContain("right:");
    expect(placement("bottom_left")).toContain("bottom:");
    expect(placement("middle_center")).toContain("translate(-50%,-50%)");
  });
});

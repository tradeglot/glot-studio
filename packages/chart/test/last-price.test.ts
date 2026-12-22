import { describe, expect, it } from "vitest";
import { drawLastPrice, priceDecimals } from "../src/draw";
import type { ChartTheme } from "../src/theme";
import type { ChartData } from "../src/types";

const th = { up: "UP", down: "DOWN", onCandle: "ON", mono: "mono" } as ChartTheme;
const bar = (open: number, close: number) => ({
  time: 0,
  open,
  high: 9999,
  low: 1,
  close,
  volume: 0,
});

/** A canvas context that records strokes, fills and text. */
function recorder() {
  const log: string[] = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "",
    setLineDash: (d: number[]) => log.push(`dash ${d.join(",")}`),
    beginPath: () => undefined,
    stroke: () => log.push(`stroke ${ctx.strokeStyle}`),
    moveTo: (x: number, y: number) => log.push(`M ${x} ${y}`),
    lineTo: (x: number, y: number) => log.push(`L ${x} ${y}`),
    fillRect: (x: number, y: number, w: number, h: number) =>
      log.push(`rect ${ctx.fillStyle} ${x} ${y} ${w} ${h}`),
    fillText: (t: string) => log.push(`text ${ctx.fillStyle} ${t}`),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

describe("last price line", () => {
  it("keeps the decimals the prices came with", () => {
    expect(priceDecimals([{ open: 4116.4, high: 4120.65, low: 4110, close: 4116 }])).toBe(2);
    expect(priceDecimals([{ open: 1.08321, high: 1.1, low: 1, close: 1 }])).toBe(5);
    expect(priceDecimals([])).toBe(0);
  });

  it("draws a dashed line and an axis label at the last close in the bar's color", () => {
    const { ctx, log } = recorder();
    const d = { bars: [bar(1, 2), bar(4116.4, 4116.65)] } as unknown as ChartData;
    const f = { width: 572, height: 300, hover: null, marked: null };
    drawLastPrice(ctx, d, th, f, () => 100, 276);
    expect(log).toContain("dash 3,3");
    expect(log).toContain("M 0 100.5");
    expect(log).toContain("L 500 100.5");
    expect(log).toContain("rect UP 500 91.5 72 18");
    expect(log).toContain("text ON 4,116.65");
  });

  it("uses the down color and stays inside the pane", () => {
    const { ctx, log } = recorder();
    const d = { bars: [bar(10, 9)] } as unknown as ChartData;
    drawLastPrice(
      ctx,
      d,
      th,
      { width: 572, height: 300, hover: null, marked: null },
      () => -50,
      276,
    );
    expect(log).toContain("rect DOWN 500 0.5 72 18");
  });
});

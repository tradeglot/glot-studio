import { describe, expect, it } from "vitest";
import type { RecordedPlot } from "../src/run/session";
import { drawing } from "../src/ui/chart-panel";

const bars = [
  { low: 99, high: 101 },
  { low: 100, high: 102 },
];
const plot = (p: Partial<RecordedPlot> & { name: string }): RecordedPlot => ({
  kind: "line",
  values: [null, null],
  colors: [null, null],
  ...p,
});

describe("drawing", () => {
  it("splits lines, shape marks and fills between price-pane lines", () => {
    const d = drawing(
      [
        plot({ name: "fast", values: [100, 101], colors: [null, "#3b82f640"] }),
        plot({ name: "slow", values: [100.5, 100.8] }),
        plot({ name: "rsi", values: [40, 60] }),
        plot({ name: "buy", kind: "shape", shape: "triangle_up", at: "below_bar", values: [0, 1] }),
        plot({ name: "cloud", kind: "fill", a: "fast", b: "slow", colors: [null, "down"] }),
        plot({ name: "lower", kind: "fill", a: "fast", b: "rsi" }),
      ],
      bars,
      true,
    );
    expect(d.series.map((s) => [s.name, s.overlay])).toEqual([
      ["fast", true],
      ["slow", true],
      ["rsi", false],
    ]);
    expect(d.series[0]!.colors).toEqual([null, "#3b82f640"]);
    expect(d.shapes).toEqual([
      expect.objectContaining({ name: "buy", values: [false, true], shape: "triangle_up" }),
    ]);
    expect(d.fills.map((f) => f.name)).toEqual(["cloud"]);
  });

  it("groups candle columns, merges bar colors and keeps styles and gradient stops", () => {
    const four = ["open", "high", "low", "close"].map((part, k) =>
      plot({ name: `ha.${part}`, kind: "candle", group: "ha", part, values: [100 + k, 101 + k] }),
    );
    const d = drawing(
      [
        ...four,
        plot({ name: "hist", style: "histogram", values: [100, 101] }),
        plot({ name: "lvl", kind: "hline", style: "dotted", values: [100, 100] }),
        plot({ name: "bg", kind: "bgcolor", colors: ["up", null] }),
        plot({ name: "bc1", kind: "barcolor", colors: ["up", "down"] }),
        plot({ name: "bc2", kind: "barcolor", colors: [null, "accent"] }),
        plot({
          name: "g",
          kind: "fill",
          a: "hist",
          b: "lvl",
          bottom: "g.bottom",
          values: [101, 101],
        }),
        plot({
          name: "g.bottom",
          kind: "fill_bottom",
          values: [100, 100],
          colors: ["down", "down"],
        }),
      ],
      bars,
      true,
    );
    expect(d.candles).toEqual([
      expect.objectContaining({ name: "ha", open: [100, 101], close: [103, 104], bars: false }),
    ]);
    expect(d.series.map((s) => [s.name, s.style])).toEqual([
      ["hist", "histogram"],
      ["lvl", "hline"],
    ]);
    expect(d.backgrounds).toEqual([{ colors: ["up", null], overlay: true }]);
    expect(d.barColors).toEqual(["up", "accent"]);
    expect(d.fills[0]!.gradient).toEqual({
      top: [101, 101],
      bottom: [100, 100],
      bottomColors: ["down", "down"],
    });
  });
});

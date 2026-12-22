import { describe, expect, it, vi } from "vitest";
import { PriceLines, lineAt, lineStyle, type PlotMap, type PriceLine } from "../src";
import { priceToY } from "../src/drawings";
import type { ChartTheme } from "../src/theme";

// 500 px plot, prices 100..160 over 408 px.
const m: PlotMap = { end: 49, barWidth: 10, plotW: 500, mainH: 416, lo: 100, hi: 160 };
const th = {
  buy: "BUY",
  sell: "SELL",
  up: "UP",
  down: "DOWN",
  muted: "MUTED",
  onCandle: "ON",
  bg: "BG",
} as ChartTheme;

const lines: PriceLine[] = [
  { id: "e", price: 130, label: "130.00 entry", kind: "entry" },
  { id: "sl", price: 110, label: "110.00 SL", kind: "stop", draggable: true },
  { id: "tp", price: 150, label: "150.00 TP", kind: "target", draggable: true },
];

describe("price lines", () => {
  it("grabs only draggable lines near the pointer", () => {
    expect(lineAt(lines, priceToY(110, m) + 3, m)?.id).toBe("sl");
    expect(lineAt(lines, priceToY(150, m) - 4, m)?.id).toBe("tp");
    expect(lineAt(lines, priceToY(130, m), m)).toBeNull(); // entry is fixed
    expect(lineAt(lines, priceToY(110, m) + 12, m)).toBeNull();
  });

  it("colors stop in the sell color, target in the buy color, entry muted, all dashed but entry", () => {
    expect(lineStyle(lines[1]!, th)).toMatchObject({ color: "SELL" });
    expect(lineStyle(lines[2]!, th)).toMatchObject({ color: "BUY" });
    expect(lineStyle(lines[0]!, th)).toEqual({ color: "MUTED", on: "BG", dash: [] });
    expect(lineStyle(lines[1]!, th).dash.length).toBe(2);
    const pending: PriceLine = { id: "p", price: 1, label: "", kind: "pending", side: "sell" };
    expect(lineStyle(pending, th).color).toBe("SELL");
    const alert: PriceLine = { id: "a", price: 1, label: "", kind: "alert" };
    expect(lineStyle(alert, th)).toMatchObject({ color: "MUTED", dash: [8, 3, 2, 3] });
  });

  it("drags a line and reports the drop price; the line keeps its own price until set", () => {
    const redraw = vi.fn();
    const pl = new PriceLines({ map: () => m, redraw });
    pl.set(lines);
    const onDrop = vi.fn();
    pl.onDrop = onDrop;
    expect(pl.down(200, priceToY(150, m))).toBe(true);
    expect(pl.move(200, priceToY(155, m))).toBe(true);
    expect(pl.layer().drag?.price).toBeCloseTo(155, 6);
    expect(pl.up()).toBe(true);
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop.mock.calls[0]![0].id).toBe("tp");
    expect(onDrop.mock.calls[0]![1]).toBeCloseTo(155, 6);
    expect(pl.layer().drag).toBeNull();
    expect(pl.get().find((l) => l.id === "tp")!.price).toBe(150); // snaps back unless the host sets it
  });

  it("ignores presses away from lines, a click without a move, and Esc", () => {
    const pl = new PriceLines({ map: () => m, redraw: () => undefined });
    pl.set(lines);
    const onDrop = vi.fn();
    pl.onDrop = onDrop;
    expect(pl.down(200, priceToY(140, m))).toBe(false);
    expect(pl.down(m.plotW + 10, priceToY(150, m))).toBe(false); // on the axis
    expect(pl.down(200, priceToY(150, m))).toBe(true);
    expect(pl.up()).toBe(true);
    pl.down(200, priceToY(150, m));
    pl.move(200, priceToY(120, m));
    pl.cancel();
    expect(pl.up()).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("lists line positions, null for lines off the pane", () => {
    const pl = new PriceLines({ map: () => m, redraw: () => undefined });
    pl.set([...lines, { id: "far", price: 400, label: "", kind: "target" }]);
    const at = pl.positions();
    expect(at[1]).toEqual({ id: "sl", kind: "stop", y: priceToY(110, m) });
    expect(at[3]!.y).toBeNull();
  });
});

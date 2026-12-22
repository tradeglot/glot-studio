import { describe, expect, it } from "vitest";
import {
  DrawingTools,
  defaultMeasureText,
  hitTest,
  indexToTime,
  measure,
  pointAt,
  timeToIndex,
  validDrawings,
  type Drawing,
  type PlotMap,
} from "../src";
import { indexToX, priceToY, toPixel, xToIndex, yToPrice } from "../src/drawings";
import { formatNumber } from "../src/scale";

const H = 3_600_000;
const bars = Array.from({ length: 50 }, (_, i) => ({
  time: 1_700_000_000_000 + i * H,
  open: 100 + i,
  high: 102 + i,
  low: 99 + i,
  close: 101 + i,
}));
// 500 px plot, 10 px bars, last visible bar 49, prices 100..160 over 408 px.
const m: PlotMap = { end: 49, barWidth: 10, plotW: 500, mainH: 416, lo: 100, hi: 160 };

describe("drawing list", () => {
  const make = () => {
    const seen: number[] = [];
    const tools = new DrawingTools({ bars: () => bars, map: () => m, redraw: () => undefined });
    tools.events = { onChange: (l) => seen.push(l.length) };
    return { tools, seen };
  };

  it("adds, picks, hides and removes by id", () => {
    const { tools, seen } = make();
    tools.add({ kind: "hline", points: [{ time: bars[0]!.time, price: 130 }] });
    const id = tools.get()[0]!.id;
    expect(tools.selected?.id).toBe(id);
    const y = priceToY(130, m);
    expect(tools.over(200, y)).toBe(true);
    tools.setHidden(true, id);
    expect(tools.selected).toBeNull();
    expect(tools.over(200, y)).toBe(false);
    tools.pick(id);
    expect(tools.selected).toBeNull();
    tools.setHidden(false);
    expect(tools.get()[0]).not.toHaveProperty("hidden");
    tools.pick(id);
    expect(tools.selected?.id).toBe(id);
    expect(tools.remove("other")).toBe(false);
    expect(tools.remove(id)).toBe(true);
    expect(tools.selected).toBeNull();
    expect(seen).toEqual([1, 1, 1, 0]);
  });
});

describe("drawing coordinates", () => {
  it("maps time to bar index and back, past either end too", () => {
    expect(timeToIndex(bars, bars[10]!.time)).toBe(10);
    expect(timeToIndex(bars, bars[10]!.time + H / 2)).toBe(10.5);
    expect(timeToIndex(bars, bars[49]!.time + 3 * H)).toBe(52);
    expect(timeToIndex(bars, bars[0]!.time - 2 * H)).toBe(-2);
    for (const i of [0, 7, 49, 55, -3]) expect(timeToIndex(bars, indexToTime(bars, i))).toBe(i);
  });

  it("maps price and bar index to pixels and back", () => {
    expect(priceToY(160, m)).toBe(4);
    expect(priceToY(100, m)).toBe(412);
    expect(yToPrice(priceToY(123.45, m), m)).toBeCloseTo(123.45, 9);
    expect(indexToX(49, m)).toBe(495);
    expect(xToIndex(indexToX(30, m), m)).toBe(30);
    expect(toPixel({ time: bars[30]!.time, price: 130 }, bars, m)).toEqual({ x: 305, y: 208 });
  });

  it("snaps a point to the nearest bar and, with the magnet, to its OHLC", () => {
    const y = priceToY(131.6, m);
    const free = pointAt(307, y, bars, m);
    expect(free.time).toBe(bars[30]!.time);
    expect(free.price).toBeCloseTo(131.6, 6);
    expect(pointAt(307, y, bars, m, true).price).toBe(132); // high of bar 30
    expect(pointAt(307, priceToY(129.2, m), bars, m, true).price).toBe(129); // low
  });
});

describe("drawing hit-testing", () => {
  const t = (i: number) => bars[i]!.time;
  const list: Drawing[] = [
    { id: "h", kind: "hline", points: [{ time: t(5), price: 150 }] },
    {
      id: "t",
      kind: "trend",
      points: [
        { time: t(10), price: 110 },
        { time: t(20), price: 120 },
      ],
    },
    {
      id: "r",
      kind: "rect",
      points: [
        { time: t(30), price: 130 },
        { time: t(40), price: 140 },
      ],
    },
  ];

  it("finds lines, rectangles and handles", () => {
    expect(hitTest(list, 20, priceToY(150, m) + 3, bars, m)).toEqual({ id: "h", handle: null });
    const a = toPixel(list[1]!.points[0]!, bars, m);
    const b = toPixel(list[1]!.points[1]!, bars, m);
    expect(hitTest(list, a.x, a.y, bars, m)).toEqual({ id: "t", handle: 0 });
    expect(hitTest(list, (a.x + b.x) / 2, (a.y + b.y) / 2, bars, m)).toEqual({
      id: "t",
      handle: null,
    });
    expect(hitTest(list, indexToX(35, m), priceToY(135, m), bars, m)).toEqual({
      id: "r",
      handle: null,
    });
    expect(hitTest(list, indexToX(25, m), priceToY(101, m), bars, m)).toBeNull();
  });

  it("follows a trend line to the right edge only when it extends", () => {
    const x = indexToX(30, m);
    const y = priceToY(130, m);
    expect(hitTest([list[1]!], x, y, bars, m)).toBeNull();
    const ext = { ...list[1]!, extend: true };
    expect(hitTest([ext], x, y, bars, m)).toEqual({ id: "t", handle: null });
  });

  it("keeps only well-formed stored drawings", () => {
    expect(validDrawings(list)).toHaveLength(3);
    expect(validDrawings([{ id: "x", kind: "measure", points: [] }, 4, null])).toEqual([]);
    expect(validDrawings({})).toEqual([]);
  });
});

describe("measure", () => {
  it("gives change, percent and bars in the international format", () => {
    const r = measure(
      { time: bars[2]!.time, price: 4000 },
      { time: bars[17]!.time, price: 4116.4 },
      bars,
    );
    expect(r.bars).toBe(15);
    expect(r.change).toBeCloseTo(116.4, 9);
    expect(defaultMeasureText(r, (v) => formatNumber(v, 2))).toBe("+116.40 (+2.91%) · 15 bars");
    const down = measure(
      { time: bars[5]!.time, price: 4116.4 },
      { time: bars[3]!.time, price: 4000 },
      bars,
    );
    expect(defaultMeasureText(down, (v) => formatNumber(v, 2))).toBe("−116.40 (−2.83%) · −2 bars");
  });
});

describe("drawing tools", () => {
  const host = () => {
    let changes = 0;
    const tools = new DrawingTools({ bars: () => bars, map: () => m, redraw: () => undefined });
    tools.events.onChange = () => changes++;
    return { tools, changes: () => changes };
  };

  it("places a trend line by dragging, then selects, moves and deletes it", () => {
    const { tools, changes } = host();
    tools.setTool("trend");
    expect(tools.down(indexToX(10, m), priceToY(110, m))).toBe(true);
    tools.move(indexToX(20, m), priceToY(120, m));
    tools.up(indexToX(20, m), priceToY(120, m));
    expect(tools.tool).toBeNull();
    expect(tools.get()).toHaveLength(1);
    expect(tools.selected?.kind).toBe("trend");
    expect(changes()).toBe(1);
    // Drag the end handle three bars right.
    tools.down(indexToX(20, m), priceToY(120, m));
    tools.move(indexToX(23, m), priceToY(120, m));
    tools.up(indexToX(23, m), priceToY(120, m));
    expect(tools.get()[0]!.points[1]!.time).toBe(bars[23]!.time);
    expect(changes()).toBe(2);
    expect(tools.deleteSelected()).toBe(true);
    expect(tools.get()).toEqual([]);
  });

  it("places a rectangle with two clicks; the measure is not saved; Esc cancels", () => {
    const { tools } = host();
    tools.setTool("rect");
    tools.down(100, 100);
    tools.up(100, 100);
    tools.move(200, 200);
    tools.down(200, 200);
    tools.up(200, 200);
    expect(tools.get().map((d) => d.kind)).toEqual(["rect"]);
    tools.setTool("measure");
    tools.down(100, 100);
    tools.move(200, 150);
    tools.up(200, 150);
    expect(tools.get()).toHaveLength(1);
    expect(tools.layer().measured?.kind).toBe("measure");
    tools.setTool("hline");
    tools.cancel();
    expect(tools.tool).toBeNull();
    expect(tools.busy).toBe(false);
  });
});

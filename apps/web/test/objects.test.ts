import { describe, expect, it } from "vitest";
import { alertEvents, barX, chartObjects } from "../src/run/objects";
import type { RecordedPlot } from "../src/run/session";

const bars = [{ time: 1000 }, { time: 2000 }, { time: 3000 }];

describe("engine drawing objects", () => {
  it("maps bar_time x to bars, continuing past the last bar", () => {
    expect(barX(2, false, bars)).toBe(2);
    expect(barX(2500, true, bars)).toBe(1);
    expect(barX(5000, true, bars)).toBe(4);
  });

  it("fills defaults for missing fields", () => {
    const o = chartObjects(
      {
        labels: [{ x: 1, y: 10, text: "hi" }],
        lines: [],
        boxes: [{ left: 0, top: 12, right: 2, bottom: 9 }],
        tables: [{ position: "bottom_left", cells: [{ column: 0, row: 0, text: "x" }] }],
      },
      bars,
    );
    expect(o.labels[0]).toMatchObject({ style: "label_down", size: "normal", color: null });
    expect(o.boxes[0]).toMatchObject({ borderWidth: 1, text: "" });
    expect(o.tables[0]!.cells[0]).toMatchObject({ halign: "center", text: "x" });
  });

  it("lists alert events newest first", () => {
    const plot = (name: string, values: (number | null)[]): RecordedPlot => ({
      name,
      kind: "alert",
      message: `${name} fired`,
      values,
      colors: [],
    });
    const events = alertEvents([plot("Up", [0, 1, 1]), plot("Down", [1, 0, null])], bars);
    expect(events.map((e) => [e.bar, e.title])).toEqual([
      [2, "Up"],
      [1, "Up"],
      [0, "Down"],
    ]);
    expect(events[0]).toMatchObject({ time: 3000, message: "Up fired" });
  });

  it("maps polylines and cell spans, and lists alert() messages", () => {
    const o = chartObjects(
      {
        labels: [],
        lines: [],
        boxes: [],
        polylines: [
          {
            points: [
              { x: 1000, y: 5 },
              { x: 3000, y: 6 },
            ],
            xlocTime: true,
            closed: true,
          },
        ],
        tables: [{ cells: [{ column: 0, row: 0, text: "x", colspan: 2 }] }],
      },
      bars,
    );
    expect(o.polylines![0]).toMatchObject({
      points: [
        { x: 0, y: 5 },
        { x: 2, y: 6 },
      ],
      closed: true,
      curved: false,
      lineWidth: 1,
    });
    expect(o.tables[0]!.cells[0]).toMatchObject({ colspan: 2, rowspan: 1 });
    const call: RecordedPlot = {
      name: "alert#1",
      kind: "alert_call",
      values: [null, null, null],
      colors: [],
      texts: [null, "cross up", null],
    };
    expect(alertEvents([call], bars)).toEqual([
      { bar: 1, time: 2000, title: "alert", message: "cross up" },
    ]);
  });
});

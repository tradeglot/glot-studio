// Engine drawing objects (labels, lines, boxes, tables left after the last bar) as chart
// objects, and `alertcondition`/`alert` events of a recording for the Alerts panel.
import { bisect, type ChartObjects } from "@glot-studio/chart";
import type { EngineDrawings, RecordedPlot } from "./session";

type Raw = Record<string, unknown>;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const color = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A bar index for `x`: bar indexes pass through; times map to the bar at or before them,
 * and times after the last bar continue at the data's bar spacing. */
export function barX(x: unknown, isTime: boolean, bars: { time: number }[]): number {
  const v = num(x) ?? 0;
  if (!isTime || bars.length === 0) return v;
  const last = bars[bars.length - 1]!;
  if (v > last.time && bars.length > 1) {
    const step = last.time - bars[bars.length - 2]!.time || 1;
    return bars.length - 1 + (v - last.time) / step;
  }
  return bisect(bars, v);
}

export function chartObjects(d: EngineDrawings, bars: { time: number }[]): ChartObjects {
  const xs = (o: Raw, k: string) => barX(o[k], o.xlocTime === true, bars);
  return {
    labels: d.labels.map((o) => ({
      x: xs(o, "x"),
      y: num(o.y),
      text: str(o.text),
      style: str(o.style, "label_down"),
      color: color(o.color),
      textColor: color(o.textColor),
      size: str(o.size, "normal"),
    })),
    lines: d.lines.map((o) => ({
      x1: xs(o, "x1"),
      y1: num(o.y1),
      x2: xs(o, "x2"),
      y2: num(o.y2),
      extend: str(o.extend, "none"),
      color: color(o.color),
      style: str(o.style, "solid"),
      width: num(o.width) ?? 1,
    })),
    boxes: d.boxes.map((o) => ({
      left: xs(o, "left"),
      top: num(o.top),
      right: xs(o, "right"),
      bottom: num(o.bottom),
      extend: str(o.extend, "none"),
      borderColor: color(o.borderColor),
      borderWidth: num(o.borderWidth) ?? 1,
      borderStyle: str(o.borderStyle, "solid"),
      bgcolor: color(o.bgcolor),
      text: str(o.text),
      textColor: color(o.textColor),
      textSize: str(o.textSize, "normal"),
    })),
    tables: d.tables.map((o) => ({
      position: str(o.position, "top_right"),
      columns: num(o.columns) ?? 1,
      rows: num(o.rows) ?? 1,
      bgcolor: color(o.bgcolor),
      borderColor: color(o.borderColor),
      borderWidth: num(o.borderWidth) ?? 0,
      frameColor: color(o.frameColor),
      frameWidth: num(o.frameWidth) ?? 0,
      cells: (Array.isArray(o.cells) ? (o.cells as Raw[]) : []).map((c) => ({
        column: num(c.column) ?? 0,
        row: num(c.row) ?? 0,
        text: str(c.text),
        textColor: color(c.textColor),
        bgcolor: color(c.bgcolor),
        halign: str(c.halign, "center"),
        size: str(c.size, "normal"),
        colspan: num(c.colspan) ?? 1,
        rowspan: num(c.rowspan) ?? 1,
      })),
    })),
    polylines: (d.polylines ?? []).map((o) => ({
      points: (Array.isArray(o.points) ? (o.points as Raw[]) : []).map((pt) => ({
        x: barX(pt.x, o.xlocTime === true, bars),
        y: num(pt.y),
      })),
      closed: o.closed === true,
      curved: o.curved === true,
      lineColor: color(o.lineColor),
      fillColor: color(o.fillColor),
      lineStyle: str(o.lineStyle, "solid"),
      lineWidth: num(o.lineWidth) ?? 1,
    })),
  };
}

export interface AlertEvent {
  bar: number;
  time: number;
  title: string;
  message: string;
}

/** Bars where an `alertcondition` was true or an `alert` was sent, newest first. */
export function alertEvents(plots: RecordedPlot[], bars: { time: number }[]): AlertEvent[] {
  const out: AlertEvent[] = [];
  for (const p of plots) {
    if (p.kind === "alert_call") {
      p.texts?.forEach((m, bar) => {
        if (m) out.push({ bar, time: bars[bar]?.time ?? 0, title: "alert", message: m });
      });
      continue;
    }
    if (p.kind !== "alert") continue;
    p.values.forEach((v, bar) => {
      if (v === 1)
        out.push({ bar, time: bars[bar]?.time ?? 0, title: p.name, message: p.message ?? "" });
    });
  }
  return out.sort((a, b) => b.bar - a.bar || a.title.localeCompare(b.title));
}

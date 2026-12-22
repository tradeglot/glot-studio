// Sample drawing objects for the mock `launch`: a box over the
// last 10 bars, a dashed line at the last close, a label on the last bar and a two-row table,
// so the chart's object layers and table overlay have something to show without the engine.
import type { Bars } from "./backtest";

export function sampleDrawings(bars: Bars) {
  const n = bars.close.length;
  if (n === 0) return { labels: [], lines: [], boxes: [], tables: [] };
  const last = n - 1;
  const from = Math.max(0, n - 10);
  const hi = Math.max(...bars.close.slice(from));
  const lo = Math.min(...bars.close.slice(from));
  const close = bars.close[last]!;
  return {
    labels: [
      {
        x: last,
        y: close,
        xlocTime: false,
        text: `Last\n${close.toFixed(2)}`,
        style: "label_down",
        color: null,
        textColor: null,
        size: "small",
        bar: last,
      },
    ],
    lines: [
      {
        x1: from,
        y1: close,
        x2: last,
        y2: close,
        xlocTime: false,
        extend: "right",
        color: null,
        style: "dashed",
        width: 1,
        bar: last,
      },
    ],
    boxes: [
      {
        left: from,
        top: hi,
        right: last + 3,
        bottom: lo,
        xlocTime: false,
        extend: "none",
        borderColor: null,
        borderWidth: 1,
        borderStyle: "solid",
        bgcolor: null,
        text: "RANGE",
        textColor: null,
        textSize: "tiny",
        bar: last,
      },
    ],
    tables: [
      {
        position: "top_right",
        columns: 2,
        rows: 2,
        bgcolor: null,
        borderColor: null,
        borderWidth: 1,
        frameColor: null,
        frameWidth: 1,
        cells: [
          {
            column: 0,
            row: 0,
            text: "Bars",
            textColor: null,
            bgcolor: null,
            halign: "left",
            size: "small",
          },
          {
            column: 1,
            row: 0,
            text: String(n),
            textColor: null,
            bgcolor: null,
            halign: "right",
            size: "small",
          },
          {
            column: 0,
            row: 1,
            text: "Range",
            textColor: null,
            bgcolor: null,
            halign: "left",
            size: "small",
          },
          {
            column: 1,
            row: 1,
            text: (hi - lo).toFixed(2),
            textColor: null,
            bgcolor: null,
            halign: "right",
            size: "small",
          },
        ],
      },
    ],
  };
}

// Bars from a CSV file with a time,open,high,low,close header (the same columns the engine
// reads). For drawing only; the engine parses its own copy.
import type { Bar } from "./types";

export function barsFromCsv(text: string): Bar[] {
  const lines = text.split("\n").filter((l) => l.trim());
  const head = (lines.shift() ?? "").split(",").map((h) => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const [t, o, h, l, c] = ["time", "open", "high", "low", "close"].map(col);
  if ([t, o, h, l, c].some((i) => i === undefined || i < 0)) return [];
  const v = col("volume");
  const out: Bar[] = [];
  for (const line of lines) {
    const cells = line.split(",");
    const bar: Bar = {
      time: Number(cells[t!]),
      open: Number(cells[o!]),
      high: Number(cells[h!]),
      low: Number(cells[l!]),
      close: Number(cells[c!]),
    };
    if (!Object.values(bar).every(Number.isFinite)) continue;
    const volume = v < 0 || !cells[v]?.trim() ? NaN : Number(cells[v]);
    if (Number.isFinite(volume)) bar.volume = volume;
    out.push(bar);
  }
  return out;
}

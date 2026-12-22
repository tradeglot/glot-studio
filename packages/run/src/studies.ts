// Several indicators on one chart: each study is one recorded file. Merges their drawings into
// one ChartData, renaming plots whose names another study already uses, so fills still find
// their two lines and the legend can tell them apart.
import type { ChartData, ChartObjects } from "@glot-studio/chart";
import type { Drawn } from "./drawing";

export interface StudyDrawing {
  /** Short name shown on the chart (the `indicator "..."` title or the file name). */
  title: string;
  drawn: Drawn;
  objects: ChartObjects;
}

/** The title of a Glot file: `indicator "EMA cross"` gives "EMA cross", else the file name. */
export function studyTitle(path: string, source: string): string {
  const m = /^\s*(?:indicator|strategy|library)\s+"([^"]+)"/m.exec(source);
  return m?.[1] ?? path.replace(/^.*\//, "").replace(/\.glot$/, "");
}

/** Plot names of one study, renamed with the study title where an earlier study took them. */
function renamer(d: Drawn, title: string, taken: Set<string>): (n: string) => string {
  const own = [d.series, d.shapes, d.fills, d.candles].flatMap((l) => l.map((s) => s.name));
  const map = new Map<string, string>();
  for (const n of own) {
    if (map.has(n)) continue;
    let name = taken.has(n) ? `${n} · ${title}` : n;
    for (let k = 2; taken.has(name); k++) name = `${n} · ${title} ${k}`;
    map.set(n, name);
  }
  for (const n of map.values()) taken.add(n);
  return (n) => map.get(n) ?? n;
}

function mergeBarColors(
  into: (string | null)[] | undefined,
  next: (string | null)[] | undefined,
): (string | null)[] | undefined {
  if (!next) return into;
  if (!into) return [...next];
  return into.map((c, i) => next[i] ?? c);
}

/** Every visible study drawn over `base` (bars, label, trades); later studies draw on top. */
export function mergeStudies(base: ChartData, studies: StudyDrawing[]): ChartData {
  const out: ChartData = {
    ...base,
    series: [],
    shapes: [],
    fills: [],
    candles: [],
    backgrounds: [],
    barColors: undefined,
    objects: { labels: [], lines: [], boxes: [], polylines: [], tables: [] },
  };
  const taken = new Set<string>();
  const objs = out.objects!;
  for (const s of studies) {
    const r = renamer(s.drawn, s.title, taken);
    const d = s.drawn;
    out.series.push(...d.series.map((x) => ({ ...x, name: r(x.name) })));
    out.shapes!.push(...d.shapes.map((x) => ({ ...x, name: r(x.name) })));
    out.fills!.push(...d.fills.map((x) => ({ ...x, name: r(x.name), a: r(x.a), b: r(x.b) })));
    out.candles!.push(...d.candles.map((x) => ({ ...x, name: r(x.name) })));
    out.backgrounds!.push(...d.backgrounds);
    out.barColors = mergeBarColors(out.barColors, d.barColors);
    objs.labels.push(...s.objects.labels);
    objs.lines.push(...s.objects.lines);
    objs.boxes.push(...s.objects.boxes);
    objs.polylines!.push(...(s.objects.polylines ?? []));
    objs.tables.push(...s.objects.tables);
  }
  return out;
}

/** The series names of the study at `index` after merging (for its legend row). */
export function studySeriesNames(studies: StudyDrawing[], index: number): string[] {
  const taken = new Set<string>();
  let names: string[] = [];
  studies.forEach((s, k) => {
    const r = renamer(s.drawn, s.title, taken);
    if (k === index) names = s.drawn.series.filter((x) => !x.hidden).map((x) => r(x.name));
  });
  return names;
}

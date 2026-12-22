import { describe, expect, it } from "vitest";
import type { Drawn } from "../src/run/drawing";
import { mergeStudies, studySeriesNames, studyTitle, type StudyDrawing } from "../src/run/studies";

const empty = { labels: [], lines: [], boxes: [], tables: [] };
function study(title: string, color: string | null = null): StudyDrawing {
  const line = (name: string) => ({ name, values: [1, 2], overlay: true });
  const drawn: Drawn = {
    series: [line("fast"), line("slow")],
    shapes: [],
    fills: [{ name: "band", a: "fast", b: "slow", colors: [] }],
    candles: [],
    backgrounds: [],
    barColors: [color, null],
  };
  return { title, drawn, objects: { ...empty, labels: [{ x: 0 } as never] } };
}

describe("studies", () => {
  it("takes the title from the declaration, else the file name", () => {
    expect(studyTitle("src/a.glot", 'glot 0.3\n\nindicator "EMA cross" (overlay = true)')).toBe(
      "EMA cross",
    );
    expect(studyTitle("src/rsi-div.glot", "glot 0.3\n")).toBe("rsi-div");
  });

  it("renames clashing plots per study and keeps fills on their lines", () => {
    const list = [study("A", "#111111"), study("B", "#222222")];
    const d = mergeStudies({ bars: [], series: [], trades: [] }, list);
    expect(d.series.map((s) => s.name)).toEqual(["fast", "slow", "fast · B", "slow · B"]);
    expect(d.fills?.[1]).toMatchObject({ a: "fast · B", b: "slow · B" });
    expect(d.barColors).toEqual(["#222222", null]);
    expect(d.objects?.labels).toHaveLength(2);
    expect(studySeriesNames(list, 1)).toEqual(["fast · B", "slow · B"]);
  });
});

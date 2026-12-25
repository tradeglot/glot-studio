import { describe, expect, it } from "vitest";
import {
  addSample,
  findSamples,
  loadSamples,
  sampleInputs,
  sampleNotes,
  sampleText,
} from "../src/library/samples";
import { MemoryStore } from "../src/workspace/store";
import { Workspace } from "../src/workspace/workspace";

const none = { q: "", kind: "", level: "" };

describe("library examples", () => {
  it("lists every example with code and words in both languages, easy ones first", async () => {
    const all = await loadSamples();
    expect(all.length).toBeGreaterThan(50);
    for (const s of all) {
      expect(s.source).toContain("glot ");
      for (const lang of ["en", "vi"]) expect(sampleText(s, lang).text).not.toBe("");
    }
    expect(findSamples(all, none)[0]!.level).toBe("Beginner");
  });

  it("explains every example in both languages and lists its inputs", async () => {
    const all = await loadSamples();
    for (const s of all) {
      const [en, vi] = [sampleNotes(s, "en"), sampleNotes(s, "vi")];
      for (const k of ["how", "read", "limits"] as const) {
        expect(en[k], `${s.slug} ${k}`).toBeTruthy();
        expect(vi[k], `${s.slug} ${k}`).toBeTruthy();
        expect(vi[k]).not.toBe(en[k]);
      }
      expect(sampleInputs(s.source)).toHaveLength(s.source.match(/^input /gm)?.length ?? 0);
    }
    expect(sampleInputs(all.find((s) => s.slug === "rsi")!.source)[0]).toEqual({
      title: "Length",
      value: "14",
    });
  });

  it("finds by any word, with or without accents, and by type and level", async () => {
    const all = await loadSamples();
    const rsi = findSamples(all, { ...none, q: "RSI" });
    expect(rsi.map((s) => s.slug)).toContain("rsi");
    expect(findSamples(all, { ...none, q: "dinh va day" }).length).toBeGreaterThan(0);
    const strategies = findSamples(all, { ...none, kind: "strategy", level: "Beginner" });
    expect(strategies.every((s) => s.kind === "strategy" && s.level === "Beginner")).toBe(true);
    expect(findSamples(all, { ...none, q: "no such words" })).toEqual([]);
  });

  it("reuses an unchanged file and never overwrites the person's edits", async () => {
    const [s] = await loadSamples();
    const ws = new Workspace("browser://test", new MemoryStore(), null);
    await ws.load({ files: { "src/mine.glot": "glot 0.3\n" }, active: "src/mine.glot" } as never);
    const first = await addSample(ws, s!, false);
    expect(ws.active).toBe("src/mine.glot");
    expect(await addSample(ws, s!, false)).toBe(first);
    ws.update(first, "changed");
    expect(await addSample(ws, s!, true)).not.toBe(first);
    expect(ws.files.get(first)).toBe("changed");
  });
});

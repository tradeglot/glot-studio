import { describe, expect, it } from "vitest";
import { MemoryStore } from "../src/workspace/store";
import { SAMPLE_BARS_PATH, sampleBarsCsv } from "../src/workspace/sample-data";
import { STARTER_FILES } from "../src/workspace/templates";
import { Workspace, normalize } from "../src/workspace/workspace";

describe("normalize", () => {
  it("keeps project-relative POSIX paths", () => {
    expect(normalize(" /src//a.glot ")).toBe("src/a.glot");
    expect(normalize("src\\b.glot")).toBe("src/b.glot");
    expect(normalize("../x.glot")).toBeNull();
    expect(normalize("")).toBeNull();
  });
});

describe("Workspace", () => {
  it("seeds a new project with the starter files and opens the first Glot file", async () => {
    const ws = new Workspace("mem://t", new MemoryStore(), null);
    await ws.load();
    expect([...ws.files.keys()]).toEqual([SAMPLE_BARS_PATH, ...Object.keys(STARTER_FILES)].sort());
    expect(ws.active).toBe("src/ema-cross.glot");
  });

  it("refuses duplicate files", async () => {
    const ws = new Workspace("mem://t", new MemoryStore(), null);
    await ws.load();
    await expect(ws.create("src/ema-cross.glot", "")).rejects.toThrow(/already exists/);
  });
});

describe("sample data", () => {
  it("is deterministic and has the CSV header the engine needs", () => {
    const a = sampleBarsCsv(10);
    expect(a).toBe(sampleBarsCsv(10));
    expect(a.split("\n")[0]).toBe("time,open,high,low,close,volume");
    expect(a.trim().split("\n")).toHaveLength(11);
  });
});

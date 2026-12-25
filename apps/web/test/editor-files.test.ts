import { describe, expect, it } from "vitest";
import { settingsFor } from "../src/backtest/dialog";
import { snapshotName } from "../src/ui/chart-snapshot";
import { programKind } from "../src/workspace/outline";
import { renamedPath } from "../src/ui/script-name";
import { MemoryStore } from "../src/workspace/store";
import { FILE_TEMPLATES } from "../src/workspace/templates";
import { Workspace } from "../src/workspace/workspace";

/** Like a disk that does not tell upper from lower case. */
class CaseBlindStore extends MemoryStore {
  override async write(path: string, content: string) {
    for (const p of await this.list())
      if (p !== path && p.toLowerCase() === path.toLowerCase()) return super.write(p, content);
    return super.write(path, content);
  }
  override async remove(path: string) {
    for (const p of await this.list())
      if (p.toLowerCase() === path.toLowerCase()) await super.remove(p);
  }
}

async function project(store = new MemoryStore()) {
  const ws = new Workspace("mem://t", store, null);
  await ws.load({ files: { "src/a.glot": "A", "src/b.glot": "B" }, active: "src/a.glot" });
  return { ws, store };
}

describe("renaming a file", () => {
  it("keeps its text, its place and the open file, and tells who stores paths", async () => {
    const { ws, store } = await project();
    const before = [...ws.files.keys()];
    const seen: string[] = [];
    ws.onRename((from, to) => seen.push(`${from} > ${to}`));
    await ws.rename("src/a.glot", "src/trend.glot");
    expect([...ws.files.keys()]).toEqual(
      before.map((p) => (p === "src/a.glot" ? "src/trend.glot" : p)),
    );
    expect(ws.active).toBe("src/trend.glot");
    expect(await store.read("src/trend.glot")).toBe("A");
    expect(await store.list()).not.toContain("src/a.glot");
    expect(seen).toEqual(["src/a.glot > src/trend.glot"]);
  });

  it("does not lose an edit that is not saved yet, nor bring the old name back", async () => {
    const { ws, store } = await project();
    ws.update("src/a.glot", "A2");
    expect(ws.saving).toBe(true);
    const done = ws.rename("src/a.glot", "src/c.glot");
    ws.update("src/a.glot", "A3"); // typed while the store works
    await done;
    await ws.flush();
    await new Promise((r) => setTimeout(r, 350));
    expect(await store.read("src/c.glot")).toBe("A3");
    expect(ws.files.get("src/c.glot")).toBe("A3");
    expect(await store.list()).not.toContain("src/a.glot");
    expect(ws.saving).toBe(false);
  });

  it("refuses the name of another file, also in other case", async () => {
    const { ws } = await project();
    await expect(ws.rename("src/a.glot", "src/B.glot")).rejects.toThrow(/already exists/);
    expect(ws.files.get("src/a.glot")).toBe("A");
  });

  it("changes only the case on a disk where both names are one file", async () => {
    const { ws, store } = await project(new CaseBlindStore());
    await ws.rename("src/a.glot", "src/A.glot");
    expect(await store.read("src/A.glot")).toBe("A");
  });
});

it("a deleted file is not written back by an edit made just before", async () => {
  const { ws, store } = await project();
  ws.update("src/a.glot", "A2");
  await ws.remove("src/a.glot");
  await new Promise((r) => setTimeout(r, 350));
  expect(await store.list()).not.toContain("src/a.glot");
});

describe("the name field", () => {
  const files = ["src/a.glot", "src/b.glot", "data/x.csv"];
  const to = (name: string, path = "src/a.glot") => {
    const r = renamedPath(path, name, files);
    return "path" in r ? r.path : null;
  };
  it("keeps the folder and the ending unless they are typed", () => {
    expect(to("trend")).toBe("src/trend.glot");
    expect(to(" my trend v1.2 ")).toBe("src/my trend v1.2.glot");
    expect(to("notes.md")).toBe("src/notes.md");
    expect(to("lib/trend")).toBe("lib/trend.glot");
    expect(to("prices", "data/x.csv")).toBe("data/prices.csv");
    expect(to("a")).toBe("src/a.glot");
    expect(to("xu hướng")).toBe("src/xu hướng.glot");
  });
  it("refuses empty, taken and impossible names", () => {
    for (const bad of ["", "  ", ".glot", "b", "B", "../x", "a:b", "what?", "dir/"])
      expect(to(bad), bad).toBeNull();
  });
});

it("tells what a file declares", () => {
  for (const kind of ["indicator", "strategy", "expert", "library"] as const)
    expect(programKind(FILE_TEMPLATES[kind])).toBe(kind);
  expect(programKind('// strategy "x"\nindicator "y"\n')).toBe("indicator");
});

it("backtests at once only on prices whose costs are known", () => {
  expect(settingsFor("data/sample-bars.csv")?.costs).toMatchObject({ mode: "stated" });
  expect(settingsFor("live/binance_btcusdt_m15.csv")).toBeNull();
});

it("names a chart picture after what it shows", () => {
  const at = new Date("2026-12-25T15:30:10Z");
  expect(snapshotName("BTC/USDT", "M15", at)).toBe("glot-chart_BTC-USDT_M15_2026-12-25_1530.png");
  expect(snapshotName("Dữ liệu mẫu", null, at)).toBe("glot-chart_Du-lieu-mau_2026-12-25_1530.png");
});

import { describe, expect, it, vi } from "vitest";
import { desktop } from "../src/desktop/bridge";
import { DiskStore } from "../src/desktop/disk-store";
import { Workspace } from "../src/workspace/workspace";

/** The shell's folder, with a list of what the page removed. */
function disk(files: Record<string, string>) {
  const removed: string[] = [];
  return {
    files,
    removed,
    skipped: [] as string[],
    async load() {
      return {
        files: Object.entries(this.files).map(([path, content]) => ({ path, content })),
        skipped: this.skipped,
      };
    },
    async write(_: string, path: string, content: string) {
      this.files[path] = content;
    },
    async remove(_: string, path: string) {
      removed.push(path);
      delete this.files[path];
    },
  };
}

describe("desktop bridge", () => {
  it("is there only inside the app", () => {
    expect(desktop({})).toBeNull();
    const facts = { version: "0.1.0", os: "macos", folder: "/Users/a/Glot Studio" };
    expect(desktop({ __GLOT_DESKTOP__: facts })).toBeNull();
    const app = desktop({
      __GLOT_DESKTOP__: facts,
      __TAURI_INTERNALS__: { invoke: async () => undefined },
    });
    expect(app?.folder).toBe("/Users/a/Glot Studio");
  });
});

describe("project files on disk", () => {
  const open = async (files: Record<string, string>) => {
    const d = disk(files);
    const store = new DiskStore(d, "default");
    const ws = new Workspace("browser://default", store, null);
    await ws.load();
    return { d, store, ws };
  };

  it("takes in what another program changed, added and deleted, and deletes nothing itself", async () => {
    const { d, store, ws } = await open({ "a.glot": "1", "b.glot": "1", "c.glot": "1" });
    const edited: string[] = [];
    ws.onEdit((p) => edited.push(p));
    d.files = { "a.glot": "2", "c.glot": "1", "new.glot": "n" };
    const { changed, gone } = await store.outside(ws.files);
    expect(Object.fromEntries(changed)).toEqual({ "a.glot": "2", "new.glot": "n" });
    expect(gone).toEqual(["b.glot"]);
    await ws.takeOutside(changed, gone);
    expect([...ws.files.keys()].sort()).toEqual(["a.glot", "c.glot", "new.glot"]);
    expect(edited).toEqual(["a.glot", "new.glot"]);
    expect(d.removed).toEqual([]);
    expect((await store.outside(ws.files)).changed.size).toBe(0);
  });

  it("keeps an edit that is not saved yet, and a file that only became unreadable", async () => {
    const { d, store, ws } = await open({ "a.glot": "1", "big.csv": "1" });
    vi.useFakeTimers();
    ws.update("a.glot", "mine");
    d.files = { "a.glot": "theirs" };
    d.skipped = ["big.csv"];
    const { changed, gone } = await store.outside(ws.files);
    expect([changed.size, gone.length]).toEqual([0, 0]);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect(d.files["a.glot"]).toBe("mine");
  });

  it("says when a save fails", async () => {
    const { d, ws } = await open({ "a.glot": "1" });
    d.write = async () => Promise.reject("a.glot: No space left on device");
    const said = new Promise<string>((r) => ws.onSaveError(r));
    ws.update("a.glot", "2");
    expect(await said).toContain("No space left");
  });
});

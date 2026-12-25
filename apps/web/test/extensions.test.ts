import { describe, expect, it } from "vitest";
import {
  addedPermissions,
  checkManifest,
  permissionList,
  type Manifest,
} from "../src/extensions/manifest";
import { inRange } from "../src/extensions/host";
import { byPath, readFolder } from "../src/extensions/local";
import { matchesQuery } from "../src/extensions/search";
import { sandboxCsp } from "../src/extensions/runtime";
import { matchesKeybinding } from "../src/ui/extension-commands";
import { replay } from "../src/ui/extension-points";

const base = (): Manifest => ({
  extension: {
    id: "me.tool",
    name: "Tool",
    version: "1.0.0",
    publisher: "me",
    description: "A tool",
    license: "MIT",
    api: "^1.0",
    main: "index.js",
  },
  contributes: { commands: [{ id: "run", title: "Run" }] },
});

describe("extension manifests", () => {
  it("accepts a valid manifest", () => {
    expect(checkManifest(base())).toEqual([]);
  });

  it("refuses ids, APIs and contributions the Studio cannot run", () => {
    const m = base();
    m.extension.id = "other.tool";
    expect(checkManifest(m)).toContain("the id must start with the publisher");
    const n = base();
    n.extension.api = "^2.0";
    expect(checkManifest(n).join()).toMatch(/runs API/);
    const o = base();
    o.contributes.chartOverlays = [{ id: "x", title: "X" }];
    expect(checkManifest(o).join()).toMatch(/chart.overlay/);
    const p = base();
    delete p.extension.main;
    expect(checkManifest(p).join()).toMatch(/need `main`/);
    const q = base();
    q.permissions = { network: ["*.example.com"] };
    expect(checkManifest(q).join()).toMatch(/exact host/);
  });

  it("lists permissions and the ones an update adds", () => {
    const a = base();
    a.permissions = { editor: { read: true } };
    const b = base();
    b.permissions = { editor: { read: true }, network: ["api.example.com"] };
    expect(permissionList(b).map((p) => p.key)).toEqual(["editorRead", "network"]);
    expect(addedPermissions(a, b)).toEqual(["network"]);
    expect(addedPermissions(b, a)).toEqual([]);
  });

  it("lets the sandbox reach only the listed hosts", () => {
    expect(sandboxCsp([])).toContain("connect-src 'none'");
    expect(sandboxCsp(["api.example.com"])).toContain("connect-src https://api.example.com");
  });
});

describe("overlay replay", () => {
  it("runs known calls and skips unknown calls, odd values and unbalanced restores", () => {
    const calls: string[] = [];
    const props: Record<string, unknown> = {};
    const ctx = new Proxy(props, {
      get:
        (_t, k: string) =>
        (...a: unknown[]) =>
          calls.push(`${k}(${a.join(",")})`),
      set: (_t, k: string, v) => ((props[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    replay(ctx, [
      ["=fillStyle", "rgba(0,0,0,0.1)"],
      ["=filter", "blur(4px)"],
      ["fillRect", 1, 2, 3, 4],
      ["drawImage", 1],
      ["moveTo", { x: 1 }],
      ["restore"],
      ["save"],
    ]);
    expect(props.fillStyle).toBe("rgba(0,0,0,0.1)");
    expect(props.filter).toBeUndefined();
    expect(calls).toEqual(["fillRect(1,2,3,4)", "save()", "restore()"]);
  });
});

describe("candle range", () => {
  it("keeps bars inside the range, both ends included", () => {
    const bars = [1, 2, 3].map((time) => ({ time }));
    expect(inRange(bars, { from: 2, to: 3 })).toEqual([{ time: 2 }, { time: 3 }]);
    expect(inRange(bars, null)).toHaveLength(3);
    expect(inRange(bars, { from: "2" })).toHaveLength(3);
  });
});

describe("keybindings", () => {
  const press = (code: string, mods: Partial<KeyboardEvent> = {}) => ({
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    code,
    ...mods,
  });
  it("needs exactly the keys of the binding", () => {
    const e = press("KeyR", { ctrlKey: true, altKey: true });
    expect(matchesKeybinding(e, "ctrl+alt+r", false)).toBe(true);
    expect(matchesKeybinding(e, "ctrl+r", false)).toBe(false);
    expect(matchesKeybinding(e, "ctrl+alt+shift+r", false)).toBe(false);
    expect(matchesKeybinding(press("Digit1", { ctrlKey: true }), "ctrl+1", false)).toBe(true);
  });
  it("reads ctrl as Command on a Mac", () => {
    const e = press("KeyR", { metaKey: true, altKey: true });
    expect(matchesKeybinding(e, "ctrl+alt+r", true)).toBe(true);
    expect(matchesKeybinding(e, "ctrl+alt+r", false)).toBe(false);
    expect(matchesKeybinding(e, "cmd+alt+r", false)).toBe(true);
  });
  it("leaves characters typed with AltGr alone", () => {
    const e = press("KeyR", { ctrlKey: true, altKey: true, getModifierState: () => true });
    expect(matchesKeybinding(e, "ctrl+alt+r", false)).toBe(false);
  });
});

describe("load from a folder", () => {
  const TOML = `[extension]
id = "me.tool"
name = "Tool"
version = "1.0.0"
publisher = "me"
description = "A tool"
license = "MIT"
api = "^1.0"
main = "index.js"

[[contributes.commands]]
id = "run"
title = "Run"
`;
  const folder = (files: Record<string, string>) =>
    byPath(
      Object.entries(files).map(([path, text]) => {
        const f = new File([text], path.split("/").pop()!);
        Object.defineProperty(f, "webkitRelativePath", { value: `picked/${path}` });
        return f;
      }),
    );
  it("reads the files the manifest names", async () => {
    const entry = await readFolder(
      folder({ "glot-extension.toml": TOML, "index.js": "1", "src/x.ts": "2" }),
    );
    expect([...entry.local!.keys()]).toEqual(["index.js"]);
  });
  it("names what is wrong", async () => {
    await expect(readFolder(folder({}))).rejects.toThrow(/glot-extension.toml is missing/);
    await expect(readFolder(folder({ "glot-extension.toml": TOML }))).rejects.toThrow(
      /index.js: missing/,
    );
    const future = TOML.replace("^1.0", "^1.7");
    await expect(
      readFolder(folder({ "glot-extension.toml": future, "index.js": "1" })),
    ).rejects.toThrow(/runs API/);
    const trade = `${TOML}\n[permissions]\norders.place = true\n`;
    await expect(
      readFolder(folder({ "glot-extension.toml": trade, "index.js": "1" })),
    ).rejects.toThrow(/permissions/);
  });
});

describe("extension search", () => {
  const find = (q: string) =>
    matchesQuery(base(), q, (k) => (k === "commands" ? "Lệnh trong Studio" : k));

  it("matches every word in any order, without accents", () => {
    expect(find("")).toBe(true);
    expect(find("  ")).toBe(true);
    expect(find("RUN tool")).toBe(true);
    expect(find("lenh")).toBe(true);
    expect(find("tool theme")).toBe(false);
  });
});

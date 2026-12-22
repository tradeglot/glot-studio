import { describe, expect, it } from "vitest";
import {
  addedPermissions,
  checkManifest,
  permissionList,
  type Manifest,
} from "../src/extensions/manifest";
import { sandboxCsp } from "../src/extensions/runtime";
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

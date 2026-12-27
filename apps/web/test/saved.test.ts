import { describe, expect, it } from "vitest";
import { saveCode, savedPath, scriptTitle } from "../src/library/saved";
import { reportOf } from "../src/trader/answer-report";
import { cardsOf } from "../src/trader/talk";
import { MemoryStore } from "../src/workspace/store";
import { Workspace } from "../src/workspace/workspace";

const SOURCE =
  'glot 0.3\n\nindicator "RSI zones" (overlay = false)\nplot(ta.rsi(close, 14), "RSI")\n';
const code = { name: "rsi-zones.glot", source: SOURCE };
const card = (extra: object = {}) => ({
  kind: "report",
  title: "Glot code",
  subtitle: "rsi-zones.glot",
  blocks: [
    { type: "text", title: "rsi-zones.glot", text: SOURCE },
    { type: "links", title: "Try it", items: [{ title: "Open", url: "https://example.com" }] },
  ],
  code: { ...code, ok: true, url: "https://example.com" },
  ...extra,
});

async function project(): Promise<Workspace> {
  const ws = new Workspace("browser://test", new MemoryStore(), null);
  await ws.load();
  return ws;
}

describe("code from the chat", () => {
  it("is saved once, without leaving the open file", async () => {
    const ws = await project();
    const before = ws.active;
    expect(savedPath(ws, code)).toBeNull();
    expect(await saveCode(ws, code)).toBe("src/rsi-zones.glot");
    expect(ws.active).toBe(before);
    expect(savedPath(ws, code)).toBe("src/rsi-zones.glot");
    const files = ws.files.size;
    expect(await saveCode(ws, code, true)).toBe("src/rsi-zones.glot");
    expect(ws.files.size).toBe(files);
    expect(ws.active).toBe("src/rsi-zones.glot");
  });

  it("never replaces a file of the same name, and finds a renamed one", async () => {
    const ws = await project();
    await ws.create("src/rsi-zones.glot", "glot 0.3\n// mine\n", false);
    expect(await saveCode(ws, code)).toBe("src/rsi-zones-2.glot");
    expect(ws.files.get("src/rsi-zones.glot")).toContain("// mine");
    await ws.rename("src/rsi-zones-2.glot", "src/my-rsi.glot");
    expect(savedPath(ws, code)).toBe("src/my-rsi.glot");
  });

  it("is called by the name the program gives itself", () => {
    expect(scriptTitle("src/a.glot", SOURCE)).toBe("RSI zones");
    expect(scriptTitle("src/a.glot", "")).toBe("a.glot");
  });
});

describe("the hub's code card", () => {
  it("keeps the program whole and drops the blocks made for older apps", () => {
    const r = reportOf(card())!;
    expect(r.code).toEqual({ ...code, ok: true });
    expect(r.blocks).toEqual([]);
  });

  it("refuses a file name with a folder in it, and an empty program is no program", () => {
    const named = reportOf(card({ code: { ...code, name: "../../x.glot" } }))!;
    expect(named.code).toEqual({ name: "strategy.glot", source: SOURCE, ok: false });
    const empty = reportOf(card({ code: { ...code, source: " " } }))!;
    expect(empty.code).toBeUndefined();
    expect(empty.blocks).toHaveLength(2);
  });

  it("keeps the card that says what the code does as well", () => {
    const says = {
      kind: "report",
      title: "What it does",
      blocks: [{ type: "text", text: "Buys." }],
    };
    expect(cardsOf([card(), says]).map((c) => c.kind)).toEqual(["report", "report"]);
  });
});

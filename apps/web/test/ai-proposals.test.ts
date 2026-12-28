import type { EngineClient, FileChange } from "@glot-studio/engine-client";
import { describe, expect, it } from "vitest";
import { GLOT_EXAMPLE, GLOT_NOTES } from "../src/ai/glot-notes";
import { MAX_RETURNS, type ProposedEdit } from "../src/ai/proposals";
import { ToolRunner } from "../src/ai/tools";
import type { Workspace } from "../src/workspace/workspace";

/** An engine whose compiler rejects every line that holds "bad". */
function setup(files: Record<string, string> = { "src/a.glot": "glot 0.3\nlet x = 1" }) {
  const engineFiles = new Map(Object.entries(files));
  const engine = {
    filesChanged: async (changes: FileChange[]) => {
      for (const c of changes)
        if ("deleted" in c) engineFiles.delete(c.path);
        else engineFiles.set(c.path, c.content);
    },
    check: async ([p]: string[]) => ({
      diagnostics: engineFiles
        .get(p!)!
        .split("\n")
        .flatMap((l, i) =>
          l.includes("bad")
            ? [
                {
                  file: p!,
                  range: { startLine: i + 1, startColumn: 1, endLine: i + 1, endColumn: 2 },
                  severity: "error" as const,
                  code: "GLT-E0802",
                  message: "compares px with dist",
                },
              ]
            : [],
        ),
    }),
  } as unknown as EngineClient;
  const shown: ProposedEdit[] = [];
  const ws = { files: new Map(Object.entries(files)) } as unknown as Workspace;
  const tools = new ToolRunner({ ws, engine, propose: (e) => shown.push(e) });
  return { tools, shown, ws, engine, engineFiles };
}

const write = (path: string, content: string) => ({ path, summary: "s", content });

describe("write_file", () => {
  it("proposes a new file without saving it", async () => {
    const { tools, shown, ws, engineFiles } = setup();
    const out = await tools.run("write_file", write("/src/ema.glot", "glot 0.3"));
    expect(out.isError).toBe(false);
    expect(out.content).toContain("no errors");
    expect(shown).toEqual([
      { path: "src/ema.glot", summary: "s", before: "", after: "glot 0.3", created: true },
    ]);
    expect(ws.files.has("src/ema.glot")).toBe(false);
    expect([...engineFiles.keys()]).toEqual(["src/a.glot"]);
  });

  it("refuses a name that is taken in other letters, a path outside, and other file kinds", async () => {
    const { tools, shown } = setup();
    for (const p of ["src/A.glot", "../x.glot", "data/new.csv"])
      expect((await tools.run("write_file", write(p, "glot 0.3"))).isError).toBe(true);
    expect(shown).toEqual([]);
  });
});

describe("what the code does", () => {
  it("comes with the proposal, read from the new content", async () => {
    const { tools, shown, engine, engineFiles } = setup();
    engine.explain = async (file) => {
      const text = `\`${engineFiles.get(file)!}\``;
      const lines = [{ role: "other", line: 1, text, when: [], details: [] }];
      return { file, lang: "en", kind: "indicator", title: "", lines, unread: [], text };
    };
    await tools.run("write_file", write("src/ema.glot", "let y = 2"));
    expect(shown[0]!.explained?.lines[0]!.text).toBe("`let y = 2`");
    expect([...engineFiles.keys()]).toEqual(["src/a.glot"]);
  });
});

describe("code that does not compile", () => {
  it("goes back to the model, which fixes its draft with apply_edit", async () => {
    const { tools, shown } = setup();
    const out = await tools.run("write_file", write("src/ema.glot", "glot 0.3\nbad"));
    expect(out.isError).toBe(true);
    expect(out.content).toContain("line 2: GLT-E0802 compares px with dist");
    expect(shown).toEqual([]);

    const read = await tools.run("read_file", { path: "src/ema.glot" });
    expect(read.content).toContain("bad");
    const check = await tools.run("compile_check", { path: "src/ema.glot" });
    expect(JSON.parse(check.content)).toMatchObject({ ok: false });

    const edits = [{ old: "bad", new: "good" }];
    const fix = await tools.run("apply_edit", { path: "src/ema.glot", summary: "fix", edits });
    expect(fix.isError).toBe(false);
    expect(shown[0]).toMatchObject({ after: "glot 0.3\ngood", created: true });
    expect(shown[0]!.errors).toBeUndefined();
  });

  it("is shown with its errors once the model has had its tries", async () => {
    const { tools, shown } = setup();
    for (let i = 0; i < MAX_RETURNS; i++)
      expect((await tools.run("write_file", write("src/a.glot", `bad ${i}`))).isError).toBe(true);
    const last = await tools.run("write_file", write("src/a.glot", "bad"));
    expect(last.isError).toBe(false);
    expect(last.content).toContain("still has errors");
    expect(shown[0]).toMatchObject({ errors: ["line 1: GLT-E0802 compares px with dist"] });
  });

  it("forgets a draft on a new request, and when the user edits the file", async () => {
    const { tools, ws } = setup();
    const read = async () => (await tools.run("read_file", { path: "src/a.glot" })).content;
    await tools.run("write_file", write("src/a.glot", "bad"));
    expect(await read()).toContain("bad");
    ws.files.set("src/a.glot", "mine");
    expect(await read()).toContain("mine");
    await tools.run("write_file", write("src/a.glot", "bad"));
    tools.begin();
    expect(await read()).toContain("mine");
  });
});

describe("the Glot reference", () => {
  it("tells the model that a plain number risks the whole account", () => {
    expect(GLOT_NOTES).toContain("`risk_pct(1%)`, `input risk = 1%`");
    expect(GLOT_EXAMPLE).not.toMatch(/_pct\((?![\d.]+%\))/);
  });
});

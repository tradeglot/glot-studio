import { describe, expect, it } from "vitest";
import { applyHunks, lineDiff } from "../src/ai/diff";
import { Agent, type AgentEvent } from "../src/ai/agent";
import { MockProvider } from "../src/ai/provider";
import { ToolRunner, TOOLS, type ProposedEdit } from "../src/ai/tools";
import type { Workspace } from "../src/workspace/workspace";

const before = 'glot 0.3\nindicator "A"\nlet x = 1\nplot(x)';

describe("lineDiff", () => {
  it("finds separate hunks and applies only the chosen ones", () => {
    const after = 'glot 0.3\n// header\nindicator "A"\nlet x = 2\nplot(x)';
    const hunks = lineDiff(before, after);
    expect(hunks).toHaveLength(2);
    expect(hunks[0]).toMatchObject({ oldStart: 1, oldLines: [], newLines: ["// header"] });
    expect(hunks[1]).toMatchObject({ oldLines: ["let x = 1"], newLines: ["let x = 2"] });
    expect(applyHunks(before, hunks, new Set([0, 1]))).toBe(after);
    expect(applyHunks(before, hunks, new Set([1]))).toBe(before.replace("x = 1", "x = 2"));
    expect(applyHunks(before, hunks, new Set())).toBe(before);
  });

  it("returns no hunks for equal text", () => {
    expect(lineDiff(before, before)).toEqual([]);
  });
});

function runner(proposed: ProposedEdit[]) {
  const ws = { files: new Map([["src/a.glot", before]]) } as unknown as Workspace;
  return new ToolRunner({ ws, engine: null, propose: (e) => proposed.push(e) });
}

describe("ToolRunner", () => {
  it("offers no trading tools", () => {
    const names = TOOLS.map((t) => t.name).join(" ");
    expect(names).not.toMatch(/order|trade|deploy|publish|account|broker/);
  });

  it("apply_edit proposes and never saves", async () => {
    const proposed: ProposedEdit[] = [];
    const out = await runner(proposed).run("apply_edit", {
      path: "src/a.glot",
      summary: "s",
      edits: [{ old: "let x = 1", new: "let x = 2" }],
    });
    expect(out.isError).toBe(false);
    expect(proposed[0]!.after).toContain("let x = 2");
  });

  it("apply_edit rejects missing or ambiguous text", async () => {
    const r = runner([]);
    const miss = await r.run("apply_edit", {
      path: "src/a.glot",
      summary: "",
      edits: [{ old: "nope", new: "" }],
    });
    expect(miss).toMatchObject({ isError: true });
    const many = await r.run("apply_edit", {
      path: "src/a.glot",
      summary: "",
      edits: [{ old: "x", new: "y" }],
    });
    expect(many.content).toMatch(/occurs \d+ times/);
  });

  it("start_backtest requires costs", async () => {
    const out = await runner([]).run("start_backtest", {
      path: "src/a.glot",
      data_file: "src/a.glot",
    });
    expect(out.content).toMatch(/GLT-E1201|engine/);
  });
});

describe("Agent with the mock provider", () => {
  it("reads, proposes an edit, then answers", async () => {
    const proposed: ProposedEdit[] = [];
    const agent = new Agent(new MockProvider(() => "src/a.glot"), runner(proposed));
    const events: string[] = [];
    await agent.ask("hi", (e) => events.push(e.kind), new AbortController().signal);
    expect(events).toEqual(["tool", "tool-result", "tool", "tool-result", "text"]);
    expect(proposed[0]!.after.split("\n")[1]).toBe("// Reviewed with the AI assistant");
  });

  it("answer-only reads and answers in words, with no proposal", async () => {
    const proposed: ProposedEdit[] = [];
    const agent = new Agent(new MockProvider(() => "src/a.glot"), runner(proposed));
    const events: string[] = [];
    const signal = new AbortController().signal;
    await agent.ask("explain", (e) => events.push(e.kind), signal, true);
    expect(events).toEqual(["tool", "tool-result", "text"]);
    expect(proposed).toHaveLength(0);
    expect(JSON.stringify(agent.history[0])).toContain("[answer-only]");
  });

  it("answer-only refuses edit tools the model calls anyway", async () => {
    const proposed: ProposedEdit[] = [];
    const calls = [
      { name: "apply_edit", input: { path: "src/a.glot", summary: "x", edits: [] } },
    ].map((c, i) => ({ type: "tool_use", id: `t${i}`, ...c }));
    let step = 0;
    const provider = {
      label: "Test",
      model: "test",
      send: async () =>
        step++ === 0
          ? { content: calls, stopReason: "tool_use", model: "test" }
          : { content: [{ type: "text", text: "ok" }], stopReason: "end_turn", model: "test" },
    };
    const agent = new Agent(provider, runner(proposed));
    const results: string[] = [];
    const onEvent = (e: AgentEvent) => e.kind === "tool-result" && results.push(e.content);
    await agent.ask("explain", onEvent, new AbortController().signal, true);
    expect(proposed).toHaveLength(0);
    expect(results[0]).toMatch(/cannot accept edits/);
  });
});

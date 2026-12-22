import { describe, expect, it } from "vitest";
import { EngineClient, InProcessTransport } from "@glot-studio/engine-client";
import { createMockEngine, MOCK_ENGINE_VERSION } from "../src";
import { MockLsp } from "../src/lsp";

async function started() {
  const client = new EngineClient(new InProcessTransport(createMockEngine()));
  await client.start({ name: "test", version: "0" });
  await client.openWorkspace("mem://t");
  return client;
}

describe("mock engine", () => {
  it("answers initialize with the mock version", async () => {
    const client = new EngineClient(new InProcessTransport(createMockEngine()));
    expect((await client.start({ name: "t", version: "0" })).engineVersion).toBe(
      MOCK_ENGINE_VERSION,
    );
  });

  it("reports GLT-E0001 from compile/check", async () => {
    const client = await started();
    await client.filesChanged([{ path: "a.glot", content: "glot 0.3\nlet = 1\n" }]);
    const r = await client.check(["a.glot"]);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]).toMatchObject({ code: "GLT-E0001", range: { startLine: 2 } });
  });

  it("publishes LSP diagnostics on didOpen", async () => {
    const client = await started();
    const out = (await client.lsp({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: { uri: "file:///a.glot", languageId: "glot", version: 1, text: "x" },
      },
    })) as any[];
    expect(out[0].method).toBe("textDocument/publishDiagnostics");
    expect(out[0].params.diagnostics[0].code).toBe("GLT-E0001");
  });
});

describe("mock backtest", () => {
  const csv = [
    "time,open,high,low,close",
    ...Array.from({ length: 200 }, (_, i) => {
      const c = (100 + 10 * Math.sin(i / 8)).toFixed(2);
      return `${i * 3600000},${c},${c},${c},${c}`;
    }),
  ].join("\n");

  it("needs costs (GLT-E1201) and then returns a glot-report", async () => {
    const client = await started();
    await client.filesChanged([
      { path: "s.glot", content: 'glot 0.3\nstrategy "x"\n' },
      { path: "d.csv", content: csv },
    ]);
    const data = { dataset: "d", symbol: "X", timeframe: "1h", from: 0, to: 1e12 };
    await client.importData({ file: "d.csv", dataset: "d", symbol: "X" });
    const e = await client.backtest({ entry: "s.glot", data }).catch((x) => x);
    expect(e.glt).toBe("GLT-E1201");
    await client.importData({
      file: "d.csv",
      dataset: "d",
      symbol: "X",
      profile: { costs: "none" },
    });
    const r = (await client.backtest({ entry: "s.glot", data })).report as any;
    expect(r.schema).toBe("glot-report/1.0");
    expect(r.trades.length).toBeGreaterThan(0);
    expect(r.segments.outOfSample).toBeDefined();
  });
});

describe("mock debugger", () => {
  it("launches over an imported dataset and inspects bars", async () => {
    const client = await started();
    await client.filesChanged([
      { path: "i.glot", content: "glot 0.3\n" },
      { path: "d.csv", content: "time,open,high,low,close\n1,1,1,1,1\n2,2,2,2,2\n" },
    ]);
    await client.importData({
      file: "d.csv",
      dataset: "d",
      symbol: "X",
      profile: { costs: "none" },
    });
    const launch = (await client.dap({
      seq: 1,
      type: "request",
      command: "launch",
      arguments: { program: "i.glot", dataset: "d" },
    })) as any[];
    expect(launch[0].success).toBe(true);
    expect(launch[1].event).toBe("stopped");
    const r = (await client.dap({
      seq: 2,
      type: "request",
      command: "inspectAtBar",
      arguments: { bar: 1 },
    })) as any[];
    expect(r[0].body.plots.close).toBe("2");
  });
});

describe("MockLsp editing", () => {
  const uri = "file:///a.glot";
  const open = () => {
    const l = new MockLsp();
    l.handle({
      method: "textDocument/didOpen",
      params: { textDocument: { uri, text: 'indicator "x"\nlet foo = close  \nplot(foo)\n' } },
    });
    return l;
  };
  const ask = (l: MockLsp, method: string, params: Record<string, unknown>) =>
    l.handle({ id: 1, method, params: { textDocument: { uri }, ...params } })[0] as {
      result?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
      error?: { code: number };
    };
  it("finds the definition and renames every use", () => {
    const l = open();
    const pos = { position: { line: 2, character: 6 } };
    expect(ask(l, "textDocument/definition", pos).result.range.start).toEqual({
      line: 1,
      character: 4,
    });
    const r = ask(l, "textDocument/rename", { ...pos, newName: "bar" }).result;
    expect(r.changes[uri]).toHaveLength(2);
    expect(ask(l, "textDocument/rename", { ...pos, newName: "let" }).error?.code).toBe(-32803);
  });
  it("formats trailing spaces and offers the header quick fix", () => {
    const l = open();
    expect(ask(l, "textDocument/formatting", {}).result[0].newText).toContain("let foo = close\n");
    expect(ask(l, "textDocument/codeAction", {}).result[0].title).toContain("glot 0.3");
  });
});

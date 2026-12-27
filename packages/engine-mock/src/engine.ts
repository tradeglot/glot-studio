// Mock Glot engine for tests and for running the Studio without the closed WASM engine.
// Mirrors the G1 method shapes of the engine's engine (crates/glot-engine/CLAUDE.md).
import { ErrorCode, type EngineHandle, type RpcMessage } from "@glot-studio/engine-client";
import { mockMonteCarlo, mockOptimize, mockRepaint, mockWalkForward } from "./analysis";
import { mockProfile, mockTestList, mockTestRun } from "./testing";
import { mockReport, parseBars, type MockDataset } from "./backtest";
import { MockDebugger } from "./debug";
import { MockLsp } from "./lsp";
import { mockParse } from "./syntax";
import { mockPack } from "./package";

export const MOCK_ENGINE_VERSION = "0.0.0-mock";

type Params = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function createMockEngine(): EngineHandle {
  let initialized = false;
  let root: string | null = null;
  const files = new Map<string, string>();
  const lsp = new MockLsp();
  const datasets = new Map<string, MockDataset>();
  let runs = 0;
  const dap = new MockDebugger(files, (name) => datasets.get(name)?.file);

  /** The dataset, bars and source of a `backtest/run`-shaped request, with its checks. */
  function job(p: Params) {
    const ds = datasets.get(p.data?.dataset);
    if (!ds) throw err(ErrorCode.DataUnavailable, `dataset \`${p.data?.dataset}\` is not imported`);
    if (ds.profile.costs !== "none" && ds.profile.spread === undefined) {
      throw {
        code: ErrorCode.InvalidParams,
        message: "no cost profile for this data",
        data: { glt: "GLT-E1201" },
      };
    }
    const source = files.get(p.entry) ?? "";
    const e = mockParse(source);
    if (e) throw { code: ErrorCode.CompileFailed, message: e.message, data: { glt: "GLT-E0001" } };
    return { ds, source, bars: parseBars(files.get(ds.file)!) };
  }

  function dispatch(method: string, p: Params): unknown {
    if (method === "engine/initialize") {
      return {
        protocolVersion: "1.0",
        engineVersion: MOCK_ENGINE_VERSION,
        capabilities: { methods: [], threads: false, simd: false },
      };
    }
    if (method === "engine/initialized") {
      initialized = true;
      return null;
    }
    if (!initialized) throw err(ErrorCode.ServerNotInitialized, "send engine/initialize first");
    if (method === "lsp/message") return { messages: lsp.handle(p.message) };
    if (method === "engine/shutdown" || method === "engine/exit") return null;
    if (method === "workspace/open") {
      root = p.root;
      files.clear();
      return { root, files: 0 };
    }
    if (!root) throw err(ErrorCode.WorkspaceNotOpen, "call workspace/open first");
    switch (method) {
      case "workspace/files.changed":
        for (const c of p.changes) {
          if (c.deleted) files.delete(c.path);
          else files.set(c.path, c.content);
        }
        return null;
      case "compile/check":
        return { diagnostics: p.files.flatMap((f: string) => check(f, files.get(f))) };
      case "compile/explain":
        return explain(p.file, files.get(p.file), p.lang);
      case "debug/dap":
        return { messages: dap.handle(p.message) };
      case "data/import": {
        const csv = files.get(p.file);
        if (csv === undefined)
          throw err(ErrorCode.InvalidParams, `\`${p.file}\` is not in the workspace`);
        const bars = parseBars(csv);
        datasets.set(p.dataset, { file: p.file, symbol: p.symbol, profile: p.profile ?? {} });
        return {
          dataset: p.dataset,
          bars: bars.time.length,
          from: bars.time[0],
          to: bars.time.at(-1),
          timeframe: "1h",
        };
      }
      case "backtest/run": {
        const j = job(p);
        const report = mockReport(p.entry, j.ds, j.bars, p.split?.inSamplePct ?? 70);
        return { runId: `run-${++runs}`, report };
      }
      case "backtest/optimize": {
        const j = job(p);
        return mockOptimize(p.entry, j.ds, j.bars, p);
      }
      case "backtest/walkForward": {
        const j = job(p);
        return mockWalkForward(p.entry, j.ds, j.bars, p);
      }
      case "backtest/repaintCheck": {
        const j = job(p);
        return mockRepaint(j.source, j.bars, p);
      }
      case "profile/run": {
        const j = job(p);
        return mockProfile(j.source, j.bars.time);
      }
      case "package/pack": {
        const source = files.get(p.entry);
        if (source === undefined)
          throw err(ErrorCode.InvalidParams, `\`${p.entry}\` is not in the workspace`);
        return mockPack(p as never, source);
      }
      case "backtest/monteCarlo":
        return mockMonteCarlo(p);
      case "test/list":
      case "test/run": {
        const source = files.get(p.entry);
        if (source === undefined)
          throw err(ErrorCode.InvalidParams, `\`${p.entry}\` is not in the workspace`);
        const e = mockParse(source);
        if (e)
          throw { code: ErrorCode.CompileFailed, message: e.message, data: { glt: "GLT-E0001" } };
        return method === "test/list"
          ? mockTestList(p.entry, source)
          : mockTestRun(p.entry, source, p.name);
      }
    }
    throw err(ErrorCode.MethodNotFound, `\`${method}\` is not served by this engine`);
  }

  function handle(msg: RpcMessage): RpcMessage | null {
    const m = msg as { id?: number; method: string; params?: Params };
    try {
      const result = dispatch(m.method, m.params ?? {});
      return m.id === undefined ? null : { jsonrpc: "2.0", id: m.id, result };
    } catch (e) {
      if (m.id === undefined) return null;
      const body = e as { code: number; message: string; data?: { glt?: string } };
      return {
        jsonrpc: "2.0",
        id: m.id,
        error: { code: body.code, message: body.message, data: body.data },
      };
    }
  }

  return { handle };
}

function check(file: string, text: string | undefined) {
  if (text === undefined) throw err(ErrorCode.InvalidParams, `\`${file}\` is not in the workspace`);
  const e = mockParse(text);
  if (!e) return [];
  return [
    {
      file,
      range: { startLine: e.line, startColumn: e.col, endLine: e.line, endColumn: e.col + 1 },
      severity: "error",
      code: "GLT-E0001",
      message: e.message,
    },
  ];
}

/** The mock has no words: it lists the statements that trade or draw as code (`compile/explain`). */
function explain(file: string, text: string | undefined, lang: string) {
  const [error] = check(file, text);
  if (error) throw err(ErrorCode.CompileFailed, error.message);
  const [, kind = "indicator", title = file] =
    /^(indicator|strategy|expert)\s+"([^"]*)"/m.exec(text!) ?? [];
  const lines = text!.split("\n").flatMap((l, i) => {
    const role = /^\s*trade\.(buy|sell)/.test(l) ? "entry" : /^\s*plot\(/.test(l) ? "draw" : null;
    return role ? [{ role, line: i + 1, text: `\`${l.trim()}\``, when: [], details: [] }] : [];
  });
  return {
    file,
    lang: lang === "vi" ? "vi" : "en",
    kind,
    title,
    lines,
    unread: lines.map((l) => l.text.slice(1, -1)),
    text: lines.map((l) => `- ${l.text}.\n`).join(""),
  };
}

function err(code: number, message: string) {
  return { code, message };
}

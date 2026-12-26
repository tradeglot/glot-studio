// Tools the AI panel offers the model. Same names and meaning as glot-mcp, but
// addressed by workspace path and served by the in-browser engine. No tool places, confirms
// or deploys orders, or reads account data .
import type { EngineClient } from "@glot-studio/engine-client";
import { runBacktest, type BacktestConfig, type RunResult } from "../backtest/config";
import type { SegmentMetrics } from "../backtest/report";
import type { Workspace } from "../workspace/workspace";
import { Proposals, type ProposedEdit } from "./proposals";

export type { ProposedEdit } from "./proposals";

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
}

const path = { type: "string", description: "workspace path, for example src/ema-cross.glot" };

/** Tools that propose a change to a file; an answer-only request refuses them. */
export const EDIT_TOOLS: ReadonlySet<string> = new Set(["apply_edit", "write_file"]);

/** Starts the Studio note of an answer-only request (a phone cannot accept edits). */
export const ANSWER_ONLY = "[answer-only]";

export const TOOLS: ToolDef[] = [
  {
    name: "list_files",
    description: "List the files of the open project.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "read_file",
    description:
      "Read one file of the open project. A CSV data file comes back as its size, header and a few rows.",
    input_schema: { type: "object", properties: { path }, required: ["path"] },
  },
  {
    name: "compile_check",
    description: "Check a Glot file; returns diagnostics with GLT- codes (empty when it compiles).",
    input_schema: { type: "object", properties: { path }, required: ["path"] },
  },
  {
    name: "apply_edit",
    description:
      "Propose exact-text edits to a file. The user sees a diff and accepts or rejects each hunk; nothing is saved until they accept. The code is compiled first: with errors it comes back to you as a draft to fix. Each `old` must occur exactly once.",
    input_schema: {
      type: "object",
      properties: {
        path,
        summary: { type: "string", description: "one sentence on what the change does" },
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: { old: { type: "string" }, new: { type: "string" } },
            required: ["old", "new"],
          },
        },
      },
      required: ["path", "summary", "edits"],
    },
  },
  {
    name: "write_file",
    description:
      "Propose a new file (a path not in the project yet, for example src/ema-zones.glot) or a full rewrite of an existing one. The user accepts or rejects it; nothing is saved until they accept. The code is compiled first: with errors it comes back to you as a draft to fix with apply_edit.",
    input_schema: {
      type: "object",
      properties: {
        path,
        summary: { type: "string", description: "one sentence on what the file does" },
        content: { type: "string", description: "the complete file text" },
      },
      required: ["path", "summary", "content"],
    },
  },
  {
    name: "start_backtest",
    description:
      'Backtest a Glot strategy on a CSV file of the project (70/30 in-sample/out-of-sample split). Costs are required: spread, slippage (price units) and commissionPct, or costs = "none". Returns a handle and the summary.',
    input_schema: {
      type: "object",
      properties: {
        path,
        data_file: { type: "string", description: "CSV file in the project" },
        symbol: { type: "string" },
        costs: {
          description: '"none" or {spread, slippage, commissionPct}',
          anyOf: [
            { type: "string", enum: ["none"] },
            {
              type: "object",
              properties: {
                spread: { type: "number" },
                slippage: { type: "number" },
                commissionPct: { type: "number" },
              },
              required: ["spread", "slippage", "commissionPct"],
            },
          ],
        },
      },
      required: ["path", "data_file", "costs"],
    },
  },
  {
    name: "get_backtest",
    description: "Fetch the summary and trades of an earlier backtest by its handle.",
    input_schema: {
      type: "object",
      properties: { handle: { type: "string" } },
      required: ["handle"],
    },
  },
];

export interface ToolContext {
  ws: Workspace;
  engine: EngineClient | null;
  /** Shows the change as a diff for Accept / Reject; never saves it. */
  propose: (edit: ProposedEdit) => void;
  onBacktest?: (entry: string, result: RunResult) => void;
  /** Read-only tools from MCP servers the user added (`mcp_<server>_<tool>`). */
  external?: {
    defs(): ToolDef[];
    has(name: string): boolean;
    call(name: string, args: Args): Promise<ToolOutcome>;
  };
}

export interface ToolOutcome {
  content: string;
  isError: boolean;
}

type Args = Record<string, unknown>;

export class ToolRunner {
  private runs = new Map<string, RunResult>();

  private readonly proposals: Proposals;

  constructor(private readonly ctx: ToolContext) {
    this.proposals = new Proposals(ctx.ws.files, ctx.engine, (e) => ctx.propose(e));
  }

  /** Called when the user sends a new request. */
  begin(): void {
    this.proposals.begin();
  }

  /** The Studio's own tools, then the user's MCP server tools. */
  defs(): ToolDef[] {
    return [...TOOLS, ...(this.ctx.external?.defs() ?? [])];
  }

  async run(name: string, args: Args): Promise<ToolOutcome> {
    const ext = this.ctx.external;
    if (ext?.has(name) && !TOOLS.some((t) => t.name === name)) return ext.call(name, args);
    try {
      return { content: JSON.stringify(await this.dispatch(name, args)), isError: false };
    } catch (e) {
      return { content: e instanceof Error ? e.message : String(e), isError: true };
    }
  }

  private async dispatch(name: string, a: Args): Promise<unknown> {
    const { ws } = this.ctx;
    switch (name) {
      case "list_files":
        return { files: [...ws.files.keys()] };
      case "read_file":
        return readable(str(a, "path"), this.latest(str(a, "path")));
      case "compile_check": {
        const p = str(a, "path");
        const draft = this.proposals.draft(p);
        if (draft === undefined) this.file(p);
        const diagnostics =
          (draft === undefined ? null : await this.proposals.check(p, draft)) ??
          (await this.engine().check([p])).diagnostics;
        return { path: p, ok: !diagnostics.some((d) => d.severity === "error"), diagnostics };
      }
      case "apply_edit":
        return this.applyEdit(a);
      case "write_file":
        return this.proposals.submit(str(a, "path"), String(a.summary ?? ""), str(a, "content"));
      case "start_backtest":
        return this.backtest(a);
      case "get_backtest": {
        const r = this.runs.get(str(a, "handle"));
        if (!r) throw new Error("unknown handle: run start_backtest again");
        return { ...summarize(r), trades: r.report.trades.slice(0, 50) };
      }
      default:
        throw new Error(`unknown tool ${name}`);
    }
  }

  private applyEdit(a: Args): Promise<unknown> {
    const p = str(a, "path");
    const edits = Array.isArray(a.edits) ? (a.edits as Args[]) : [];
    if (edits.length === 0) throw new Error("missing array argument `edits`");
    let after = this.latest(p);
    edits.forEach((e, i) => {
      const old = str(e, "old");
      const count = old === "" ? 0 : after.split(old).length - 1;
      if (count === 0) throw new Error(`edit ${i + 1}: \`old\` text not found`);
      if (count > 1) throw new Error(`edit ${i + 1}: \`old\` occurs ${count} times; add context`);
      after = after.replace(old, () => str(e, "new"));
    });
    return this.proposals.submit(p, String(a.summary ?? ""), after);
  }

  private async backtest(a: Args): Promise<unknown> {
    const entry = str(a, "path");
    const dataFile = str(a, "data_file");
    this.file(entry);
    this.file(dataFile);
    const c = a.costs as Args | string | undefined;
    if (c === undefined) throw new Error('GLT-E1201: costs are required (or costs = "none")');
    const costs: BacktestConfig["costs"] =
      c === "none"
        ? { mode: "none" }
        : {
            mode: "stated",
            spread: num(c as Args, "spread"),
            slippage: num(c as Args, "slippage"),
            commissionPct: num(c as Args, "commissionPct"),
          };
    const symbol = typeof a.symbol === "string" && a.symbol ? a.symbol : "TG:SAMPLE:DEMO";
    const otherData = [...this.ctx.ws.files.keys()].filter(
      (f) => f.endsWith(".csv") && f !== dataFile,
    );
    const cfg = { entry, dataFile, symbol, capital: 10000, currency: "USD", costs, otherData };
    const result = await runBacktest(this.engine(), cfg);
    this.runs.set(result.runId, result);
    this.ctx.onBacktest?.(entry, result);
    return summarize(result);
  }

  /** The model's unfinished draft of a file, or the file itself. */
  private latest(p: string): string {
    return this.proposals.draft(p) ?? this.file(p);
  }

  private file(p: string): string {
    const content = this.ctx.ws.files.get(p);
    if (content === undefined) {
      throw new Error(`\`${p}\` is not in the project (a proposed file is, once the user accepts)`);
    }
    return content;
  }

  private engine(): EngineClient {
    if (!this.ctx.engine) throw new Error("the engine is not running");
    return this.ctx.engine;
  }
}

/** Longest file text sent to the model; about 10,000 tokens. */
const MAX_READ = 40_000;

/**
 * What read_file returns. Bars are cut to a few rows: a whole file is tens of thousands of tokens,
 * which used up a free answer before the model wrote a word.
 */
function readable(path: string, content: string): Record<string, unknown> {
  if (path.endsWith(".csv")) {
    const lines = content.trimEnd().split(/\r?\n/);
    if (lines.length > 12)
      return {
        path,
        rows: lines.length - 1,
        content: [...lines.slice(0, 6), "...", ...lines.slice(-3)].join("\n"),
        note: "First and last rows only. Backtests read the whole file: pass its path.",
      };
  }
  if (content.length <= MAX_READ) return { path, content };
  return {
    path,
    content: content.slice(0, MAX_READ),
    note: `Cut: the first ${MAX_READ} of ${content.length} characters.`,
  };
}

function summarize(r: RunResult): Record<string, unknown> {
  const seg = (s: SegmentMetrics) => ({
    trades: s.trades,
    netProfit: `${s.netProfit.amount} ${s.netProfit.currency}`,
    maxDrawdownPct: s.maxDrawdownPct,
    profitFactor: s.profitFactor,
    winRate: s.winRate,
  });
  const { inSample, outOfSample, full } = r.report.segments;
  return {
    handle: r.runId,
    bars: r.bars,
    inSample: seg(inSample),
    outOfSample: seg(outOfSample),
    full: seg(full),
    note: "Past results do not guarantee future results. Report out-of-sample numbers and the costs used; never promise profit.",
  };
}

function str(a: Args, key: string): string {
  const v = a[key];
  if (typeof v !== "string") throw new Error(`missing string argument \`${key}\``);
  return v;
}

function num(a: Args, key: string): number {
  const v = a[key];
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0)
    throw new Error(`\`costs.${key}\` must be a number ≥ 0`);
  return v;
}

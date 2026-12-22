// Mock `debug/dap`: launch "records" the data file and plots the close and a 10-bar average,
// marks bars where the close crosses above the average (also as an alert), fills between the two
// lines and lists sample drawing objects, so the chart and debugger UIs have something to show
// without the real engine.
import { parseBars, type Bars } from "./backtest";
import { sampleDrawings } from "./drawings";

type Msg = { seq?: number; command?: string; arguments?: Record<string, unknown> };

export class MockDebugger {
  private seq = 0;
  private bars: Bars | null = null;
  private bar = 0;
  private watch: string[] = [];

  constructor(
    private readonly files: Map<string, string>,
    private readonly datasetFile: (name: string) => string | undefined,
  ) {}

  handle(msg: Msg): unknown[] {
    const events: [string, unknown][] = [];
    let body: unknown = undefined;
    let error: string | null = null;
    const a = msg.arguments ?? {};
    const last = () => (this.bars ? this.bars.time.length - 1 : 0);
    switch (msg.command) {
      case "initialize":
        body = { supportsConfigurationDoneRequest: true, supportsStepBack: true };
        events.push(["initialized", {}]);
        break;
      case "launch": {
        const file = this.datasetFile(String(a.dataset));
        const csv = file ? this.files.get(file) : undefined;
        if (!csv) error = `dataset \`${a.dataset}\` is not imported`;
        else if (!this.files.has(String(a.program)))
          error = `\`${a.program}\` is not in the workspace`;
        else {
          this.bars = parseBars(csv);
          this.bar = 0;
          body = {
            plots: [
              { name: "close", kind: "line" },
              { name: "avg", kind: "line" },
              { name: "cross up", kind: "shape", shape: "triangle_up", at: "below_bar", text: "" },
              { name: "band", kind: "fill", a: "close", b: "avg" },
              {
                name: "Cross up",
                kind: "alert",
                message: "Close crossed above the 10-bar average",
              },
            ],
            drawings: sampleDrawings(this.bars),
          };
          events.push(["stopped", { reason: "entry", threadId: 1, allThreadsStopped: true }]);
        }
        break;
      }
      case "inspectAtBar": {
        const b = Number(a.bar);
        if (!this.bars || b > last()) error = `bar ${b} was not recorded`;
        else body = this.inspect(b);
        break;
      }
      case "next":
      case "barStep":
        this.bar = Math.min(last(), this.bar + Number(a.count ?? 1));
        events.push(
          this.bar === last() ? ["terminated", {}] : ["stopped", { reason: "step", threadId: 1 }],
        );
        break;
      case "stepBack":
        this.bar = Math.max(0, this.bar - 1);
        events.push(["stopped", { reason: "step", threadId: 1 }]);
        break;
      case "gotoBar":
        this.bar = Math.max(0, Math.min(last(), Number(a.bar)));
        events.push(["stopped", { reason: "goto", threadId: 1 }]);
        break;
      case "continue":
        // Mock rule: a watched `avg` changes on every bar from bar 9 on.
        if (this.watch.includes("avg") && this.bar < last()) {
          this.bar = Math.max(this.bar + 1, 9);
          events.push([
            "stopped",
            { reason: "data breakpoint", threadId: 1, text: `bar ${this.bar}` },
          ]);
        } else {
          this.bar = last();
          events.push(["terminated", {}]);
        }
        break;
      case "dataBreakpointInfo":
        body = ["c", "avg"].includes(String(a.name))
          ? { dataId: a.name, description: `${a.name} changes`, accessTypes: ["write"] }
          : { dataId: null, description: "only program-level names can be watched" };
        break;
      case "setDataBreakpoints":
        this.watch = ((a.breakpoints as { dataId: string }[]) ?? []).map((b) => b.dataId);
        body = { breakpoints: this.watch.map(() => ({ verified: true })) };
        break;
      case "stackTrace":
        body = {
          stackFrames: [
            {
              id: 1,
              name: `bar ${this.bar} · time ${this.bars?.time[this.bar] ?? 0}`,
              line: 1,
              column: 1,
            },
          ],
          totalFrames: 1,
        };
        break;
      case "scopes":
        body = {
          scopes: [
            { name: "Variables", variablesReference: 1, expensive: false },
            { name: "Plots", variablesReference: 2, expensive: false },
          ],
        };
        break;
      case "variables": {
        const r = this.bars ? this.inspect(this.bar) : { variables: {}, plots: {} };
        const src = Number(a.variablesReference) === 2 ? r.plots : r.variables;
        body = {
          variables: Object.entries(src).map(([name, value]) => ({
            name,
            value,
            variablesReference: 0,
          })),
        };
        break;
      }
      case "disconnect":
        this.bars = null;
        break;
      default:
        error = `\`${msg.command}\` is not supported`;
    }
    const response: Record<string, unknown> = {
      seq: ++this.seq,
      type: "response",
      request_seq: msg.seq ?? 0,
      command: msg.command,
      success: error === null,
    };
    if (error) response.message = error;
    else if (body !== undefined) response.body = body;
    return [
      response,
      ...events.map(([event, b]) => ({ seq: ++this.seq, type: "event", event, body: b })),
    ];
  }

  private avg(b: number): number | null {
    const close = this.bars!.close;
    return b >= 9 ? close.slice(b - 9, b + 1).reduce((x, y) => x + y, 0) / 10 : null;
  }

  private inspect(b: number) {
    const close = this.bars!.close;
    const avg = this.avg(b);
    const prev = b > 0 ? this.avg(b - 1) : null;
    const above = avg !== null && close[b]! > avg;
    const crossUp = above && prev !== null && close[b - 1]! <= prev;
    const shown = avg === null ? "na" : avg.toFixed(4);
    return {
      bar: b,
      time: this.bars!.time[b],
      variables: { c: String(close[b]), avg: shown },
      plots: {
        close: String(close[b]),
        avg: shown,
        "cross up": String(crossUp),
        band: "na",
        "Cross up": String(crossUp),
      },
      plotColors: avg === null ? {} : { band: above ? "#3D8BFF30" : "#FF7A3D30" },
    };
  }
}

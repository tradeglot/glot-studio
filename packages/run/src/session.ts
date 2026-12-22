// One recorded run of the active file over a data file, through the engine's debugger
// (`debug/dap` launch records every bar; Engine Protocol §4). The chart reads plotted values
// per bar with `inspectAtBar`; the debugger panel (part 4) steps the same session.
import type { EngineClient } from "@glot-studio/engine-client";
import { importSymbols } from "./symbols";

/** Engine dataset name of a data file. */
export function datasetName(file: string): string {
  return file.replace(/[^\w.-]+/g, "_");
}

export interface DapMessage {
  type: "response" | "event";
  command?: string;
  event?: string;
  success?: boolean;
  message?: string;
  body?: Record<string, unknown>;
}

export interface BarInspection {
  bar: number;
  time: number;
  variables: Record<string, string>;
  plots: Record<string, string>;
  /** The program's `color =` per plot on this bar. */
  plotColors?: Record<string, string>;
  position?: Record<string, string>;
}

/** How a plot is drawn, from the `launch` response (`line` when the engine does not say).
 * Options per kind:. */
export interface PlotInfo {
  name: string;
  kind:
    | "line"
    | "shape"
    | "candle"
    | "hline"
    | "fill"
    | "fill_bottom"
    | "bgcolor"
    | "barcolor"
    | "alert"
    | "alert_call";
  /** Line: `line`, `step`, `histogram`, ...; hline: `solid`, `dashed`, `dotted`. */
  style?: string;
  linewidth?: number;
  offset?: number;
  histbase?: number;
  join?: boolean;
  showLast?: number | null;
  display?: string;
  shape?: string;
  at?: string;
  text?: string;
  size?: string;
  textColor?: string | null;
  char?: string | null;
  /** Candle: the `plotcandle`/`plotbar` title, which of open/high/low/close, and bars. */
  group?: string;
  part?: string;
  bars?: boolean;
  /** For a fill: the two plots it lies between, and the gradient's bottom stop column. */
  a?: string;
  b?: string;
  bottom?: string | null;
  /** For an `alertcondition`: its message; for `alert`: its frequency. */
  message?: string;
  freq?: string;
}

/** Drawing objects left after the last bar, as `launch` lists them.
 * Objects with `xlocTime` use times in ms UTC for x; the others use bar indexes. */
export interface EngineDrawings {
  labels: (Record<string, unknown> & { xlocTime?: boolean })[];
  lines: (Record<string, unknown> & { xlocTime?: boolean })[];
  boxes: (Record<string, unknown> & { xlocTime?: boolean })[];
  polylines?: (Record<string, unknown> & { xlocTime?: boolean })[];
  tables: Record<string, unknown>[];
}

export interface RecordedPlot extends PlotInfo {
  values: (number | null)[];
  /** Per-bar program color, null where the call gave none. */
  colors: (string | null)[];
  /** `alert` messages per bar (values are text there). */
  texts?: (string | null)[];
}

export interface Recording {
  entry: string;
  dataFile: string;
  bars: number;
  plots: RecordedPlot[];
  drawings: EngineDrawings;
  /** Runtime error that stopped the recording early, if any. */
  error: string | null;
}

export class DapError extends Error {}

export class RunSession {
  private seq = 0;
  private initialized = false;
  current: Recording | null = null;
  private listeners: ((m: DapMessage) => void)[] = [];
  private recorded: ((r: Recording) => void)[] = [];

  /** Called after every new recording (the debugger resets its cursor). */
  onRecorded(l: (r: Recording) => void): void {
    this.recorded.push(l);
  }

  constructor(private readonly engine: EngineClient) {}

  /** DAP events (stopped, terminated) for the debugger panel. */
  onEvent(l: (m: DapMessage) => void): void {
    this.listeners.push(l);
  }

  async request(command: string, args: Record<string, unknown> = {}): Promise<DapMessage> {
    const out = (await this.engine.dap({
      seq: ++this.seq,
      type: "request",
      command,
      arguments: args,
    })) as DapMessage[];
    const response = out.find((m) => m.type === "response");
    for (const m of out) if (m.type === "event") for (const l of this.listeners) l(m);
    if (!response?.success) throw new DapError(response?.message ?? `${command} failed`);
    return response;
  }

  /**
   * Imports the data (no costs: charting only) and `otherData` as other symbols' prices,
   * launches, then reads every bar's plots.
   */
  async record(
    entry: string,
    dataFile: string,
    symbol: string,
    otherData: string[] = [],
  ): Promise<Recording> {
    const dataset = `chart-${datasetName(dataFile)}`;
    const imported = await this.engine.importData({
      file: dataFile,
      dataset,
      symbol,
      profile: { costs: "none" },
    });
    await importSymbols(this.engine, otherData);
    if (!this.initialized) {
      await this.request("initialize", { adapterID: "glot", clientID: "glot-studio" });
      this.initialized = true;
    }
    let error: string | null = null;
    const stop = (m: DapMessage) => {
      if (m.event === "stopped" && m.body?.reason === "exception")
        error = String(m.body.text ?? "runtime error");
    };
    this.listeners.push(stop);
    let infos: PlotInfo[] = [];
    let drawings: EngineDrawings = { labels: [], lines: [], boxes: [], tables: [] };
    try {
      const r = await this.request("launch", { program: entry, dataset, stopOnEntry: true });
      const listed = r.body?.plots;
      if (Array.isArray(listed)) infos = listed as PlotInfo[];
      const d = r.body?.drawings as Partial<EngineDrawings> | undefined;
      if (d) drawings = { labels: [], lines: [], boxes: [], tables: [], ...d };
    } finally {
      this.listeners = this.listeners.filter((l) => l !== stop);
    }
    const plots = new Map<string, RecordedPlot>();
    const plot = (name: string): RecordedPlot => {
      let p = plots.get(name);
      if (!p) {
        const info = infos.find((i) => i.name === name) ?? { name, kind: "line" as const };
        const empty = () => new Array(imported.bars).fill(null);
        p = { ...info, values: empty(), colors: empty() };
        plots.set(name, p);
      }
      return p;
    };
    let bars = 0;
    for (let b = 0; b < imported.bars; b++) {
      let r: BarInspection;
      try {
        r = (await this.request("inspectAtBar", { bar: b })).body as unknown as BarInspection;
      } catch {
        break; // bars after a runtime error were not recorded
      }
      bars = b + 1;
      for (const [name, v] of Object.entries(r.plots)) {
        const p = plot(name);
        p.values[b] = parsePlot(v);
        if (p.kind === "alert_call") (p.texts ??= new Array(imported.bars).fill(null))[b] = text(v);
      }
      for (const [name, c] of Object.entries(r.plotColors ?? {})) plot(name).colors[b] = c;
    }
    this.current = {
      entry,
      dataFile,
      bars,
      error,
      plots: [...plots.values()],
      drawings,
    };
    for (const l of this.recorded) l(this.current);
    return this.current;
  }

  /** Gives the engine a data file that is not part of the project (live chart bars). */
  async putData(path: string, content: string): Promise<void> {
    await this.engine.filesChanged([{ path, content }]);
  }

  inspect(bar: number): Promise<BarInspection> {
    return this.request("inspectAtBar", { bar }).then((r) => r.body as unknown as BarInspection);
  }
}

/** An `alert` cell: the message, or null for `na`. */
function text(v: string): string | null {
  return v === "na" || v === "" ? null : v;
}

export function parsePlot(v: string): number | null {
  if (v === "na" || v === "") return null;
  if (v === "true") return 1;
  if (v === "false") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

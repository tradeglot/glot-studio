// Scripts kept in the project: saving code that came from elsewhere (a ready-made example, the
// assistant's chat) and putting a script on the chart, for every place with those two buttons.
import type { EngineClient } from "@glot-studio/engine-client";
import { t } from "../i18n";
import type { ChartPanel } from "../ui/chart-panel";
import type { Collapse } from "../ui/collapse";
import { toast } from "../ui/toast";
import { outline, programKind } from "../workspace/outline";
import { copyPath } from "../workspace/share";
import type { Workspace } from "../workspace/workspace";

export interface Code {
  /** File name, such as `ema-9-21.glot`. */
  name: string;
  source: string;
}

type Files = Pick<Workspace, "files" | "create" | "open">;

/** The project file that holds exactly this code, or null. */
export function savedPath(ws: Pick<Workspace, "files">, code: Code): string | null {
  const usual = `src/${code.name}`;
  if (ws.files.get(usual) === code.source) return usual;
  for (const [path, text] of ws.files)
    if (path.endsWith(".glot") && text === code.source) return path;
  return null;
}

/** Keeps the code as a project file: the one already there when unchanged, else a new one. */
export async function saveCode(ws: Files, code: Code, open = false): Promise<string> {
  const there = savedPath(ws, code);
  if (there) {
    if (open) ws.open(there);
    return there;
  }
  return ws.create(copyPath(`src/${code.name}`, new Set(ws.files.keys())), code.source, open);
}

/** The name a program gives itself, else its file name. */
export const scriptTitle = (path: string, source: string): string =>
  outline(source).find((o) => o.kind === "program")?.name ?? path.split("/").pop()!;

export interface ToChartDeps {
  ws: Workspace;
  chart: ChartPanel;
  collapse: Collapse;
  engine: EngineClient | null;
  /** Backtests the open file; asks for costs when they are not known for these prices.
   * Gives the error, if any: the report is out of sight in the Trader role. */
  backtest: () => Promise<string | null>;
  /** Brings the chart's page to the front. */
  show: () => void;
}

export type ToChart = (path: string) => Promise<void>;

/**
 * Puts a project script on the chart and goes there. An indicator draws at once. A strategy or
 * expert is opened and backtested too, because its buys and sells come from a backtest. Code with
 * errors stays off the chart, and the notice says why.
 */
export function toChart(d: ToChartDeps): ToChart {
  return async (path) => {
    const { ws, chart, collapse, engine } = d;
    const source = ws.files.get(path) ?? "";
    const name = scriptTitle(path, source);
    const checked = await engine?.check([path]);
    const error = checked?.diagnostics.find((x) => x.severity === "error");
    if (error) {
      const why = `${error.code} ${error.message}`;
      return toast(t("saved.hasErrors", { name, error: why }), "problem", 8000);
    }
    const draws = programKind(source) === "indicator";
    if (!draws) ws.open(path);
    d.show();
    collapse.set("chart", true);
    chart.studies.pin(path);
    chart.studies.reveal(path);
    await chart.runNow(path);
    // A program can pass the checker and still stop when it runs.
    const stopped = chart.studies.current.find((s) => s.path === path)?.error;
    if (stopped) {
      return toast(t("script.runFailed", { name, error: stopped }), "problem", 8000);
    }
    if (draws) return toast(t("saved.onChart", { name }), "note");
    toast(t("saved.strategyOnChart", { name }), "note", 6000);
    const failed = await d.backtest();
    if (failed) toast(t("saved.backtestFailed", { name, error: failed }), "problem", 10_000);
  };
}

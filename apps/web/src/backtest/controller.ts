// "Run backtest" button: asks for the configuration, runs it, shows the report.
import type { EngineClient } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { BacktestView } from "../ui/backtest-view";
import type { OutputView } from "../ui/output";
import type { Panel } from "../ui/panel";
import { isSampleData } from "../workspace/sample-data";
import type { Workspace } from "../workspace/workspace";
import { runAnalysis } from "./analysis";
import { runBacktest, type RunResult } from "./config";
import type { ChartDataset } from "../ui/chart-panel";
import { askBacktestConfig, settingsFor } from "./dialog";

export function mountBacktest(opts: {
  host: HTMLElement;
  ws: Workspace;
  engine: EngineClient | null;
  view: BacktestView;
  panel: Panel;
  output: OutputView;
  onResult?: (entry: string, result: RunResult) => void;
  onError?: (entry: string, message: string) => void;
  /** The prices on the chart. */
  shown: () => ChartDataset | null;
}): { run: () => void; quick: () => Promise<string | null> } {
  const { host, ws, engine, view, panel, output, onResult, onError } = opts;
  let busy = false;
  if (engine) {
    view.analyze = (run) => {
      const source = ws.files.get(run.params.entry) ?? "";
      return (kind, opts) => runAnalysis(engine, kind, run, source, opts);
    };
  }
  const button = h(
    "button",
    { class: "btn btn-small", "data-action": "run-backtest", title: t("backtest.run") },
    t("backtest.open"),
  );
  const sync = () => {
    button.disabled = busy || !engine || !ws.active?.endsWith(".glot");
  };
  /**
   * `quick` skips the dialog when the settings for the chart's prices are known. Gives what went
   * wrong, for places where the report is out of sight; null when nothing did.
   */
  const start = async (quick: boolean): Promise<string | null> => {
    const entry = ws.active;
    if (!engine || !entry || busy) return null;
    const dataFiles = [...ws.files.keys()].filter((f) => f.endsWith(".csv"));
    const shown = opts.shown();
    if (dataFiles.length === 0 && !shown?.live) {
      view.failed(new Error(t("backtest.noData")));
      panel.show(view.id);
      return t("backtest.noData");
    }
    const known = quick && shown ? settingsFor(shown.file) : null;
    const cfg = known ? { ...known, entry } : await askBacktestConfig(entry, dataFiles, shown);
    if (!cfg) return null;
    busy = true;
    sync();
    view.running(entry);
    panel.show(view.id);
    try {
      const otherData = dataFiles.filter((f) => f !== cfg.dataFile);
      const result = await runBacktest(engine, { ...cfg, otherData });
      view.show(result, isSampleData(cfg.dataFile));
      onResult?.(entry, result);
      output.log(
        t("backtest.logged", {
          file: entry,
          trades: result.report.segments.full.trades,
          ms: result.ms,
        }),
      );
      return null;
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      view.failed(e);
      output.log(error);
      onError?.(entry, error);
      return error;
    } finally {
      busy = false;
      sync();
    }
  };
  button.addEventListener("click", () => void start(false));
  ws.onChange(sync);
  sync();
  host.append(button);
  return { run: () => button.click(), quick: () => start(true) };
}

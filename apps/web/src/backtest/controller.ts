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
import { askBacktestConfig } from "./dialog";

export function mountBacktest(opts: {
  host: HTMLElement;
  ws: Workspace;
  engine: EngineClient | null;
  view: BacktestView;
  panel: Panel;
  output: OutputView;
  onResult?: (entry: string, result: RunResult) => void;
  onError?: (entry: string, message: string) => void;
}): { run: () => void } {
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
    { class: "btn btn-primary btn-small", "data-action": "run-backtest" },
    t("backtest.run"),
  );
  const sync = () => {
    button.disabled = busy || !engine || !ws.active?.endsWith(".glot");
  };
  button.addEventListener("click", async () => {
    const entry = ws.active;
    if (!engine || !entry) return;
    const dataFiles = [...ws.files.keys()].filter((f) => f.endsWith(".csv"));
    if (dataFiles.length === 0) {
      view.failed(new Error(t("backtest.noData")));
      panel.show(view.id);
      return;
    }
    const cfg = await askBacktestConfig(entry, dataFiles);
    if (!cfg) return;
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
    } catch (e) {
      view.failed(e);
      output.log(e instanceof Error ? e.message : String(e));
      onError?.(entry, e instanceof Error ? e.message : String(e));
    } finally {
      busy = false;
      sync();
    }
  });
  ws.onChange(sync);
  sync();
  host.append(button);
  return { run: () => button.click() };
}

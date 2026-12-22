// Backtest panel view: empty state, running, error (what happened, how to fix, GLT code), report.
import { EngineError } from "@glot-studio/engine-client";
import type { Analyze } from "../backtest/analysis-view";
import type { RunResult } from "../backtest/config";
import type { GlotReport } from "../backtest/report";
import { renderReport } from "../backtest/report-view";
import { t } from "../i18n";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

export class BacktestView implements PanelView {
  readonly id = "backtest";
  readonly body = h("div", { class: "backtest", "aria-live": "polite" });
  title = () => t("panel.backtest");
  last: RunResult | null = null;
  /** Set by the backtest controller: runs an analysis of the shown run. */
  analyze: ((run: RunResult) => Analyze) | null = null;

  constructor() {
    this.empty();
  }

  empty(): void {
    clear(this.body);
    this.body.append(h("p", { class: "muted" }, t("backtest.empty")));
  }

  running(entry: string): void {
    clear(this.body);
    this.body.append(
      h("p", { class: "muted", "data-state": "running" }, t("backtest.running", { file: entry })),
    );
  }

  failed(e: unknown): void {
    clear(this.body);
    const glt = e instanceof EngineError ? (e.glt ?? null) : null;
    const message = e instanceof Error ? e.message : String(e);
    this.body.append(
      h(
        "div",
        { class: "backtest-error", role: "alert" },
        h("p", {}, glt ? h("span", { class: "problem-code" }, glt) : null, glt ? " " : "", message),
        h(
          "p",
          { class: "muted" },
          glt === "GLT-E1201" ? t("backtest.fix.costs") : t("backtest.fix.generic"),
        ),
      ),
    );
  }

  /** The report of a shared script's run: its code is not here, so it has no further analyses. */
  showShared(report: GlotReport): void {
    this.last = null;
    this.body.replaceChildren(renderReport(report, { sample: false }));
  }

  show(result: RunResult, sample: boolean): void {
    this.last = result;
    clear(this.body);
    this.body.append(
      h(
        "p",
        { class: "muted" },
        t("backtest.done", {
          bars: result.bars.toLocaleString("en-US"),
          ms: result.ms.toLocaleString("en-US"),
        }),
      ),
      renderReport(result.report, { sample, analyze: this.analyze?.(result) }),
    );
  }
}

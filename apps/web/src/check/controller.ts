// Strategy check (Binance AI Pro gap, tradeglot ecosystem study §7.3): idea in plain words ->
// Binance history -> AI drafts a Glot strategy (a diff the user accepts) -> compile -> backtest
// with stated costs and a 70/30 split -> walk-forward and Monte Carlo -> a verdict worked out
// in code. Research only: no orders, no live trading, no profit promises.
import type { EngineClient } from "@glot-studio/engine-client";
import { runAnalysis } from "../backtest/analysis";
import { runBacktest, type RunResult } from "../backtest/config";
import { getLang, t, type MessageKey } from "../i18n";
import { h } from "../ui/dom";
import type { Workspace } from "../workspace/workspace";
import { askCheck, type CheckInput } from "./dialog";
import { fetchHistory, historySource, marketFile, slippageUnits, type MarketData } from "./market";
import { checkPath, checkPrompt } from "./prompt";
import { askPartner } from "./partner-eval";
import { showPartner } from "./partner-view";
import { judge } from "./verdict";
import { CheckView } from "./view";

/** The parts of the AI drawer the check uses. */
export interface CheckAi {
  ask(text: string, shown?: string): Promise<boolean>;
  onDecided: (path: string, kind: "applied" | "rejected" | "stale", errors: string[]) => void;
  /** Adds a card to the conversation. */
  attach(card: HTMLElement): void;
}

export interface CheckDeps {
  ws: Workspace;
  engine: EngineClient | null;
  view: CheckView;
  ai: CheckAi;
  fetch?: typeof fetchHistory;
  /** The chart switches to the fetched prices. */
  onData: (file: string) => void;
  onResult: (entry: string, result: RunResult) => void;
  openReport: (result: RunResult) => void;
}

interface Pending {
  input: CheckInput;
  market: MarketData;
  path: string;
  fixes: number;
}

/** Compile errors after an accepted draft are sent back to the AI this many times. */
const MAX_FIXES = 2;

export class StrategyCheck {
  private pending: Pending | null = null;

  constructor(private readonly d: CheckDeps) {
    d.ai.onDecided = (path, kind, errors) => void this.decided(path, kind, errors);
  }

  async open(): Promise<void> {
    const input = await askCheck();
    if (input) await this.start(input);
  }

  async start(input: CheckInput): Promise<void> {
    const { ws, view, ai } = this.d;
    this.pending = null;
    ai.attach(view.start(input.idea));
    view.step("data", "running", `Binance ${input.symbol} ${input.timeframe}`);
    let market: MarketData;
    try {
      market = await (this.d.fetch ?? fetchHistory)(input.symbol, input.timeframe, input.bars);
    } catch (e) {
      view.step("data", "failed");
      return view.stopped(t("check.fail.data", { reason: errorText(e) }));
    }
    const file = marketFile(market);
    if (ws.files.has(file)) ws.update(file, market.csv);
    else await ws.create(file, market.csv, false);
    this.d.onData(file);
    const first = new Date(market.bars[0]!.time).toISOString().slice(0, 10);
    const lastBar = new Date(market.bars.at(-1)!.time).toISOString().slice(0, 10);
    view.step(
      "data",
      "done",
      t("check.data.done", {
        bars: market.bars.length.toLocaleString("en-US"),
        from: first,
        to: lastBar,
        file,
      }),
    );

    const path = checkPath(input.idea, ws.files.keys());
    await ws.create(path, `// ${t("check.draft.placeholder")}\n`, true);
    this.pending = { input, market, path, fixes: 0 };
    view.step("draft", "running", t("check.draft.waiting", { file: path }));
    const asked = await this.d.ai.ask(
      checkPrompt({
        idea: input.idea,
        path,
        symbol: market.symbol.venueSymbol,
        timeframe: input.timeframe,
      }),
      t("check.asked", { file: path }),
    );
    if (!asked) {
      view.step("draft", "failed");
      view.stopped(t("check.fail.ai"));
    }
  }

  private async decided(path: string, kind: string, errors: string[]): Promise<void> {
    const p = this.pending;
    if (!p || path !== p.path) return;
    const { view } = this.d;
    if (kind !== "applied") {
      view.step("draft", "failed", t("check.draft.rejected"));
      return view.stopped(t("check.fail.rejected"));
    }
    view.step("draft", "done", path);
    if (errors.length) {
      view.step("compile", "failed", errors[0]!);
      if (p.fixes >= MAX_FIXES) return view.stopped(t("check.fail.compile", { error: errors[0]! }));
      p.fixes++;
      view.step("draft", "running", t("check.draft.fixing"));
      await this.d.ai.ask(t("check.fixPrompt", { file: path, errors: errors.join("\n") }));
      return;
    }
    view.step("compile", "done", t("check.compile.done"));
    await this.evaluate(p);
  }

  private async evaluate(p: Pending): Promise<void> {
    const { view, engine, ws } = this.d;
    if (!engine) return view.stopped(t("check.fail.engine"));
    this.pending = null;
    const slip = slippageUnits(p.market.bars, p.input.slippagePct, p.market.symbol.tickSize);
    view.step("backtest", "running");
    let run: RunResult;
    try {
      run = await runBacktest(engine, {
        entry: p.path,
        dataFile: marketFile(p.market),
        symbol: p.market.symbol.symbol,
        capital: p.input.capital,
        currency: p.market.symbol.currency,
        costs: { mode: "stated", spread: 0, slippage: slip, commissionPct: p.input.commissionPct },
      });
    } catch (e) {
      view.step("backtest", "failed");
      return view.stopped(t("check.fail.backtest", { reason: errorText(e) }));
    }
    this.d.onResult(p.path, run);
    const full = run.report.segments.full;
    view.step(
      "backtest",
      "done",
      t("check.backtest.done", {
        trades: full.trades,
        commission: p.input.commissionPct,
        slippage: slip,
      }),
    );
    view.step("robust", "running");
    const source = ws.files.get(p.path) ?? "";
    const wf = await runAnalysis(engine, "walkForward", run, source).catch(() => null);
    const mc = await runAnalysis(engine, "monteCarlo", run, source).catch(() => null);
    view.step("robust", wf && mc ? "done" : "failed", t("check.robust.done"));
    const walkForward = wf?.kind === "walkForward" ? wf.result : null;
    const monteCarlo = mc?.kind === "monteCarlo" ? mc.result : null;
    const { verdict, findings } = judge({ report: run.report, walkForward, monteCarlo });
    view.verdict(verdict, findings, run, {
      openReport: () => this.d.openReport(run),
      explain: () =>
        void this.d.ai.ask(
          t("check.explainPrompt", {
            file: p.path,
            verdict: t(`check.verdict.${verdict}`),
            findings: findings
              .map((f) => `${f.level}: ${t(`check.find.${f.id}` as MessageKey, f.vars)}`)
              .join("\n"),
          }),
        ),
    });
    const second = view.second;
    showPartner(second, "loading");
    showPartner(
      second,
      await askPartner({ report: run.report, walkForward, monteCarlo, lang: getLang() }),
    );
  }
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Returns the header button that opens the check. */
export function mountCheck(d: Omit<CheckDeps, "view" | "fetch">): HTMLButtonElement {
  const view = new CheckView((card) => d.ai.attach(card));
  const check = new StrategyCheck({ ...d, view, fetch: historySource() });
  return h(
    "button",
    {
      class: "btn btn-primary",
      "data-action": "check-strategy",
      title: t("check.button.title"),
      "aria-label": t("check.button"),
      onclick: () => void check.open(),
    },
    h("span", { class: "check-short" }, t("check.button.short")),
    h("span", { class: "check-full" }, t("check.button")),
  );
}

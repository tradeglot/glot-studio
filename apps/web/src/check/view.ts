// One strategy check as a card in the AI panel's conversation: the steps, then the verdict
// with every finding, the in-sample and out-of-sample numbers side by side, and the
// research-only notice. Each check gets its own card, so earlier ones stay readable.
import { IN_SAMPLE_PCT, type RunResult } from "../backtest/config";
import { formatMoney, formatPct, formatRatio } from "../backtest/format";
import type { SegmentMetrics } from "../backtest/report";
import { t, type MessageKey } from "../i18n";
import { clear, h } from "../ui/dom";
import type { Finding, Verdict } from "./verdict";

export const STEPS = ["data", "draft", "compile", "backtest", "robust"] as const;
export type Step = (typeof STEPS)[number];
type State = "todo" | "running" | "done" | "failed";

export interface VerdictActions {
  openReport: () => void;
  explain: () => void;
}

export class CheckView {
  private readonly rows = new Map<Step, HTMLElement>();
  private result: HTMLElement = h("section", { class: "strategy-check check-result" });

  /** `place` puts the outcome card at the end of the conversation, where the user looks. */
  constructor(private readonly place: (card: HTMLElement) => void) {}

  /** Starts a new check with every step to do; returns its card. */
  start(idea: string): HTMLElement {
    this.rows.clear();
    this.result = h("section", { class: "strategy-check check-result", "aria-live": "polite" });
    const list = h("ol", { class: "check-steps" });
    for (const s of STEPS) {
      const row = h(
        "li",
        { "data-step": s, "data-state": "todo" },
        h("span", { class: "check-step-name" }, t(`check.step.${s}` as MessageKey)),
        h("span", { class: "check-step-detail muted" }),
      );
      this.rows.set(s, row);
      list.append(row);
    }
    return h(
      "section",
      { class: "strategy-check", "aria-live": "polite", "aria-label": t("check.title") },
      h("h3", { class: "check-head" }, t("check.title")),
      h("blockquote", { class: "check-idea" }, idea),
      list,
    );
  }

  step(s: Step, state: State, detail = ""): void {
    const row = this.rows.get(s);
    if (!row) return;
    row.dataset.state = state;
    row.querySelector(".check-step-detail")!.textContent = detail;
  }

  /** A step failed and the check stopped; the message says the way forward. */
  stopped(message: string): void {
    clear(this.result);
    this.result.append(h("p", { class: "check-stopped", role: "alert" }, message));
    this.place(this.result);
  }

  /** Where the partner's second opinion goes, inside the verdict card. */
  second: HTMLElement = h("div");

  verdict(v: Verdict, findings: Finding[], run: RunResult, actions: VerdictActions): void {
    clear(this.result);
    this.second = h("div", { class: "check-partner", "aria-live": "polite" });
    const s = run.report.segments;
    this.result.append(
      h("h3", { class: "check-verdict", "data-verdict": v }, t(`check.verdict.${v}` as MessageKey)),
      h("p", { class: "muted" }, t(`check.verdict.${v}.note` as MessageKey)),
      h(
        "ul",
        { class: "check-findings" },
        ...findings.map((f) =>
          h(
            "li",
            { "data-level": f.level },
            h("span", { class: "check-level" }, t(`check.level.${f.level}` as MessageKey)),
            " ",
            t(`check.find.${f.id}` as MessageKey, f.vars),
          ),
        ),
      ),
      segmentsTable(s.inSample, s.outOfSample),
      this.second,
      h(
        "div",
        { class: "check-actions" },
        h(
          "button",
          { class: "btn btn-small", "data-action": "check-report", onclick: actions.openReport },
          t("check.openReport"),
        ),
        h(
          "button",
          { class: "btn btn-small", "data-action": "check-explain", onclick: actions.explain },
          t("check.explain"),
        ),
      ),
      h("p", { class: "check-disclaimer muted" }, t("check.disclaimer")),
    );
    this.place(this.result);
  }
}

function segmentsTable(is: SegmentMetrics, oos: SegmentMetrics): HTMLElement {
  const rows: [string, (m: SegmentMetrics) => string][] = [
    [t("report.trades"), (m) => m.trades.toLocaleString("en-US")],
    [t("report.netProfit"), (m) => formatMoney(m.netProfit.amount, m.netProfit.currency)],
    [t("report.profitFactor"), (m) => formatRatio(m.profitFactor)],
    [t("report.winRate"), (m) => formatPct(m.winRate)],
    [t("report.maxDrawdown"), (m) => formatPct(m.maxDrawdownPct)],
  ];
  return h(
    "table",
    { class: "check-table" },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", {}, ""),
        h("th", {}, t("report.inSample", { pct: IN_SAMPLE_PCT })),
        h("th", {}, t("report.outOfSample", { pct: 100 - IN_SAMPLE_PCT })),
      ),
    ),
    h(
      "tbody",
      {},
      ...rows.map(([name, f]) =>
        h("tr", {}, h("th", {}, name), h("td", {}, f(is)), h("td", {}, f(oos))),
      ),
    ),
  );
}

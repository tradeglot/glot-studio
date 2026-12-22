// Backtest report (design §4.6.3): summary with in-sample and out-of-sample side by side,
// equity and drawdown chart, warnings, trades list and the mandatory footer. Out-of-sample is never hidden.
import { reportExtensionSections } from "../ui/report-extensions";
import { t } from "../i18n";
import { h } from "../ui/dom";
import { analysisPanel, type Analyze } from "./analysis-view";
import { equityChart } from "./equity";
import { tradesCsv } from "./export";
import { downloadText, reportHtml } from "./html-export";
import {
  direction,
  formatDecimal,
  formatMoney,
  formatPct,
  formatPrice,
  formatRatio,
  formatSignedMoney,
  formatTime,
} from "./format";
import type { GlotReport, Money, SegmentMetrics } from "./report";

export interface ReportContext {
  sample: boolean;
  /** Runs an analysis of this run; without it the analyses bar is not shown. */
  analyze?: Analyze;
}

export function renderReport(r: GlotReport, ctx: ReportContext): HTMLElement {
  return h(
    "div",
    { class: "report" },
    header(r, ctx),
    summary(r),
    equityChart(r),
    ctx.analyze ? analysisPanel(ctx.analyze, r.trades[0]?.pnl.currency ?? "") : null,
    reportExtensionSections(r),
    warnings(r),
    trades(r),
    footer(r, ctx),
  );
}

function header(r: GlotReport, ctx: ReportContext): HTMLElement {
  const json = JSON.stringify(r, null, 2);
  return h(
    "div",
    { class: "report-head" },
    h("h3", {}, r.program.name),
    h("span", { class: "muted" }, `${r.data.symbol} · ${r.data.timeframe}`),
    ctx.sample ? h("span", { class: "badge" }, t("sample.label")) : null,
    h("span", { class: "spacer" }),
    download(t("report.exportJson"), "glot-report.json", "application/json", json),
    download(t("report.exportCsv"), "trades.csv", "text/csv", tradesCsv(r.trades)),
    h(
      "button",
      {
        class: "btn btn-small",
        "data-action": "export-html",
        onclick: (e: Event) => {
          const panel = (e.currentTarget as HTMLElement).closest(".report");
          if (!panel) return;
          const html = reportHtml(panel, r.program.name, document.documentElement.lang || "en");
          downloadText(`${fileStem(r.program.name)}-report.html`, "text/html", html);
        },
      },
      t("report.exportHtml"),
    ),
  );
}

function fileStem(name: string): string {
  return (
    name
      .replace(/[^\w-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "glot"
  );
}

function download(label: string, name: string, type: string, text: string): HTMLElement {
  return h(
    "button",
    { class: "btn btn-small", onclick: () => downloadText(name, type, text) },
    label,
  );
}

function signed(m: Money): HTMLElement {
  return h(
    "span",
    { class: `pnl ${direction(m.amount)}` },
    formatSignedMoney(m.amount, m.currency),
  );
}

function summary(r: GlotReport): HTMLElement {
  const segs: [string, SegmentMetrics][] = [
    [t("report.inSample", { pct: formatDecimal(r.split.inSamplePct, 0) }), r.segments.inSample],
    [
      t("report.outOfSample", { pct: formatDecimal(r.split.outOfSamplePct, 0) }),
      r.segments.outOfSample,
    ],
    [t("report.full"), r.segments.full],
  ];
  const rows: [string, (s: SegmentMetrics) => Node | string][] = [
    [t("report.period"), (s) => `${formatTime(s.from)} → ${formatTime(s.to)}`],
    [t("report.netProfit"), (s) => signed(s.netProfit)],
    [
      t("report.maxDrawdown"),
      (s) =>
        `${formatMoney(s.maxDrawdown.amount, s.maxDrawdown.currency)} (${formatPct(s.maxDrawdownPct)})`,
    ],
    [t("report.profitFactor"), (s) => formatRatio(s.profitFactor)],
    [t("report.trades"), (s) => formatDecimal(s.trades, 0)],
    [t("report.winRate"), (s) => formatPct(s.winRate)],
    [t("report.sharpe"), (s) => formatRatio(s.sharpe)],
    [t("report.expectancy"), (s) => signed(s.expectancyMoney)],
  ];
  const table = h(
    "table",
    { class: "report-summary" },
    h(
      "thead",
      {},
      h("tr", {}, h("th", {}, ""), ...segs.map(([name]) => h("th", { scope: "col" }, name))),
    ),
    h(
      "tbody",
      {},
      ...rows.map(([label, cell]) =>
        h("tr", {}, h("th", { scope: "row" }, label), ...segs.map(([, s]) => h("td", {}, cell(s)))),
      ),
    ),
  );
  return h("div", { class: "table-scroll" }, table);
}

function warnings(r: GlotReport): HTMLElement | null {
  if (!r.warnings?.length) return null;
  return h(
    "ul",
    { class: "report-warnings" },
    ...r.warnings.map((w) =>
      typeof w === "string"
        ? h("li", {}, w)
        : h("li", {}, h("span", { class: "problem-code" }, w.code), " ", w.message),
    ),
  );
}

function trades(r: GlotReport): HTMLElement {
  if (r.trades.length === 0) return h("p", { class: "muted" }, t("report.noTrades"));
  const head = [
    "report.col.id",
    "report.col.side",
    "report.col.qty",
    "report.col.entry",
    "report.col.exit",
    "report.col.pnl",
    "report.col.bars",
    "report.col.exitCause",
  ] as const;
  return h(
    "div",
    { class: "table-scroll" },
    h(
      "table",
      { class: "report-trades" },
      h("thead", {}, h("tr", {}, ...head.map((k) => h("th", { scope: "col" }, t(k))))),
      h(
        "tbody",
        {},
        ...r.trades.map((tr) =>
          h(
            "tr",
            {},
            h("td", {}, tr.id),
            h(
              "td",
              { class: `side ${tr.side}` },
              tr.side === "buy" ? `▲ ${t("report.buy")}` : `▼ ${t("report.sell")}`,
            ),
            h("td", { class: "num" }, formatPrice(tr.qty)),
            h(
              "td",
              { class: "num" },
              `${formatPrice(tr.entry_price)} · ${formatTime(tr.entry_time)}`,
            ),
            h(
              "td",
              { class: "num" },
              `${formatPrice(tr.exit_price)} · ${formatTime(tr.exit_time)}`,
            ),
            h("td", { class: "num" }, signed(tr.pnl)),
            h("td", { class: "num" }, formatDecimal(tr.bars_held, 0)),
            h("td", {}, tr.exit_reason ? `${tr.exit_cause} (${tr.exit_reason})` : tr.exit_cause),
          ),
        ),
      ),
    ),
  );
}

function footer(r: GlotReport, ctx: ReportContext): HTMLElement {
  const costs = r.costs.included
    ? t("report.costsUsed", {
        commission: r.costs.commission,
        spread: r.costs.spread,
        slippage: r.costs.slippage,
        swap: r.costs.swap,
      })
    : t("report.costsNone");
  return h(
    "footer",
    { class: "report-footer" },
    h(
      "p",
      {},
      t("report.dataSource", {
        dataset: r.data.dataset,
        from: formatTime(r.data.from),
        to: formatTime(r.data.to),
      }),
      ctx.sample ? ` (${t("sample.label")})` : "",
    ),
    h("p", {}, costs),
    h("p", { class: "risk" }, t("report.risk")),
    h(
      "p",
      { class: "muted" },
      t("report.versions", {
        engine: r.generatedBy.engineVersion,
        compiler: r.runContract.compilerVersion,
        trials: r.trials,
      }),
    ),
    h(
      "p",
      { class: "muted mono", "data-run-hash": r.runContract.packageHash },
      t("report.runHash", { hash: r.runContract.packageHash }),
    ),
  );
}

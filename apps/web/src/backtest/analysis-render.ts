// Result views of the backtest analyses: walk-forward windows, Monte Carlo spreads with
// histograms, the optimization heatmap and the repaint check. Up is blue and down is orange
// through the tokens; every colored value also carries a sign or arrow.
import {
  walkForwardEfficiency,
  type MonteCarloResult,
  type OptimizeResult,
  type RepaintResult,
  type Spread,
  type WalkForwardResult,
} from "@glot-studio/engine-client";
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { AnalysisResult } from "./analysis";
import { direction, formatDecimal, formatPct, formatRatio, formatTime } from "./format";

const NS = "http://www.w3.org/2000/svg";

export function renderAnalysis(a: AnalysisResult, currency: string): HTMLElement {
  switch (a.kind) {
    case "walkForward":
      return walkForward(a.result, currency);
    case "monteCarlo":
      return monteCarlo(a.result, currency);
    case "optimize":
      return optimize(a.result);
    case "repaint":
      return repaint(a.result);
  }
}

function signedNum(v: number, currency?: string): HTMLElement {
  const d = direction(v);
  const sign = d === "up" ? "+" : "";
  const arrow = d === "up" ? " ▲" : d === "down" ? " ▼" : "";
  const text = `${sign}${formatDecimal(v)}${currency ? " " + currency : ""}${arrow}`;
  return h("span", { class: `pnl ${d}` }, text);
}

/** Money in a segment: `{amount, currency}` or a plain number. */
function segMoney(seg: Record<string, unknown>, key: string): number {
  const v = seg[key];
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && "amount" in v) return Number((v as { amount: string }).amount);
  return 0;
}

function table(head: string[], rows: (Node | string)[][], cls = ""): HTMLElement {
  return h(
    "div",
    { class: "table-scroll" },
    h(
      "table",
      { class: cls },
      h("thead", {}, h("tr", {}, ...head.map((x) => h("th", { scope: "col" }, x)))),
      h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c))))),
    ),
  );
}

function walkForward(r: WalkForwardResult, currency: string): HTMLElement {
  const wfe = walkForwardEfficiency(r);
  return h(
    "section",
    { class: "analysis-result", "data-analysis-result": "walkForward" },
    h("h4", {}, t("analysis.walkForward")),
    h(
      "p",
      {},
      t("analysis.wf.summary", {
        windows: r.windows.length,
        train: formatDecimal(r.trainBars, 0),
        step: formatDecimal(r.stepBars, 0),
      }),
    ),
    h(
      "p",
      { class: "analysis-stat" },
      t("analysis.wf.efficiency"),
      " ",
      h("strong", { "data-wfe": "" }, wfe === null ? "—" : formatPct(wfe, 0)),
      " · ",
      t("analysis.wf.oosNet"),
      " ",
      signedNum(r.outOfSampleNetProfit, currency),
    ),
    table(
      [
        t("analysis.wf.window"),
        t("analysis.wf.train"),
        t("analysis.wf.test"),
        t("analysis.wf.isNet"),
        t("analysis.wf.oosNetCol"),
        t("report.trades"),
      ],
      r.windows.map((w) => [
        String(w.window),
        `${formatTime(w.train.from)} → ${formatTime(w.train.to)}`,
        `${formatTime(w.test.from)} → ${formatTime(w.test.to)}`,
        signedNum(segMoney(w.inSample, "netProfit")),
        signedNum(segMoney(w.outOfSample, "netProfit")),
        String(w.outOfSample.trades ?? 0),
      ]),
    ),
    h(
      "p",
      { class: "muted" },
      t(r.inSampleNetProfit > 0 ? "analysis.wf.help" : "analysis.wf.noEfficiency"),
    ),
  );
}

function histogram(s: Spread, label: string): SVGElement {
  const W = 300;
  const H = 70;
  const max = Math.max(1, ...s.histogram.counts);
  const bw = W / s.histogram.counts.length;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "mc-histogram");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  s.histogram.counts.forEach((c, i) => {
    const r = document.createElementNS(NS, "rect");
    const bh = (c / max) * (H - 2);
    r.setAttribute("x", String(i * bw + 1));
    r.setAttribute("y", String(H - bh));
    r.setAttribute("width", String(Math.max(1, bw - 2)));
    r.setAttribute("height", String(bh));
    svg.append(r);
  });
  return svg;
}

function monteCarlo(r: MonteCarloResult, currency: string): HTMLElement {
  const lowName = t("analysis.mc.low", { pct: formatDecimal(100 - r.confidence, 0) });
  const highName = t("analysis.mc.high", { pct: formatDecimal(r.confidence, 0) });
  const money = (v: number) => `${formatDecimal(v)} ${currency}`;
  const rows: [string, Spread, number, (v: number) => Node | string][] = [
    [t("report.netProfit"), r.netProfit, r.original.netProfit, (v) => signedNum(v, currency)],
    [t("report.maxDrawdown"), r.maxDrawdown, r.original.maxDrawdown, money],
    [t("analysis.mc.recovery"), r.recoveryFactor, r.original.recoveryFactor, (v) => formatRatio(v)],
  ];
  return h(
    "section",
    { class: "analysis-result", "data-analysis-result": "monteCarlo" },
    h("h4", {}, t("analysis.monteCarlo")),
    h(
      "p",
      {},
      t("analysis.mc.summary", {
        runs: formatDecimal(r.runs, 0),
        trades: r.trades,
        method: t(`analysis.mc.method.${r.method}` as "analysis.mc.method.shuffle"),
        seed: r.seed,
      }),
    ),
    table(
      ["", t("analysis.mc.original"), lowName, t("analysis.mc.median"), highName],
      rows.map(([name, s, o, f]) => [name, f(o), f(s.low), f(s.median), f(s.high)]),
      "mc-table",
    ),
    h(
      "p",
      { class: "analysis-stat" },
      t("analysis.mc.ruin", { level: formatDecimal(r.ruinLevel, 0) }),
      " ",
      h("strong", { "data-ruin": "" }, formatPct(r.probabilityOfRuin)),
    ),
    h(
      "div",
      { class: "mc-histograms" },
      h(
        "figure",
        {},
        histogram(r.netProfit, t("report.netProfit")),
        h("figcaption", { class: "muted" }, t("report.netProfit")),
      ),
      h(
        "figure",
        {},
        histogram(r.maxDrawdown, t("report.maxDrawdown")),
        h("figcaption", { class: "muted" }, t("report.maxDrawdown")),
      ),
    ),
    ...r.warnings.map((w) => h("p", { class: "analysis-warning" }, w.message)),
    h("p", { class: "muted" }, t("analysis.mc.note")),
  );
}

/** Heatmap of the first two inputs (the rest at their best value); one input gives one row. */
function optimize(r: OptimizeResult): HTMLElement {
  const [xIn, yIn] = r.inputs;
  const rest = r.inputs.slice(2);
  const trials = r.trials.filter((tr) =>
    rest.every((i) => tr.inputs[i.name] === r.best.inputs[i.name]),
  );
  const scores = trials.map((tr) => tr.score ?? 0);
  const top = Math.max(1e-9, ...scores.map(Math.abs));
  const cell = (x: unknown, y: unknown) => {
    const tr = trials.find((q) => q.inputs[xIn!.name] === x && (!yIn || q.inputs[yIn.name] === y));
    const s = tr?.score ?? null;
    const best = tr && r.best.inputs[xIn!.name] === x && (!yIn || r.best.inputs[yIn.name] === y);
    const share = s === null ? 0 : Math.round((Math.abs(s) / top) * 70) + 10;
    const color = s !== null && s < 0 ? "var(--tg-down)" : "var(--tg-up)";
    return h(
      "td",
      {
        class: `heat${best ? " best" : ""}`,
        style: s === null ? "" : `background: color-mix(in srgb, ${color} ${share}%, transparent)`,
        title: `${xIn!.name} ${String(x)}${yIn ? `, ${yIn.name} ${String(y)}` : ""}: ${s === null ? "—" : formatRatio(s)}`,
      },
      s === null ? "—" : formatRatio(s, Math.abs(s) >= 100 ? 0 : 2),
    );
  };
  const ys = yIn ? yIn.values : [null];
  const grid = h(
    "table",
    { class: "heatmap", "aria-label": t("analysis.opt.heatmap") },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, yIn ? `${yIn.name} \\ ${xIn!.name}` : xIn!.name),
        ...xIn!.values.map((x) => h("th", { scope: "col" }, String(x))),
      ),
    ),
    h(
      "tbody",
      {},
      ...ys.map((y) =>
        h(
          "tr",
          {},
          h("th", { scope: "row" }, y === null ? t("analysis.opt.score") : String(y)),
          ...xIn!.values.map((x) => cell(x, y)),
        ),
      ),
    ),
  );
  const bestText = Object.entries(r.best.inputs)
    .map(([k, v]) => `${k} = ${String(v)}`)
    .join(", ");
  return h(
    "section",
    { class: "analysis-result", "data-analysis-result": "optimize" },
    h("h4", {}, t("analysis.optimize")),
    h(
      "p",
      {},
      t("analysis.opt.summary", { trials: r.trialCount, metric: r.metric }),
      " ",
      h("strong", { "data-best": "" }, bestText),
      ` (${formatRatio(r.best.score)})`,
    ),
    h("div", { class: "table-scroll" }, grid),
    ...r.warnings.map((w) =>
      h(
        "p",
        { class: "analysis-warning" },
        h("span", { class: "problem-code" }, w.code),
        " ",
        w.message,
      ),
    ),
    h("p", { class: "muted" }, t("analysis.opt.help")),
  );
}

function repaint(r: RepaintResult): HTMLElement {
  const pass = r.status === "pass";
  return h(
    "section",
    { class: "analysis-result", "data-analysis-result": "repaint" },
    h("h4", {}, t("analysis.repaint")),
    h(
      "p",
      { class: `repaint-status ${pass ? "pass" : "fail"}`, "data-status": r.status },
      pass ? `✓ ${t("analysis.rp.pass")}` : `✗ ${t("analysis.rp.fail")}`,
    ),
    h("p", { class: "muted" }, t("analysis.rp.checked", { bars: r.checkedBars })),
    r.diffs.length
      ? table(
          [
            t("analysis.rp.time"),
            t("analysis.rp.kind"),
            t("analysis.rp.name"),
            t("analysis.rp.history"),
            t("analysis.rp.realtime"),
          ],
          r.diffs
            .slice(0, 50)
            .map((d) => [
              formatTime(d.time),
              d.kind,
              d.variable ? `${d.name} (${d.variable})` : d.name,
              String(d.history ?? "na"),
              String(d.realtime ?? "na"),
            ]),
        )
      : null,
    h("p", { class: "muted" }, t("analysis.rp.note")),
  );
}

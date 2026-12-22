// The Chart tab: Glot Charts with the indicators that are on, and their list.
import { GlotChart } from "@glot-studio/chart";
import { mergeStudies, studyTitle } from "@glot-studio/run";
import { num, priceDigits } from "../format";
import type { T } from "../i18n";
import { codeOf, toBar, type IndicatorRun } from "../indicators";
import { studioLink } from "../market";
import type { SavedIndicator } from "../storage";
import { h } from "./dom";
import type { Model } from "./model";

export class ChartView {
  readonly el = h("div", { class: "view" });
  private readonly box = h("div", { class: "chart" });
  private readonly list = h("ul", { class: "cards" });
  private readonly studio = h("div", {});
  private readonly chart: GlotChart;
  private shown = "";

  constructor(
    private readonly model: Model,
    private readonly t: T,
    private readonly open: (edit?: SavedIndicator) => void,
  ) {
    this.chart = new GlotChart(this.box, { rightSpace: 24, seriesInLegend: false });
    this.el.append(
      this.box,
      h(
        "div",
        { class: "row" },
        h("h2", {}, t("chart.indicators")),
        h("button", { type: "button", class: "small", onclick: () => open() }, t("chart.add")),
      ),
      this.list,
      this.studio,
    );
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () =>
      requestAnimationFrame(() => this.chart.refresh()),
    );
  }

  update(): void {
    this.draw();
    this.rows();
    const { model, t } = this;
    const link = model.market && studioLink(model.market, model.saved.timeframe, model.catalog);
    this.studio.replaceChildren(
      link
        ? h(
            "a",
            { class: "button", href: link, target: "_blank", rel: "noopener" },
            t("chart.studio"),
          )
        : model.market
          ? h("p", { class: "muted" }, t("chart.noStudio", { pair: model.label }))
          : "",
    );
  }

  draw(): void {
    const { model } = this;
    const bars = (model.feed?.bars ?? []).map(toBar);
    this.box.hidden = !model.market || model.feedError !== null;
    const studies = [...model.results.values()].flatMap((r) =>
      typeof r === "object" && "run" in r ? [r.run.study] : [],
    );
    const key = `${model.label}|${model.saved.timeframe}|${bars[0]?.time ?? 0}`;
    this.chart.setData(mergeStudies({ bars, series: [], trades: [] }, studies), key === this.shown);
    this.shown = key;
  }

  rows(): void {
    const { model, t } = this;
    const list = model.saved.indicators;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    const items = list.map((i) => this.row(i));
    if (model.engineError)
      items.unshift(
        h("li", { class: "problem" }, t("chart.engine", { reason: model.engineError })),
      );
    if (!list.some((i) => i.on)) items.push(h("li", { class: "muted" }, t("chart.noneOn")));
    this.list.replaceChildren(...items);
    if (focused)
      this.list.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }

  private row(i: SavedIndicator): HTMLLIElement {
    const { model, t } = this;
    const name = studyTitle(i.id, codeOf(i) ?? "");
    const change = (next: SavedIndicator | null) =>
      model.setIndicators(
        model.saved.indicators.flatMap((x) => (x.id !== i.id ? [x] : next ? [next] : [])),
      );
    const result = model.results.get(i.id);
    const values =
      !i.on || !result
        ? []
        : result === "waiting"
          ? [h("p", { class: "muted" }, t("chart.running"))]
          : "error" in result
            ? [h("p", { class: "problem" }, result.error)]
            : [latest(result.run)];
    return h(
      "li",
      { class: "card" },
      h(
        "div",
        { class: "row" },
        h("strong", {}, name),
        h(
          "span",
          { class: "tools" },
          !i.sample &&
            h(
              "button",
              {
                type: "button",
                class: "link",
                "data-key": `${i.id}|edit`,
                onclick: () => this.open(i),
              },
              t("chart.edit"),
            ),
          h(
            "button",
            {
              type: "button",
              class: "switch",
              "aria-pressed": String(i.on),
              "aria-label": t("chart.toggle", { name }),
              "data-key": `${i.id}|on`,
              onclick: () => change({ ...i, on: !i.on }),
            },
            t(i.on ? "chart.on" : "chart.off"),
          ),
          h(
            "button",
            {
              type: "button",
              class: "icon",
              "aria-label": t("chart.remove", { name }),
              "data-key": `${i.id}|remove`,
              onclick: () => change(null),
            },
            "×",
          ),
        ),
      ),
      ...values,
    );
  }
}

/** The newest value of each line the indicator draws. */
function latest(run: IndicatorRun): HTMLElement {
  const lines = run.plots.filter((p) => p.kind === "line" && p.display !== "none");
  return h(
    "dl",
    { class: "values" },
    ...lines.slice(0, 6).flatMap((p) => {
      const v = p.values.at(-1) ?? null;
      return [
        h("dt", {}, p.name),
        h("dd", { class: "mono" }, v === null ? "–" : num(v, priceDigits(v))),
      ];
    }),
  );
}

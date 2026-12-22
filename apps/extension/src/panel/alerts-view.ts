// The Alerts tab: set price and signal alerts, and the list the background worker checks.
import { studyTitle } from "@glot-studio/run";
import { signalPlots, type Alert } from "../alerts";
import { num, priceDigits, typed } from "../format";
import type { Lang, T } from "../i18n";
import { codeOf } from "../indicators";
import { marketId } from "../market";
import { send } from "../messages";
import { field, h } from "./dom";
import type { Model } from "./model";

interface SignalChoice {
  title: string;
  source: string;
  signal: string;
}

export class AlertsView {
  readonly el = h("div", { class: "view" });
  private readonly level: HTMLLabelElement;
  private readonly problem = h("p", { class: "problem", role: "alert", hidden: true });
  private readonly signals = h("select", { id: "signal" });
  private readonly signalForm: HTMLFormElement;
  private readonly noSignals: HTMLElement;
  private readonly forms: HTMLElement;
  private readonly needPrice: HTMLElement;
  private readonly list = h("ul", { class: "cards" });
  private choices: SignalChoice[] = [];

  constructor(
    private readonly model: Model,
    private readonly t: T,
    private readonly lang: Lang,
  ) {
    this.level = field(t("alerts.level"), "", () => (this.problem.hidden = true), {
      inputmode: "decimal",
      id: "level",
    });
    const priceForm = h(
      "form",
      { class: "stack" },
      h("h2", {}, t("alerts.price")),
      this.level,
      this.problem,
      h("button", { type: "submit", class: "primary" }, t("alerts.addPrice")),
    );
    priceForm.addEventListener("submit", (e) => {
      e.preventDefault();
      this.addPrice();
    });
    this.signalForm = h(
      "form",
      { class: "stack" },
      h("label", { class: "field" }, h("span", {}, t("alerts.pick")), this.signals),
      h("button", { type: "submit", class: "primary" }, t("alerts.addSignal")),
    );
    this.signalForm.addEventListener("submit", (e) => {
      e.preventDefault();
      this.addSignal();
    });
    this.noSignals = h("p", { class: "muted" }, t("alerts.noSignals"));
    this.forms = h(
      "div",
      { class: "stack" },
      priceForm,
      h("h2", {}, t("alerts.signal")),
      this.signalForm,
      this.noSignals,
    );
    this.needPrice = h("p", { class: "hint" }, t("alerts.needPrice"));
    this.el.append(
      this.needPrice,
      this.forms,
      h("h2", {}, t("alerts.yours")),
      this.list,
      h("p", { class: "muted" }, t("alerts.note")),
    );
    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "local" || !c.alerts) return;
      model.saved.alerts = (c.alerts.newValue as Alert[] | undefined) ?? [];
      this.rows();
    });
  }

  update(): void {
    const usable = this.model.market !== null && this.model.feedError === null;
    this.needPrice.hidden = usable;
    this.forms.hidden = !usable;
    this.updateSignals();
    this.rows();
  }

  /** The signals of the indicators that are on. */
  updateSignals(): void {
    const { model } = this;
    const next = model.saved.indicators.flatMap((i) => {
      const r = i.on ? model.results.get(i.id) : undefined;
      const source = codeOf(i);
      if (typeof r !== "object" || !("run" in r) || source === null) return [];
      const title = studyTitle(i.id, source);
      return signalPlots(r.run.plots).map((p) => ({ title, source, signal: p.name }));
    });
    this.signalForm.hidden = next.length === 0;
    this.noSignals.hidden = next.length > 0;
    if (JSON.stringify(next) === JSON.stringify(this.choices)) return;
    this.choices = next;
    const keep = this.signals.value;
    this.signals.replaceChildren(
      ...next.map((c, k) => h("option", { value: String(k) }, `${c.title}: ${c.signal}`)),
    );
    if (keep && next[Number(keep)]) this.signals.value = keep;
  }

  private addPrice(): void {
    const { model, t } = this;
    const input = this.level.querySelector("input")!;
    const level = typed(input.value);
    const last = model.lastPrice;
    const fail = (text: string) => {
      this.problem.textContent = text;
      this.problem.hidden = false;
    };
    if (!(level > 0)) return fail(t("alerts.badLevel"));
    if (last === null || !model.market) return fail(t("alerts.needPrice"));
    if (level === last) return fail(t("alerts.atPrice"));
    void send({
      type: "alert/add",
      alert: { ...this.base(), kind: "price", level, side: level > last ? "above" : "below" },
    });
    input.value = "";
  }

  private addSignal(): void {
    const c = this.choices[Number(this.signals.value)];
    if (!c || !this.model.market) return;
    void send({
      type: "alert/add",
      alert: {
        ...this.base(),
        kind: "signal",
        timeframe: this.model.saved.timeframe,
        ...c,
        lastBar: null,
      },
    });
  }

  private base() {
    return {
      id: crypto.randomUUID(),
      market: this.model.market!,
      on: true,
      since: Date.now(),
      firedAt: null,
      problem: null,
    };
  }

  private rows(): void {
    const { t } = this;
    const { alerts } = this.model.saved;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    this.list.replaceChildren(
      ...(alerts.length
        ? alerts.map((a) => this.row(a))
        : [h("li", { class: "muted" }, t("alerts.none"))]),
    );
    if (focused)
      this.list.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }

  private name(a: Alert): string {
    const { t } = this;
    if (a.kind === "signal")
      return t("alerts.when", { title: a.title, signal: a.signal, tf: a.timeframe });
    return t(`alerts.${a.side}`, { level: num(a.level, Math.max(2, decimals(a.level))) });
  }

  private row(a: Alert): HTMLLIElement {
    const { t } = this;
    const name = `${a.market.label} · ${this.name(a)}`;
    return h(
      "li",
      { class: "card" },
      h(
        "div",
        { class: "row" },
        h("div", {}, h("strong", {}, a.market.label), h("p", {}, this.name(a))),
        h(
          "span",
          { class: "tools" },
          h(
            "button",
            {
              type: "button",
              class: "switch",
              "aria-pressed": String(a.on),
              "aria-label": t("alerts.toggle", { name }),
              "data-key": `${a.id}|on`,
              onclick: () => void this.toggle(a),
            },
            t(a.on ? "chart.on" : "chart.off"),
          ),
          h(
            "button",
            {
              type: "button",
              class: "icon",
              "aria-label": t("alerts.remove", { name }),
              "data-key": `${a.id}|remove`,
              onclick: () => void send({ type: "alert/remove", id: a.id }),
            },
            "×",
          ),
        ),
      ),
      a.firedAt !== null &&
        h("p", { class: "muted" }, t("alerts.fired", { time: when(a.firedAt, this.lang) })),
      a.problem !== null &&
        h("p", { class: "problem" }, t("alerts.problem", { reason: a.problem })),
    );
  }

  /** Switching a price alert on again looks at the price now, when this panel shows it. */
  private toggle(a: Alert): Promise<unknown> {
    const { market, lastPrice } = this.model;
    const known = market && marketId(market) === marketId(a.market) ? lastPrice : null;
    const side =
      a.kind === "price" && known !== null ? (a.level > known ? "above" : "below") : undefined;
    return send({ type: "alert/switch", id: a.id, on: !a.on, side });
  }
}

function decimals(x: number): number {
  return Math.min(8, (String(x).split(".")[1] ?? "").length || (x < 1 ? priceDigits(x) : 0));
}

function when(ms: number, lang: Lang): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(ms);
}

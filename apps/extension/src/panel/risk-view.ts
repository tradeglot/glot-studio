// The Risk tab: position size from the risk the person accepts. Numbers to copy, nothing sent.
import { num, priceDigits, typed } from "../format";
import type { T } from "../i18n";
import { needsQuoteUsd, sizePosition, type RiskResult } from "../risk";
import { save } from "../storage";
import { field, h } from "./dom";
import type { Model } from "./model";

export class RiskView {
  readonly el = h("div", { class: "view" });
  private readonly out = h("div", { class: "stack", "aria-live": "polite" });
  private readonly entry: HTMLLabelElement;
  private readonly quote: HTMLLabelElement;
  private readonly text = { entry: "", stop: "", target: "", quoteUsd: "" };
  private readonly fields: HTMLElement;
  /** The entry follows the price until the person types one. */
  private follows = true;
  private pairKey = "";

  constructor(
    private readonly model: Model,
    private readonly t: T,
  ) {
    const number = { inputmode: "decimal" };
    const set = (k: keyof RiskView["text"]) => (v: string) => {
      this.text[k] = v;
      if (k === "entry") this.follows = false;
      this.result();
    };
    const keep = (k: "balance" | "riskPct") => (v: string) => {
      model.saved[k] = v;
      void save({ [k]: v });
      this.result();
    };
    this.entry = field(t("risk.entry"), "", set("entry"), { ...number, id: "entry" });
    this.quote = field("", "", set("quoteUsd"), number);
    this.fields = h(
      "div",
      { class: "grid" },
      field(t("risk.balance"), model.saved.balance, keep("balance"), number),
      field(t("risk.pct"), model.saved.riskPct, keep("riskPct"), number),
      this.entry,
      field(t("risk.stop"), "", set("stop"), { ...number, id: "stop" }),
      field(t("risk.target"), "", set("target"), { ...number, id: "target" }),
      this.quote,
    );
    this.el.append(
      this.fields,
      h(
        "button",
        {
          type: "button",
          class: "link",
          onclick: () => {
            this.follows = true;
            this.updatePrice();
          },
        },
        t("risk.useLast"),
      ),
      this.out,
      h("p", { class: "muted" }, t("risk.note")),
    );
  }

  update(): void {
    const { model, t } = this;
    const key = model.label;
    if (key !== this.pairKey) {
      // Levels of one pair mean nothing on another.
      this.pairKey = key;
      this.follows = true;
      Object.assign(this.text, { entry: "", stop: "", target: "", quoteUsd: "" });
      for (const el of [this.entry, this.quote]) el.querySelector("input")!.value = "";
      for (const id of ["stop", "target"])
        this.fields.querySelector<HTMLInputElement>(`#${id}`)!.value = "";
    }
    const quote = this.pair().quote;
    this.quote.hidden = !needsQuoteUsd(this.pair());
    this.quote.querySelector("span")!.textContent = t("risk.quoteUsd", { quote });
    this.updatePrice();
  }

  updatePrice(): void {
    const price = this.model.lastPrice ?? this.model.pageMarket?.price ?? null;
    if (this.follows && price !== null) {
      const digits = this.model.digits ?? priceDigits(price);
      this.text.entry = price.toFixed(digits);
      this.entry.querySelector("input")!.value = this.text.entry;
    }
    this.result();
  }

  private pair() {
    return this.model.market ?? this.model.pair ?? { base: "", quote: "USD" };
  }

  private result(): void {
    const { model, t, text } = this;
    const target = typed(text.target);
    const r = sizePosition({
      balance: typed(model.saved.balance),
      riskPct: typed(model.saved.riskPct),
      entry: typed(text.entry),
      stop: typed(text.stop),
      target: Number.isFinite(target) ? target : null,
      quoteUsd: typed(text.quoteUsd) || null,
      pair: this.pair(),
    });
    const shown = typeof r === "string" ? r : JSON.stringify(r);
    if (this.out.dataset.shown === shown) return;
    this.out.dataset.shown = shown;
    this.out.replaceChildren(
      ...(typeof r === "string"
        ? [h("p", { class: "hint" }, t(`risk.problem.${r}`, { quote: this.pair().quote }))]
        : this.answer(r)),
    );
  }

  private answer(r: RiskResult): HTMLElement[] {
    const { t } = this;
    const base = this.pair().base;
    const size =
      r.lots !== null
        ? { shown: t("risk.lots", { n: num(r.lots, 2) }), raw: String(r.lots) }
        : { shown: `${num(r.units, 6, 0)} ${base}`, raw: String(r.units) };
    const rows: [string, string, string?][] = [
      [t("risk.size"), size.shown, size.raw],
      [t("risk.loss"), `${num(r.loss, 2)} USD`, r.loss.toFixed(2)],
      [t("risk.value"), `${num(r.value, 2)} USD`, r.value.toFixed(2)],
      [t("risk.leverage"), `${num(r.leverage, 2)}×`],
    ];
    if (r.reward !== null) rows.push([t("risk.reward"), `${num(r.reward, 2)} : 1`]);
    return [
      h(
        "p",
        { class: "side", "data-side": r.side },
        t(r.side === "buy" ? "risk.long" : "risk.short"),
      ),
      h(
        "dl",
        { class: "results card" },
        ...rows.map(([name, shown, raw]) =>
          h(
            "div",
            { class: "row" },
            h("dt", {}, name),
            h("dd", { class: "mono" }, shown),
            this.copy(name, raw),
          ),
        ),
      ),
      ...(r.targetWrongSide ? [h("p", { class: "problem" }, t("risk.targetSide"))] : []),
    ];
  }

  private copy(name: string, raw?: string): HTMLElement {
    const { t } = this;
    if (raw === undefined) return h("span", { class: "small copy" });
    const b = h("button", {
      type: "button",
      class: "small copy",
      "aria-label": t("risk.copyOf", { name }),
      onclick: () =>
        void navigator.clipboard.writeText(raw).then(() => {
          b.textContent = t("risk.copied");
          setTimeout(() => (b.textContent = t("risk.copy")), 1500);
        }),
    });
    b.textContent = t("risk.copy");
    return b;
  }
}

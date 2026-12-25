// Price alerts tab: a form (symbol,
// crosses above or below, price, note, repeat) and the list of waiting and fired alerts. It sits
// in the Assistant section next to the Inbox; the command box's alert action and the inbox open
// it with the chart's symbol filled in. Alerts only notify; they never place an order.
import { t } from "../i18n";
import { dirFrom, type AlertBook, type AlertDir, type PriceAlert } from "../trader/alerts";
import { fmtPrice, parseNum } from "../trader/paper-math";
import { clear, h } from "./dom";
import { notifyButton } from "./notify";
import { toast } from "./toast";

export interface AlertsDeps {
  book: AlertBook;
  /** Live markets an alert can watch: chart value, paper symbol and the option's text. */
  markets: () => { value: string; symbol: string; label: string }[];
  /** Last price of a chart value, or null before its first quote. */
  current: (value: string) => number | null;
  scale: (value: string) => number;
  /** The form's market changed: keep its price coming. */
  watching: (value: string | null) => void;
  /** Shown under the limit line: the push notifications switch when signed in. */
  extra?: HTMLElement;
}

function timeOf(at: number): string {
  return new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export class AlertsTab {
  readonly el: HTMLElement;
  private readonly symbol = h("select", {
    class: "alerts-input",
    name: "alert-symbol",
    id: "alert-symbol",
  });
  private readonly cond = h(
    "select",
    { class: "alerts-input", name: "alert-cond", id: "alert-cond" },
    h("option", { value: "above" }, t("trader.alerts.cond.above")),
    h("option", { value: "below" }, t("trader.alerts.cond.below")),
  );
  private readonly price = h("input", {
    class: "alerts-input",
    name: "alert-price",
    id: "alert-price",
    inputmode: "decimal",
    autocomplete: "off",
  });
  private readonly note = h("input", {
    class: "alerts-input",
    name: "alert-note",
    id: "alert-note",
    maxlength: 140,
    autocomplete: "off",
  });
  private readonly repeat = h("input", {
    type: "checkbox",
    name: "alert-repeat",
    id: "alert-repeat",
  });
  private readonly now = h("p", { class: "alerts-now muted", "aria-live": "polite" });
  private readonly problem = h("p", { class: "alerts-problem", role: "alert" });
  private readonly list = h("div", { class: "alerts-list" });

  constructor(private readonly deps: AlertsDeps) {
    const field = (id: string, label: string, input: HTMLElement) =>
      h(
        "label",
        { class: "alerts-field", for: id },
        h("span", { class: "alerts-label" }, label),
        input,
      );
    const form = h(
      "form",
      { class: "alerts-form", "aria-label": t("trader.alerts.form") },
      field("alert-symbol", t("trader.alerts.symbol"), this.symbol),
      field("alert-cond", t("trader.alerts.cond"), this.cond),
      field("alert-price", t("trader.alerts.price"), this.price),
      field("alert-note", t("trader.alerts.note"), this.note),
      h(
        "label",
        { class: "alerts-repeat", for: "alert-repeat" },
        this.repeat,
        t("trader.alerts.repeat"),
      ),
      h(
        "button",
        { type: "submit", class: "btn btn-primary alerts-save" },
        t("trader.alerts.save"),
      ),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.save();
    });
    this.symbol.addEventListener("change", () => this.pick(this.symbol.value));
    this.price.addEventListener("input", () => {
      const p = parseNum(this.price.value);
      const dir = p === null ? null : dirFrom(p, this.deps.current(this.symbol.value));
      if (dir) this.cond.value = dir;
    });
    this.el = h(
      "div",
      { class: "alerts-tab" },
      h("p", { class: "alerts-limit muted" }, t("trader.alerts.limit"), " ", notifyButton()),
      deps.extra ?? "",
      form,
      this.now,
      this.problem,
      this.list,
    );
    deps.book.subscribe(() => this.paintList());
    this.fillSymbols(null);
    this.paintList();
  }

  /** Opens the form on `value` (a live chart value), price empty. */
  prefill(value: string | null): void {
    this.fillSymbols(value);
    this.price.value = "";
    this.problem.textContent = "";
    this.quote();
  }

  /** The list of markets changed (the price service answered): keeps the pick and what is typed. */
  refreshMarkets(): void {
    this.fillSymbols(null);
  }

  /** Refreshes the "Now" line (called on quotes of the form's market). */
  quote(): void {
    const v = this.symbol.value;
    const p = v ? this.deps.current(v) : null;
    this.now.textContent =
      p === null
        ? t("trader.alerts.nowNone")
        : t("trader.alerts.now", { price: fmtPrice(p, this.deps.scale(v)) });
  }

  get value(): string | null {
    return this.symbol.value || null;
  }

  private fillSymbols(want: string | null): void {
    const markets = this.deps.markets();
    const keep = want ?? this.symbol.value;
    clear(this.symbol);
    for (const m of markets) this.symbol.append(h("option", { value: m.value }, m.label));
    if (markets.some((m) => m.value === keep)) this.symbol.value = keep;
    if (!markets.length) this.now.textContent = t("trader.alerts.noMarkets");
    this.pick(this.symbol.value || null);
  }

  private pick(value: string | null): void {
    this.deps.watching(value);
    this.quote();
  }

  private save(): void {
    const value = this.symbol.value;
    const symbol = this.deps.markets().find((m) => m.value === value)?.symbol ?? "";
    const price = parseNum(this.price.value);
    const dir = this.cond.value as AlertDir;
    const r = this.deps.book.add(
      {
        symbol,
        value,
        dir,
        price: price ?? Number.NaN,
        note: this.note.value,
        repeat: this.repeat.checked,
      },
      value ? this.deps.current(value) : null,
    );
    if (typeof r === "string") {
      this.problem.textContent = t(`trader.alerts.bad.${r}`);
      return;
    }
    this.problem.textContent = "";
    this.price.value = "";
    this.note.value = "";
    const shown = fmtPrice(r.price, this.deps.scale(value));
    toast(t("trader.alerts.saved", { symbol, cond: t(`trader.alerts.cond.${dir}`), price: shown }));
  }

  private row(a: PriceAlert): HTMLElement {
    const price = fmtPrice(a.price, this.deps.scale(a.value));
    const facts = [
      t(`trader.alerts.cond.${a.dir}`),
      price,
      a.repeat ? t("trader.alerts.repeats") : t("trader.alerts.once"),
    ];
    if (a.hit !== null) facts.push(t("trader.alerts.firedAt", { time: timeOf(a.hit) }));
    return h(
      "li",
      { class: "alerts-row", "data-active": String(a.active), "data-id": a.id },
      h("strong", { class: "alerts-sym" }, a.symbol),
      h("span", { class: "alerts-facts" }, facts.join(" · ")),
      a.note ? h("span", { class: "alerts-note muted" }, a.note) : null,
      a.active
        ? null
        : h(
            "button",
            { type: "button", class: "btn btn-small", onclick: () => this.deps.book.rearm(a.id) },
            t("trader.alerts.rearm"),
          ),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-small btn-ghost alerts-remove",
          "aria-label": t("trader.alerts.remove", { symbol: a.symbol, price }),
          onclick: () => this.deps.book.remove(a.id),
        },
        "×",
      ),
    );
  }

  private paintList(): void {
    const all = this.deps.book.list();
    const waiting = all.filter((a) => a.active);
    const fired = all.filter((a) => !a.active);
    clear(this.list);
    if (!all.length) {
      this.list.append(h("p", { class: "alerts-empty muted" }, t("trader.alerts.empty")));
      return;
    }
    const group = (title: string, items: readonly PriceAlert[]) =>
      items.length
        ? [
            h("h4", { class: "alerts-group" }, title),
            h("ul", { class: "alerts-ul" }, ...items.map((a) => this.row(a))),
          ]
        : [];
    this.list.append(
      ...group(t("trader.alerts.waiting", { n: waiting.length }), waiting),
      ...group(t("trader.alerts.fired", { n: fired.length }), fired),
    );
  }
}

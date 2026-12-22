// The top of the panel: which page and pair it shows, the price beside the page's own, and the
// question to allow a site.
import { TIMEFRAMES, TIMEFRAME_MS, barOpen, type FeedState } from "@glot-studio/data-feed";
import { clock, num, priceDigits } from "../format";
import type { MessageKey, T } from "../i18n";
import { mismatch, typedPair } from "../market";
import { h } from "./dom";
import type { Model } from "./model";
import { allow, isAllowed, siteNames } from "./tab";

/** A page price further than this from Lens's is probably another instrument. */
const FAR = 0.03;

const STATE: Record<FeedState, MessageKey> = {
  connecting: "feed.connecting",
  live: "feed.live",
  stale: "feed.stale",
  offline: "feed.offline",
  gap: "feed.gap",
};

export class Header {
  readonly el = h("section", { class: "head" });
  private readonly ask = h("div", { class: "ask", hidden: true });
  private readonly notes = h("div", { class: "notes" });
  private readonly source = h("p", { class: "source muted" });
  private readonly pair = h("h1", { class: "pair" });
  private readonly price = h("output", { class: "price mono", "aria-live": "off" });
  private readonly state = h("span", { class: "state", role: "status" });
  private readonly closes = h("span", { class: "muted mono" });
  private readonly form: HTMLFormElement;
  private readonly input: HTMLInputElement;
  private readonly bad = h("p", { class: "problem", role: "alert", hidden: true });
  private readonly followButton: HTMLButtonElement;
  private readonly tfs: HTMLButtonElement[];
  /** Sites the person answered "just this once" for, until the panel closes. */
  private readonly later = new Set<string>();

  constructor(
    private readonly model: Model,
    private readonly t: T,
  ) {
    this.input = h("input", {
      id: "pair",
      placeholder: t("pair.placeholder"),
      autocomplete: "off",
      spellcheck: "false",
      "aria-label": t("pair.label"),
    });
    this.followButton = h(
      "button",
      { type: "button", class: "link", hidden: true, onclick: () => model.pick(null) },
      t("pair.follow"),
    );
    this.form = h(
      "form",
      { class: "pick" },
      this.input,
      h("button", { type: "submit", class: "small" }, t("pair.show")),
    );
    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const p = typedPair(this.input.value);
      this.bad.hidden = p !== null;
      this.bad.textContent = t("pair.bad");
      if (!p) return;
      this.input.value = "";
      model.pick(p);
    });
    this.tfs = TIMEFRAMES.map((tf) =>
      h("button", { type: "button", "data-tf": tf, onclick: () => model.setTimeframe(tf) }, tf),
    );
    this.el.append(
      this.ask,
      h("div", { class: "row" }, this.pair, this.price),
      h("div", { class: "row small-row" }, this.source, this.state),
      this.notes,
      this.form,
      this.bad,
      this.followButton,
      h(
        "div",
        { class: "row" },
        h("div", { class: "tfs", role: "group", "aria-label": t("tf.label") }, ...this.tfs),
        this.closes,
      ),
    );
    setInterval(() => this.tick(), 1000);
  }

  update(): void {
    const { model, t } = this;
    this.pair.textContent = model.label || t("pair.label");
    this.source.textContent = model.market ? t(`price.source.${model.market.source}`) : "";
    for (const b of this.tfs) {
      const on = b.dataset.tf === model.saved.timeframe;
      b.setAttribute("aria-pressed", String(on));
    }
    this.followButton.hidden = !(model.manual && model.page?.market);
    this.updatePrice();
    void this.updateAsk();
  }

  updatePrice(): void {
    const { model, t } = this;
    const last = model.lastPrice;
    const digits = model.digits ?? (last ? priceDigits(last) : 2);
    this.price.textContent = last === null ? "" : num(last, digits);
    const bars = model.feed?.bars ?? [];
    const before = bars.length > 1 ? Number(bars.at(-2)!.close) : last;
    this.price.dataset.way = last === null || before === null || last >= before ? "up" : "down";
    const state = model.feed && !model.feedError ? model.feed.status.state : null;
    const label = state ? t(STATE[state]) : "";
    if (this.state.textContent !== label) this.state.textContent = label;
    this.state.dataset.state = state ?? "";
    this.updateNotes(last, digits);
    this.tick();
  }

  private updateNotes(last: number | null, digits: number): void {
    const { model, t } = this;
    const lines: (Node | string)[] = [];
    const page = model.pageMarket;
    if (!model.pair) {
      lines.push(model.page ? t("site.unknown", { sites: siteNames() }) : t("site.closed"));
    } else if (!model.market) {
      lines.push(t("price.none", { pair: model.label }));
    } else if (model.feedError) {
      lines.push(
        model.feedError.unknown
          ? t("feed.unknown", { pair: model.label })
          : t("feed.failed", { reason: model.feedError.reason }),
      );
    }
    if (page && model.market && last !== null) {
      const kind = mismatch(page, model.market);
      if (page.price !== null && Math.abs(page.price / last - 1) > FAR)
        lines.push(t("price.far", { page: num(page.price, priceDigits(page.price), 0) }));
      else if (page.price !== null) {
        const gap = page.price - last;
        const text = (gap > 0 ? "+" : "") + num(gap, digits);
        lines.push(
          `${t("price.page", { price: num(page.price, digits) })} · ${t("price.gap", { gap: text })}`,
        );
      }
      if (kind === "perp") lines.push(t("price.perp"));
      if (kind === "quote")
        lines.push(t("price.quote", { page: page.quote || "?", shown: model.market.quote }));
    }
    const key = lines.join("\n");
    if (this.notes.dataset.key === key) return;
    this.notes.dataset.key = key;
    this.notes.replaceChildren(...lines.map((l) => h("p", {}, l)));
    if (model.feedError && !model.feedError.unknown)
      this.notes.append(
        h(
          "button",
          { type: "button", class: "small", onclick: () => model.retry() },
          t("feed.retry"),
        ),
      );
  }

  private tick(): void {
    const tf = this.model.saved.timeframe;
    const now = Date.now();
    this.closes.textContent = this.model.market
      ? this.t("price.closes", { time: clock(barOpen(now, tf) + TIMEFRAME_MS[tf] - now) })
      : "";
  }

  /** The question to allow the site beside the panel, once per site. */
  private async updateAsk(): Promise<void> {
    const { t } = this;
    const site = this.model.page?.site ?? null;
    const show = site !== null && !this.later.has(site.id) && !(await isAllowed(site));
    if (site !== (this.model.page?.site ?? null)) return; // the tab changed meanwhile
    this.ask.hidden = !show;
    if (!show || this.ask.dataset.site === site.id) return;
    this.ask.dataset.site = site.id;
    this.ask.replaceChildren(
      h("h2", {}, t("site.askTitle", { site: site.name })),
      h("p", {}, t("site.askReads")),
      h("p", { class: "muted" }, t("site.askNever")),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          {
            type: "button",
            class: "primary",
            onclick: () => void allow(site).then(() => this.updateAsk()),
          },
          t("site.allow", { site: site.name }),
        ),
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              this.later.add(site.id);
              this.ask.hidden = true;
            },
          },
          t("site.later"),
        ),
      ),
    );
  }
}

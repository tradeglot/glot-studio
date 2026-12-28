// The Ideas tab of the Markets section: the trend of every symbol on five time frames, and the ideas the
// multi-timeframe scan found, each with its levels, how far price is from the entry, the time left and
// one press that fills the ticket. Nothing here sends an order.
import { t, type MessageKey } from "../../i18n";
import type { IdeaFeed } from "../../trader/idea-feed";
import {
  IDEA_FRAMES,
  PARTNER_POINTS,
  TREND_FRAMES,
  countdown,
  sortIdeas,
  type IdeaFrame,
  type LiveIdea,
  type Sort,
} from "../../trader/ideas";
import { clear, h } from "../dom";
import { toast } from "../toast";
import { IdeaNotice, type NoticeApi } from "./idea-notice";

export interface IdeaActions {
  /** Shows the symbol's chart on this frame. */
  chart: (symbol: string, tf: string) => void;
  /** Fills the ticket of the account in use. */
  fill: (i: LiveIdea) => void;
  price: (symbol: string, p: number) => string;
}

const SORTS: readonly Sort[] = ["new", "score", "near"];
const MARK = { "1": "\u25b2", "-1": "\u25bc", "0": "\u2013", null: "\u00b7" } as const;
const TREND = { "1": "up", "-1": "down", "0": "flat", null: "none" } as const;

export class IdeasView {
  readonly el: HTMLElement;
  private sort: Sort = "new";
  private frame: IdeaFrame | null = null;
  private readonly body = h("tbody");
  private readonly list = h("ol", { class: "idea-list" });
  private readonly status = h("p", { class: "idea-status muted", role: "status" });
  private readonly undo = h("p", { class: "idea-undo", role: "status" });
  private readonly count = h("span", { class: "muted" });
  private readonly sorts: HTMLButtonElement[];
  private readonly frames: HTMLButtonElement[];
  private readonly notice: IdeaNotice;
  private readonly cards = new Map<string, { el: HTMLElement; key: string; tick: () => void }>();
  private clock: ReturnType<typeof setInterval> | null = null;
  private queued = false;

  constructor(
    private readonly feed: IdeaFeed,
    private readonly act: IdeaActions,
    api: NoticeApi,
  ) {
    const chip = (label: string, data: string, fn: () => void) =>
      h("button", { type: "button", class: "cal-chip", "data-pick": data, onclick: fn }, label);
    this.sorts = SORTS.map((s) =>
      chip(t(`ideas.sort.${s}` as MessageKey), s, () => ((this.sort = s), this.render())),
    );
    this.frames = [null, ...IDEA_FRAMES].map((f) =>
      chip(f ?? t("ideas.all"), f ?? "all", () => ((this.frame = f), this.render())),
    );
    this.notice = new IdeaNotice(api);
    const group = (label: string, buttons: HTMLElement[]) =>
      h("div", { class: "cal-filters", role: "group", "aria-label": label }, ...buttons);
    this.el = h(
      "section",
      { class: "ideas-view", "aria-label": t("ideas.title") },
      h("p", { class: "idea-intro muted" }, t("ideas.intro")),
      h("div", { class: "idea-trends" }, this.trendTable()),
      h(
        "div",
        { class: "idea-bar" },
        h("h3", {}, t("ideas.found"), " ", this.count),
        group(t("ideas.sort"), this.sorts),
        group(t("ideas.frame"), this.frames),
        this.notice.el,
      ),
      this.status,
      this.undo,
      this.list,
      h(
        "details",
        { class: "idea-how" },
        h("summary", {}, t("ideas.how")),
        ...(["scan", "score", "gone", "levels"] as const).map((k) =>
          h("p", {}, t(`ideas.how.${k}`, { n: PARTNER_POINTS })),
        ),
      ),
      h("p", { class: "idea-risk muted" }, t("ideas.risk")),
    );
    feed.onChange = () => this.queue();
  }

  open(): void {
    this.feed.open();
    void this.notice.load();
    this.clock ??= setInterval(() => this.render(), 1000);
    this.render();
  }

  close(): void {
    this.feed.close();
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
  }

  private trendTable(): HTMLElement {
    return h(
      "table",
      {},
      h("caption", {}, t("ideas.trends")),
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col" }, t("ideas.symbol")),
          h("th", { scope: "col", class: "num" }, t("ideas.price")),
          ...TREND_FRAMES.map((f) => h("th", { scope: "col", class: "mid" }, f)),
        ),
      ),
      this.body,
    );
  }

  private queue(): void {
    if (this.queued || !this.clock) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.render();
    });
  }

  render(): void {
    this.sorts.forEach((b, i) => b.setAttribute("aria-pressed", String(SORTS[i] === this.sort)));
    const all = [null, ...IDEA_FRAMES];
    this.frames.forEach((b, i) => b.setAttribute("aria-pressed", String(all[i] === this.frame)));
    this.renderTrends();
    const live = this.feed.live();
    const shown = sortIdeas(
      live.filter((i) => !this.frame || i.tf === this.frame),
      this.sort,
    );
    this.count.textContent = this.feed.data ? `(${shown.length})` : "";
    this.status.textContent = this.feed.failed
      ? t("ideas.failed")
      : !this.feed.data
        ? t("ideas.loading")
        : shown.length
          ? ""
          : t(live.length ? "ideas.noneFrame" : "ideas.none");
    this.renderCards(shown);
  }

  private readonly rowOf = new Map<string, HTMLElement[]>();

  private renderTrends(): void {
    const rows = this.feed.data?.trends ?? [];
    // Rows are kept, so a button under the pointer or the focus stays while prices move.
    if (rows.map((r) => r.symbol).join() !== [...this.rowOf.keys()].join()) {
      clear(this.body);
      this.rowOf.clear();
      for (const r of rows) {
        const price = h("td", { class: "num" });
        const cells = TREND_FRAMES.map((f) =>
          h("button", {
            type: "button",
            class: "idea-trend",
            onclick: () => this.act.chart(r.symbol, f),
          }),
        );
        const name = h("th", { scope: "row" }, r.symbol);
        const tds = cells.map((c) => h("td", { class: "mid" }, c));
        this.body.append(h("tr", { "data-symbol": r.symbol }, name, price, ...tds));
        this.rowOf.set(r.symbol, [price, ...cells]);
      }
    }
    for (const r of rows) {
      const [price, ...cells] = this.rowOf.get(r.symbol)!;
      const last = this.feed.last(r.symbol);
      price!.textContent = last === null ? "\u2013" : this.act.price(r.symbol, last);
      TREND_FRAMES.forEach((f, i) => {
        const v = String(r.frames[f]) as keyof typeof MARK;
        const c = cells[i]!;
        const label = `${r.symbol} ${f}: ${t(`ideas.trend.${TREND[v]}` as MessageKey)}`;
        if (c.getAttribute("aria-label") === label) return;
        c.textContent = MARK[v];
        c.dataset.dir = TREND[v];
        c.setAttribute("aria-label", label);
        c.title = label;
      });
    }
  }

  private renderCards(shown: LiveIdea[]): void {
    const keep = new Set(shown.map((i) => i.id));
    for (const [id, c] of this.cards)
      if (!keep.has(id)) {
        c.el.remove();
        this.cards.delete(id);
      }
    shown.forEach((i, n) => {
      // Drawn again only when what a press does changes; the running figures update in place.
      const key = `${i.chase}|${i.partner}|${i.score}`;
      let c = this.cards.get(i.id);
      if (!c || c.key !== key) {
        const made = { ...this.card(i), key };
        if (c) c.el.replaceWith(made.el);
        this.cards.set(i.id, made);
        c = made;
      }
      if (this.list.children[n] !== c.el)
        this.list.insertBefore(c.el, this.list.children[n] ?? null);
      c.tick();
    });
  }

  private card(first: LiveIdea): { el: HTMLElement; tick: () => void } {
    const { act, feed } = this;
    const p = (x: number) => act.price(first.symbol, x);
    const left = h("span", { class: "num" });
    const off = h("b", { class: "num" });
    const now = h("b", { class: "num" });
    const current = () => feed.live().find((x) => x.id === first.id) ?? null;
    const side = t(first.side === "BUY" ? "trader.buy" : "trader.sell");
    const why = h("p", { class: "idea-why", hidden: true }, this.why(first));
    const whyButton = h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost",
        "aria-expanded": "false",
        onclick: () => {
          why.hidden = !why.hidden;
          whyButton.setAttribute("aria-expanded", String(!why.hidden));
        },
      },
      t("ideas.why"),
    );
    const cell = (k: MessageKey, v: Node | string) =>
      h("div", {}, h("dt", {}, t(k)), h("dd", {}, v));
    const num = (x: number) => h("b", { class: "num" }, p(x));
    const go = () => {
      const i = current();
      if (i) act.fill(i);
      else toast(t("ideas.gone"));
      this.render();
    };
    const el = h(
      "li",
      { class: "idea-card", "data-id": first.id, "data-side": first.side },
      h(
        "div",
        { class: "idea-head" },
        h("span", { class: "idea-side" }, side),
        h("b", {}, first.symbol),
        h("span", { class: "idea-tf" }, first.tf),
        h(
          "span",
          { class: "idea-when", "data-chase": String(first.chase) },
          t(first.chase ? "ideas.wait" : "ideas.ready"),
        ),
        h(
          "span",
          { class: "idea-score num", title: t("ideas.scoreHint") },
          t("ideas.score", { n: first.score }),
        ),
        left,
      ),
      h(
        "dl",
        { class: "idea-levels" },
        cell("ideas.entry", num(first.price)),
        cell("ideas.now", now),
        cell("ideas.off", off),
        cell("ideas.stop", num(first.sl)),
        cell("ideas.target", num(first.tp)),
        cell("ideas.ratio", h("b", { class: "num" }, `1:${first.ratio.toFixed(1)}`)),
      ),
      why,
      h(
        "div",
        { class: "idea-actions" },
        h(
          "button",
          { type: "button", class: "btn idea-fill", "data-side": first.side, onclick: go },
          t(first.chase ? "ideas.fillLimit" : "ideas.fill", { side }),
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-ghost",
            onclick: () => act.chart(first.symbol, first.tf),
          },
          t("ideas.chart"),
        ),
        whyButton,
        h(
          "button",
          { type: "button", class: "btn btn-ghost idea-drop", onclick: () => this.drop(first) },
          t("ideas.drop"),
        ),
      ),
    );
    const tick = () => {
      const i = current();
      if (!i) return;
      left.textContent = t("ideas.left", { time: countdown(i.left) });
      now.textContent = p(i.last);
      off.textContent = `${i.off < 0 ? "\u2212" : "+"}${Math.abs(i.off).toFixed(2)}R`;
      off.dataset.dir = i.off < 0 ? "down" : "up";
    };
    return { el, tick };
  }

  private why(i: LiveIdea): string {
    const parts = [t("ideas.why.agree", { n: i.agree })];
    if (i.strong) parts.push(t("ideas.why.strong"));
    if (i.active) parts.push(t("ideas.why.active"));
    if (i.partner) parts.push(t("ideas.why.partner", { n: PARTNER_POINTS }));
    return parts.join(" ");
  }

  private drop(i: LiveIdea): void {
    this.feed.drop(i);
    const undo = h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost",
        onclick: () => {
          this.undo.replaceChildren();
          this.feed.restore(i.id);
        },
      },
      t("ideas.undo"),
    );
    this.undo.replaceChildren(t("ideas.dropped", { s: `${i.symbol} ${i.tf}` }), " ", undo);
    undo.focus();
    this.render();
  }
}

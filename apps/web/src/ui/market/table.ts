// Market table: the first tab of the Markets section (also opened with "Expand" in the
// watchlist), with four lists (Watching,
// Opportunities, Price alerts, All symbols), each row with price, change today, and, when the partner
// scores are shown, score, side and state; a star adds or removes the symbol from the watchlist.
// Without scores the partner columns are left out and a line says why. The suggestion detail sits
// on the right. Prices come from read-only M15 feeds that run only while the table is open.
import { t } from "../../i18n";
import { WatchFeeds } from "../../run/watch-feeds";
import { paperSymbol } from "../../trader/paper-session";
import { throttle } from "../../trader/paper-math";
import type { ScoreFeed } from "../../trader/score-feed";
import { OPEN_STATES, signalState, type Signal } from "../../trader/scores";
import { clear, h } from "../dom";
import type { SymbolEntry } from "../symbol-list";
import { changeOf, direction, formatPct, formatPrice } from "../watchlist-model";
import { hiddenText, sideBadge, stateBadge } from "./badges";
import type { Pick, SuggestionDetail } from "./detail";

export type MarketTab = "watching" | "opportunities" | "alerts" | "all";
const TABS: readonly MarketTab[] = ["watching", "opportunities", "alerts", "all"];
/** Most rows with a running price feed at once. */
const MAX_FEEDS = 20;

export interface MarketTableDeps {
  feed: ScoreFeed;
  detail: SuggestionDetail;
  /** Live markets the chart can show. */
  entries: () => SymbolEntry[];
  watching: () => readonly string[];
  alertValues: () => readonly string[];
  toggleWatch: (value: string) => void;
  /** Last price of a paper symbol from the paper session, when the table has none. */
  quote: (symbol: string) => number | null;
  onClose: () => void;
}

interface Row {
  entry: SymbolEntry;
  symbol: string;
  signal: Signal | null;
}

interface Cells {
  row: Row;
  price: HTMLElement;
  pct: HTMLElement;
  state: HTMLElement | null;
  tr: HTMLTableRowElement;
}

export class MarketTable {
  readonly el: HTMLElement;
  private tab: MarketTab = "watching";
  private selected: string | null = null;
  private readonly feeds = new WatchFeeds();
  private readonly cells = new Map<string, Cells>();
  private readonly tabs: HTMLButtonElement[];
  private readonly note = h("p", { class: "mk-note muted", role: "status" });
  private readonly table = h("table", { class: "mk-table" });
  private readonly panel = h("div", {
    class: "mk-scroll",
    role: "tabpanel",
    id: "mk-panel",
    tabindex: "0",
  });

  constructor(private readonly d: MarketTableDeps) {
    this.tabs = TABS.map((id) =>
      h("button", {
        type: "button",
        role: "tab",
        id: `mk-tab-${id}`,
        class: "pf-tab mk-tab",
        "data-tab": id,
        "aria-controls": "mk-panel",
        onclick: () => this.setTab(id),
        onkeydown: (e: Event) => this.tabKey(e as KeyboardEvent, id),
      }),
    );
    this.panel.append(this.table);
    const head = h(
      "div",
      { class: "mk-head" },
      h("h2", { class: "mk-title", id: "mk-title" }, t("market.title")),
      h("div", { class: "pf-tabs", role: "tablist", "aria-label": t("market.tabs") }, ...this.tabs),
      h(
        "button",
        { type: "button", class: "btn btn-ghost mk-close", onclick: () => this.d.onClose() },
        t("market.close"),
      ),
    );
    this.el = h(
      "section",
      { class: "market-table-view", hidden: true, "aria-labelledby": "mk-title" },
      h("div", { class: "mk-main" }, head, this.note, this.panel),
      d.detail.el,
    );
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) d.onClose();
    });
    const live = throttle(() => this.live(), 1000);
    this.feeds.onUpdate = (v) => {
      this.price(v);
      live();
    };
    d.feed.subscribe(() => this.isOpen && this.render());
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(): void {
    if (this.isOpen) return;
    this.el.hidden = false;
    this.tab =
      this.d.feed.shown && this.rowsOf("opportunities").length ? "opportunities" : this.tab;
    this.render();
    void this.d.feed.refresh();
  }

  /** Puts the focus on the chosen list's tab (after "Expand"). */
  focus(): void {
    this.tabs.find((b) => b.dataset.tab === this.tab)?.focus();
  }

  close(): void {
    this.el.hidden = true;
    this.feeds.stopAll();
  }

  /** Draws the tabs, rows and detail again (scores, watchlist or alerts changed). */
  render(): void {
    if (!this.isOpen) return;
    const counts: Record<MarketTab, number> = {
      watching: this.d.watching().length,
      opportunities: this.rowsOf("opportunities").length,
      alerts: this.rowsOf("alerts").length,
      all: 0,
    };
    for (const b of this.tabs) {
      const id = b.dataset.tab as MarketTab;
      b.textContent = id === "all" ? t("market.tab.all") : t(`market.tab.${id}`, { n: counts[id] });
      b.setAttribute("aria-selected", String(id === this.tab));
      b.tabIndex = id === this.tab ? 0 : -1;
    }
    this.panel.setAttribute("aria-labelledby", `mk-tab-${this.tab}`);
    const status = this.d.feed.status;
    this.note.textContent =
      status === "loading" ? t("market.hidden.loading") : (hiddenText(status) ?? t("market.label"));
    this.note.hidden = status === "accountsOff";
    const rows = this.rowsOf(this.tab);
    this.drawTable(rows);
    this.feeds.sync(rows.slice(0, MAX_FEEDS).map((r) => r.entry.value));
    for (const r of rows) this.price(r.entry.value);
    this.showDetail(rows);
  }

  private rowsOf(tab: MarketTab): Row[] {
    const entries = this.d.entries();
    const byValue = new Map(entries.map((e) => [e.value, e]));
    const pick = (values: readonly string[]) =>
      [...new Set(values)].flatMap((v) => (byValue.get(v) ? [byValue.get(v)!] : []));
    const list =
      tab === "watching"
        ? pick(this.d.watching())
        : tab === "alerts"
          ? pick(this.d.alertValues())
          : entries;
    const rows = list.flatMap((entry): Row[] => {
      const symbol = paperSymbol(entry.value);
      if (!symbol) return [];
      const signal = this.d.feed.shown ? (this.d.feed.signals.get(symbol) ?? null) : null;
      return [{ entry, symbol, signal }];
    });
    if (tab !== "opportunities") return rows;
    return rows
      .filter((r) => r.signal && OPEN_STATES.includes(signalState(r.signal, this.last(r))))
      .sort((a, b) => b.signal!.score - a.signal!.score);
  }

  private last(r: Row): number | null {
    const bar = this.feeds.bars(r.entry.value).at(-1);
    const n = bar ? Number(bar.close) : NaN;
    return Number.isFinite(n) ? n : this.d.quote(r.symbol);
  }

  private drawTable(rows: Row[]): void {
    const scores = this.d.feed.shown;
    const th = (key: Parameters<typeof t>[0], cls = "", title?: string) =>
      h("th", { scope: "col", class: cls, ...(title ? { title } : {}) }, t(key));
    clear(this.table);
    this.cells.clear();
    this.table.append(
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          th("market.col.symbol"),
          th("market.col.price", "num"),
          th("market.col.change", "num", t("market.col.changeHint")),
          ...(scores
            ? [th("market.col.score", "num"), th("market.col.side"), th("market.col.state")]
            : []),
          th("market.col.watch", "mk-star-col"),
        ),
      ),
    );
    const body = h("tbody", {});
    if (!rows.length)
      body.append(
        h(
          "tr",
          {},
          h(
            "td",
            { colspan: scores ? 7 : 4, class: "mk-empty muted" },
            t(`market.empty.${this.tab}`),
          ),
        ),
      );
    for (const r of rows) body.append(this.row(r, scores));
    this.table.append(body);
  }

  private row(r: Row, scores: boolean): HTMLTableRowElement {
    const value = r.entry.value;
    const price = h("td", { class: "num mk-price" }, "\u2013");
    const pct = h("td", { class: "num mk-pct" }, "");
    const watched = this.d.watching().includes(value);
    const tr = h(
      "tr",
      { "data-value": value, "data-symbol": r.symbol },
      h(
        "td",
        {},
        h(
          "button",
          {
            type: "button",
            class: "mk-pick",
            "aria-current": String(this.selected === value),
            onclick: () => {
              this.selected = value;
              this.render();
              this.focusIn(value, ".mk-pick");
            },
          },
          h("span", { class: "mk-code" }, r.entry.symbol),
          h("span", { class: "mk-name muted" }, r.entry.name),
        ),
      ),
      price,
      pct,
    );
    let state: HTMLElement | null = null;
    if (scores) {
      const s = r.signal;
      state = h(
        "td",
        { class: "mk-state-cell" },
        s ? stateBadge(signalState(s, this.last(r))) : "",
      );
      tr.append(
        h("td", { class: "num mk-score" }, s ? String(s.score) : "\u2013"),
        h("td", {}, s ? sideBadge(s) : ""),
        state,
      );
    }
    const star = t(watched ? "market.star.remove" : "market.star.add", { s: r.entry.symbol });
    tr.append(
      h(
        "td",
        { class: "mk-star-col" },
        h(
          "button",
          {
            type: "button",
            class: "mk-star",
            "aria-pressed": String(watched),
            "aria-label": star,
            title: star,
            onclick: () => {
              this.d.toggleWatch(value);
              this.render();
              this.focusIn(value, ".mk-star");
            },
          },
          watched ? "\u2605" : "\u2606",
        ),
      ),
    );
    this.cells.set(value, { row: r, price, pct, state, tr });
    return tr;
  }

  private price(value: string): void {
    const c = this.cells.get(value);
    if (!c) return;
    const ch = changeOf(this.feeds.bars(value), Date.now());
    c.price.textContent = ch ? formatPrice(ch.last, this.feeds.scale(value)) : "\u2013";
    c.pct.textContent = ch ? formatPct(ch.pct) : "";
    c.tr.dataset.dir = ch ? direction(ch.pct) : "flat";
  }

  /** New prices: state badges and the detail follow (at most once a second). */
  private live(): void {
    if (!this.isOpen) return;
    for (const c of this.cells.values())
      if (c.state && c.row.signal)
        c.state.replaceChildren(stateBadge(signalState(c.row.signal, this.last(c.row))));
    this.showDetail([...this.cells.values()].map((c) => c.row));
  }

  private showDetail(rows: Row[]): void {
    const chosen =
      rows.find((r) => r.entry.value === this.selected) ??
      rows.find((r) => r.signal) ??
      rows[0] ??
      null;
    this.selected = chosen?.entry.value ?? null;
    for (const b of this.table.querySelectorAll<HTMLElement>(".mk-pick"))
      b.setAttribute("aria-current", String(b.closest("tr")?.dataset.value === this.selected));
    const pick: Pick | null = chosen
      ? {
          value: chosen.entry.value,
          symbol: chosen.symbol,
          signal: chosen.signal,
          last: this.last(chosen),
        }
      : null;
    this.d.detail.show(pick, this.d.feed.status);
  }

  private focusIn(value: string, cls: string): void {
    this.table.querySelector<HTMLElement>(`tr[data-value="${CSS.escape(value)}"] ${cls}`)?.focus();
  }

  private setTab(id: MarketTab): void {
    this.tab = id;
    this.selected = null;
    this.render();
  }

  private tabKey(e: KeyboardEvent, id: MarketTab): void {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = TABS.indexOf(id) + (e.key === "ArrowRight" ? 1 : -1);
    const next = TABS[(i + TABS.length) % TABS.length]!;
    this.setTab(next);
    this.tabs.find((b) => b.dataset.tab === next)?.focus();
  }
}

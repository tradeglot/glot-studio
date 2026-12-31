// Watchlist: a column on the left
// of the chart in the Trader role (pick a symbol, read the chart, fill the ticket, left to right) with the last price and change of each followed symbol. Wide
// windows show it as a column (closable, remembered); at 1279 px and below it opens over the
// chart from the toolbar button; phones do not show it. Click a row to chart it; add with the
// symbol search, remove and reorder with buttons, Alt+Arrow keys or drag. Read-only: no orders.
import { t } from "../i18n";
import { referenceMarkets, LIVE_PREFIX } from "../run/live";
import { WatchFeeds } from "../run/watch-feeds";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";
import { icon } from "./layout";
import { PHONE_QUERY } from "./phone";
import type { SymbolEntry } from "./symbol-list";
import { SymbolSearch } from "./symbol-search";
import { symbolEntries, type TraderChart } from "./trader-bar";
import {
  WATCH_LIMIT,
  addSymbol,
  changeOf,
  defaultList,
  direction,
  formatPct,
  formatPrice,
  loadList,
  loadOpen,
  moveSymbol,
  removeSymbol,
  saveList,
  saveOpen,
  sparkPoints,
} from "./watchlist-model";

const NARROW_QUERY = "(max-width: 1279px)";
/** A list with bullets. */
const LIST = "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1";
const SVG = "http://www.w3.org/2000/svg";

interface RowRefs {
  row: HTMLLIElement;
  open: HTMLButtonElement;
  price: HTMLElement;
  pct: HTMLElement;
  line: SVGPolylineElement;
}

const utcTime = (ms: number): string => new Date(ms).toISOString().slice(11, 16);

export class Watchlist {
  readonly el: HTMLElement;
  readonly toggle: HTMLButtonElement;
  private list: string[];
  private saved: boolean;
  private wideOpen = loadOpen();
  private narrowOpen = false;
  private readonly feeds = new WatchFeeds();
  private readonly rows = new Map<string, RowRefs>();
  private readonly ol = h("ol", { class: "watch-rows", "aria-labelledby": "watchlist-title" });
  private readonly count = h("span", { class: "watch-count muted" });
  private readonly note = h("p", { class: "watch-note", role: "status" });
  private readonly narrow = window.matchMedia(NARROW_QUERY);
  private readonly phone = window.matchMedia(PHONE_QUERY);
  private dragFrom = -1;
  /** Called after the rows are drawn again (partner scores, `ui/market/watch-scores.ts`). */
  onRender: () => void = () => undefined;
  /** Sell and Buy of a row (`trader/market-wire.ts`): fill the ticket, send nothing. */
  onTrade: (value: string, side: "BUY" | "SELL") => void = () => undefined;
  /** Called after the person changes the list (`trader/watch-sync.ts`). */
  onChange: () => void = () => undefined;

  constructor(
    private readonly host: HTMLElement,
    private readonly chart: TraderChart,
    private readonly ws: Workspace,
  ) {
    const stored = loadList();
    this.saved = stored !== null;
    this.list = stored ?? [];
    const search = new SymbolSearch({
      entries: () => this.liveEntries().filter((e) => !this.list.includes(e.value)),
      onPick: (e) => this.add(e.value),
      className: "watch-add",
      label: t("watch.add"),
      onEscape: () => this.narrowOpen && this.narrow.matches && this.setOpen(false, true),
    });
    search.input.placeholder = t("watch.addPlaceholder");
    this.el = h(
      "section",
      { class: "watchlist", id: "watchlist", "aria-labelledby": "watchlist-title" },
      h(
        "div",
        { class: "watch-head" },
        h("h2", { id: "watchlist-title" }, t("watch.title")),
        this.count,
        h(
          "button",
          {
            type: "button",
            class: "watch-close",
            "aria-label": t("watch.hide"),
            title: t("watch.hide"),
            onclick: () => this.setOpen(false, true),
          },
          "\u00d7",
        ),
      ),
      search.el,
      this.note,
      this.ol,
      h("p", { class: "watch-foot muted" }, t("watch.foot")),
    );
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.narrow.matches && this.narrowOpen) this.setOpen(false, true);
    });
    this.toggle = h(
      "button",
      {
        type: "button",
        class: "watchlist-toggle",
        "aria-controls": "watchlist",
        onclick: () => this.setOpen(!this.isOpen(), false),
      },
      icon(LIST),
      h("span", { class: "watchlist-toggle-text" }, t("watch.title")),
    );
    this.feeds.onUpdate = (v) => this.update(v);
    this.narrow.addEventListener("change", () => this.sync());
    this.phone.addEventListener("change", () => this.sync());
    new MutationObserver(() => this.sync()).observe(document.body, {
      attributes: true,
      attributeFilter: ["data-role"],
    });
    ws.onChange(() => this.render());
    this.render();
    void chart.marketsReady.then(() => {
      if (!this.saved) this.list = defaultList(this.known(), this.referenceValues());
      this.render();
    });
  }

  /** Picker values of live markets known now. */
  private known(): string[] {
    return this.liveEntries().map((e) => e.value);
  }

  private referenceValues(): string[] {
    return referenceMarkets.map((m) => LIVE_PREFIX + m.id);
  }

  private liveEntries(): SymbolEntry[] {
    return symbolEntries(this.ws).filter((e) => e.kind === "live");
  }

  private isOpen(): boolean {
    return this.narrow.matches ? this.narrowOpen : this.wideOpen;
  }

  private setOpen(open: boolean, focusToggle: boolean): void {
    if (this.narrow.matches) this.narrowOpen = open;
    else {
      this.wideOpen = open;
      saveOpen(open);
    }
    this.sync();
    if (focusToggle) this.toggle.focus();
    else if (open) this.el.querySelector<HTMLElement>(".watch-open, input")?.focus();
  }

  /** Whether the list is on screen: Trader role, not a phone, and opened. */
  get shown(): boolean {
    return document.body.dataset.role === "trader" && !this.phone.matches && this.isOpen();
  }

  /** Values with a live stream now. */
  get streaming(): string[] {
    return this.feeds.running;
  }

  /** Applies visibility and starts or stops the streams to match. */
  sync(): void {
    const shown = this.shown;
    this.host.dataset.watch = shown ? "open" : "closed";
    this.toggle.setAttribute("aria-expanded", String(shown));
    this.toggle.title = t(shown ? "watch.hide" : "watch.show");
    if (shown) this.feeds.sync(this.list);
    else this.feeds.stopAll();
  }

  /** Adds a live market from the Ctrl/Cmd+K actions and opens the list if it was closed. */
  addFromSearch(value: string): void {
    if (!this.isOpen()) this.setOpen(true, false);
    this.add(value);
  }

  /** Marks the row on the chart now. */
  showPick(): void {
    const data = this.chart.pick.data;
    for (const [v, r] of this.rows) {
      if (v === data) r.open.setAttribute("aria-current", "true");
      else r.open.removeAttribute("aria-current");
    }
  }

  private change(next: string[], focus?: { value: string; cls: string }): void {
    this.list = next;
    this.saved = true;
    saveList(next);
    this.render();
    this.onChange();
    if (focus) this.rows.get(focus.value)?.row.querySelector<HTMLElement>(focus.cls)?.focus();
  }

  /** Adds a row; false when the list is full. `focus` false keeps the focus where it is. */
  add(value: string, focus = true): boolean {
    this.note.textContent = "";
    if (this.list.length >= WATCH_LIMIT) {
      this.note.textContent = t("watch.full", { n: WATCH_LIMIT });
      return false;
    }
    this.change(addSymbol(this.list, value), focus ? { value, cls: ".watch-open" } : undefined);
    return true;
  }

  /** Last price of a shown row's feed, or null. */
  last(value: string): number | null {
    const n = Number(this.feeds.bars(value).at(-1)?.close);
    return Number.isFinite(n) && this.feeds.bars(value).length ? n : null;
  }

  /** Values in the list, in order. */
  get values(): readonly string[] {
    return this.list;
  }

  /** The person's own list, or null while it still is the default one. */
  own(): readonly string[] | null {
    return this.saved ? this.list : null;
  }

  /** Shows the list as joined with the account's; not a change by the person. */
  adopt(values: string[]): void {
    this.list = values;
    this.saved = true;
    saveList(values);
    this.render();
  }

  /** Removes a row; `focus` false keeps the focus where it is (the market table's star). */
  remove(value: string, focus = true): void {
    const i = this.list.indexOf(value);
    const next = removeSymbol(this.list, value);
    this.note.textContent = "";
    this.change(next);
    if (!focus) return;
    const neighbor = next[Math.min(i, next.length - 1)];
    const target = neighbor ? this.rows.get(neighbor)?.open : this.el.querySelector("input");
    target?.focus();
  }

  private move(value: string, by: number, cls: string): void {
    const i = this.list.indexOf(value);
    if (i < 0 || i + by < 0 || i + by >= this.list.length) return;
    this.change(moveSymbol(this.list, i, i + by), { value, cls });
  }

  private render(): void {
    const entries = new Map(this.liveEntries().map((e) => [e.value, e]));
    clear(this.ol);
    this.rows.clear();
    this.list.forEach((v, i) => this.ol.append(this.row(v, i, entries.get(v))));
    if (!this.list.length)
      this.ol.append(h("li", { class: "watch-empty muted" }, t("watch.empty")));
    this.count.textContent = t("watch.count", { n: this.list.length, max: WATCH_LIMIT });
    this.sync();
    for (const v of this.list) this.update(v);
    this.showPick();
    this.onRender();
  }

  private row(value: string, index: number, entry: SymbolEntry | undefined): HTMLLIElement {
    const symbol = entry?.symbol ?? value.replace(LIVE_PREFIX, "");
    const price = h("span", { class: "watch-price" }, "\u2013");
    const pct = h("span", { class: "watch-pct" }, "");
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "watch-spark");
    svg.setAttribute("viewBox", "0 0 48 16");
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(SVG, "polyline");
    svg.append(line);
    const open = h(
      "button",
      {
        type: "button",
        class: "watch-open",
        disabled: !entry,
        title: entry ? t("watch.openHint") : t("watch.unavailable"),
        onclick: () => this.chart.selectData(value, this.chart.pick.timeframe),
        onkeydown: (e: Event) => this.rowKey(e as KeyboardEvent, value),
      },
      h("span", { class: "watch-code" }, symbol),
      h("span", { class: "watch-name muted" }, entry ? entry.source : t("watch.unavailable")),
      price,
      pct,
      svg,
    );
    const tool = (cls: string, label: string, text: string, fn: () => void, off = false) =>
      h(
        "button",
        {
          type: "button",
          class: `watch-tool ${cls}`,
          "aria-label": label,
          title: label,
          disabled: off,
          onclick: fn,
        },
        text,
      );
    const last = this.list.length - 1;
    const row = h(
      "li",
      { class: "watch-row", "data-value": value, draggable: "true" },
      open,
      h(
        "div",
        { class: "watch-tools" },
        tool(
          "watch-sell",
          t("watch.sell", { s: symbol }),
          t("trader.sell"),
          () => this.onTrade(value, "SELL"),
          !entry,
        ),
        tool(
          "watch-buy",
          t("watch.buy", { s: symbol }),
          t("trader.buy"),
          () => this.onTrade(value, "BUY"),
          !entry,
        ),
        tool(
          "watch-up",
          t("watch.up", { s: symbol }),
          "\u2191",
          () => this.move(value, -1, ".watch-up"),
          index === 0,
        ),
        tool(
          "watch-down",
          t("watch.down", { s: symbol }),
          "\u2193",
          () => this.move(value, 1, ".watch-down"),
          index === last,
        ),
        tool("watch-remove", t("watch.remove", { s: symbol }), "\u00d7", () => this.remove(value)),
      ),
    );
    this.drag(row, value);
    this.rows.set(value, { row, open, price, pct, line });
    return row;
  }

  private rowKey(e: KeyboardEvent, value: string): void {
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      this.move(value, e.key === "ArrowUp" ? -1 : 1, ".watch-open");
    } else if (e.key === "Delete") {
      e.preventDefault();
      this.remove(value);
    }
  }

  private drag(row: HTMLLIElement, value: string): void {
    row.addEventListener("dragstart", (e) => {
      this.dragFrom = this.list.indexOf(value);
      e.dataTransfer?.setData("text/plain", value);
      row.classList.add("dragging");
    });
    row.addEventListener("dragend", () => row.classList.remove("dragging"));
    row.addEventListener("dragover", (e) => e.preventDefault());
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      const to = this.list.indexOf(value);
      if (this.dragFrom >= 0 && to >= 0 && this.dragFrom !== to)
        this.change(moveSymbol(this.list, this.dragFrom, to));
      this.dragFrom = -1;
    });
  }

  private update(value: string): void {
    const r = this.rows.get(value);
    if (!r) return;
    const c = changeOf(this.feeds.bars(value), Date.now());
    const offline = this.feeds.status(value)?.state === "offline";
    r.price.textContent = c ? formatPrice(c.last, this.feeds.scale(value)) : "\u2013";
    r.pct.textContent = c ? formatPct(c.pct) : "";
    r.row.dataset.dir = c ? direction(c.pct) : "flat";
    r.row.dataset.basis = c?.basis ?? "";
    r.pct.title = !c
      ? ""
      : c.basis === "day"
        ? t("watch.sinceDay")
        : t("watch.sinceFirst", { time: utcTime(c.since) });
    r.price.title = offline ? t("watch.offline") : "";
    r.line.setAttribute("points", c ? sparkPoints(c.closes, 48, 16) : "");
  }
}

/** Adds the watchlist to the chart panel and its toggle to the chart toolbar. */
export function mountWatchlist(host: HTMLElement, chart: TraderChart, ws: Workspace): Watchlist {
  const list = new Watchlist(host, chart, ws);
  host.prepend(list.el);
  host.querySelector(".chart-toolbar")?.prepend(list.toggle);
  const prev = chart.onPick;
  chart.onPick = () => {
    prev();
    list.showPick();
  };
  return list;
}

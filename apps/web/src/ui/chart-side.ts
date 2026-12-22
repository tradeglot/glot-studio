// Panel at the right edge of the chart with two tabs. Objects: every indicator and drawing on the
// chart, to select, show, hide or remove. Candle data: the values under the pointer (candle and
// every plot) and a table of the newest candles; a row marks its candle on the chart. The open
// tab is remembered in this browser.
import type { Drawing, GlotChart } from "@glot-studio/chart";
import { formatNumber, priceDecimals, timeToIndex, type ChartData } from "@glot-studio/chart";
import { t, type MessageKey } from "../i18n";
import { candleRow, candleRows, hasVolume, plotValues } from "../run/candle-table";
import type { SideTab } from "../run/chart-commands";
import { clear, h } from "./dom";
import { icon } from "./layout";
import type { StudiesView } from "./studies-view";

const KEY = "glot-studio.chart.side";
const TABS: SideTab[] = ["objects", "data"];
/** Candles in the table; the chart itself keeps every bar. */
const ROWS = 200;
const EYE = "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z";
const EYE_OFF = `${EYE}M4 20L20 4`;
const TRASH = "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13";

export interface SideChart {
  readonly chart: GlotChart;
  readonly shown: ChartData | null;
  readonly studies: StudiesView;
}

const TOOL: Record<Drawing["kind"], MessageKey> = {
  hline: "draw.hline",
  trend: "draw.trend",
  rect: "draw.rect",
  measure: "draw.measure",
};

export class ChartSide {
  readonly el: HTMLElement;
  /** After the panel opens, closes or changes tab. */
  onTab: (tab: SideTab | null) => void = () => undefined;
  private tab: SideTab | null = null;
  private readonly tabs: HTMLButtonElement[];
  private readonly body = h("div", {
    class: "chart-side-body",
    role: "tabpanel",
    id: "chart-side-body",
  });
  private readonly values = h("dl", { class: "chart-values" });
  private readonly table = h("table", { class: "candle-table" });
  private listKey = "";
  private tableKey = "";
  private cursor = -1;

  constructor(private readonly panel: SideChart) {
    this.tabs = TABS.map((id) =>
      h(
        "button",
        {
          type: "button",
          class: "chart-side-tab",
          role: "tab",
          id: `chart-side-${id}`,
          "aria-controls": this.body.id,
          onclick: () => this.show(id),
        },
        t(`chartTools.${id}`),
      ),
    );
    this.el = h(
      "section",
      { class: "chart-side", "aria-label": t("chartTools.side"), hidden: true },
      h(
        "div",
        { class: "chart-side-head" },
        h("div", { class: "chart-side-tabs", role: "tablist" }, ...this.tabs),
        h(
          "button",
          {
            type: "button",
            class: "study-btn",
            "aria-label": t("chartTools.close"),
            title: t("chartTools.close"),
            onclick: () => this.show(null),
          },
          "×",
        ),
      ),
      this.body,
    );
    this.el.addEventListener("keydown", (e) => this.key(e));
  }

  get current(): SideTab | null {
    return this.tab;
  }

  /** Opens the tab that was open on the last visit. */
  restore(): void {
    try {
      const saved = localStorage.getItem(KEY) as SideTab | null;
      if (saved && TABS.includes(saved)) this.show(saved);
    } catch {
      // storage blocked: starts closed
    }
  }

  show(tab: SideTab | null): void {
    this.tab = tab;
    this.el.hidden = tab === null;
    this.el.parentElement?.classList.toggle("has-chart-side", tab !== null);
    this.tabs.forEach((b, i) => {
      const on = TABS[i] === tab;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (tab) this.body.setAttribute("aria-labelledby", `chart-side-${tab}`);
    try {
      if (tab) localStorage.setItem(KEY, tab);
      else localStorage.removeItem(KEY);
    } catch {
      // not remembered this time
    }
    clear(this.body);
    this.listKey = this.tableKey = "";
    if (tab === "data") this.body.append(this.values, this.table);
    this.refresh();
    this.onTab(tab);
  }

  /** New bars, studies or drawings: updates the open tab. */
  refresh(): void {
    if (this.tab === "objects") this.renderObjects();
    if (this.tab === "data") {
      this.renderTable();
      this.renderValues();
    }
  }

  /** The bar under the pointer (the last bar when it leaves the chart). */
  setCursor(bar: number): void {
    if (bar === this.cursor) return;
    this.cursor = bar;
    if (this.tab === "data") this.renderValues();
  }

  private key(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      this.show(null);
      e.stopPropagation();
      return;
    }
    const at = this.tabs.indexOf(e.target as HTMLButtonElement);
    if (at < 0 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const next = (at + 1) % TABS.length;
    this.show(TABS[next]!);
    this.tabs[next]!.focus();
  }

  private renderObjects(): void {
    const tools = this.panel.chart.drawings;
    const studies = this.panel.studies.current;
    const drawings = tools.get();
    const key = JSON.stringify([
      studies.map((s) => [s.path, s.title, s.hidden, s.error]),
      drawings,
      tools.selected?.id,
    ]);
    if (key === this.listKey) return;
    this.listKey = key;
    // The list is rebuilt after each click; the focus stays on the same button.
    const active = document.activeElement;
    const focused = this.body.contains(active) ? (active as HTMLElement).dataset.key : undefined;
    clear(this.body);
    this.body.append(
      this.group(
        t("chartTools.indicators"),
        t("chartTools.noIndicators"),
        studies.map((s) =>
          this.row({
            key: s.path,
            name: s.title,
            hidden: s.hidden,
            toggle: () => this.panel.studies.toggle(s),
            remove: () => this.panel.studies.remove(s),
          }),
        ),
      ),
      this.group(
        t("chartTools.drawings"),
        t("chartTools.noDrawings"),
        drawings.map((d) =>
          this.row({
            key: d.id,
            name: this.drawingName(d),
            hidden: !!d.hidden,
            selected: tools.selected?.id === d.id,
            pick: () => this.pick(d),
            toggle: () => tools.setHidden(!d.hidden, d.id),
            remove: () => tools.remove(d.id),
          }),
        ),
      ),
    );
    if (focused)
      this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }

  private drawingName(d: Drawing): string {
    const decimals = priceDecimals(this.panel.shown?.bars ?? []) || 2;
    const prices = d.points.map((p) => formatNumber(p.price, decimals)).join(" → ");
    return `${t(TOOL[d.kind])} · ${prices}`;
  }

  private pick(d: Drawing): void {
    const bars = this.panel.shown?.bars ?? [];
    this.panel.chart.drawings.pick(d.id);
    if (d.kind !== "hline" && bars.length) {
      const at = Math.round(timeToIndex(bars, d.points[0]!.time));
      this.panel.chart.scrollTo(Math.max(0, Math.min(bars.length - 1, at)));
    }
  }

  private group(title: string, empty: string, rows: HTMLElement[]): HTMLElement {
    return h(
      "section",
      { class: "object-group" },
      h("h3", {}, title, " ", h("span", { class: "muted" }, String(rows.length))),
      rows.length ? h("ul", {}, ...rows) : h("p", { class: "muted" }, empty),
    );
  }

  private row(o: {
    key: string;
    name: string;
    hidden: boolean;
    selected?: boolean;
    pick?: () => void;
    toggle: () => void;
    remove: () => void;
  }): HTMLElement {
    const btn = (id: string, label: string, path: string, run: () => void) => {
      const b = h("button", {
        type: "button",
        class: "study-btn",
        title: label,
        "aria-label": label,
        "data-key": `${id}:${o.key}`,
        onclick: run,
      });
      b.append(icon(path));
      return b;
    };
    const eye = t(o.hidden ? "chartTools.show" : "chartTools.hide", { name: o.name });
    return h(
      "li",
      { class: "object-row", "data-hidden": String(o.hidden) },
      o.pick
        ? h(
            "button",
            {
              type: "button",
              class: "object-name",
              title: o.name,
              disabled: o.hidden,
              "aria-pressed": String(!!o.selected),
              "data-key": `pick:${o.key}`,
              onclick: o.pick,
            },
            o.name,
          )
        : h("span", { class: "object-name", title: o.name }, o.name),
      btn("eye", eye, o.hidden ? EYE_OFF : EYE, o.toggle),
      btn("remove", t("chartTools.remove", { name: o.name }), TRASH, o.remove),
    );
  }

  private renderValues(): void {
    const data = this.panel.shown;
    clear(this.values);
    if (!data?.bars.length) return;
    const last = data.bars.length - 1;
    const at = this.cursor >= 0 && this.cursor <= last ? this.cursor : last;
    const r = candleRow(data.bars, at, priceDecimals(data.bars));
    const add = (name: string, value: string, dir = "") =>
      this.values.append(h("dt", { title: name }, name), h("dd", { "data-dir": dir }, value));
    add(t("chartTools.time"), r.time);
    add(t("chartTools.o"), r.open);
    add(t("chartTools.h"), r.high);
    add(t("chartTools.l"), r.low);
    add(t("chartTools.c"), r.close);
    add(t("chartTools.change"), r.change, r.direction);
    if (hasVolume(data.bars)) add(t("chartTools.volume"), r.volume);
    for (const p of plotValues(data, at)) add(p.name, p.value);
  }

  /** A forming candle only changes the first row; the table is rebuilt when the bars differ. */
  private renderTable(): void {
    const bars = this.panel.shown?.bars ?? [];
    const volume = hasVolume(bars);
    const key = [bars.length, bars[0]?.time, bars[bars.length - 1]?.time, volume].join();
    const body = this.table.tBodies[0];
    if (key === this.tableKey && body?.rows[0]) {
      const r = candleRow(bars, bars.length - 1, priceDecimals(bars));
      const cells = [r.open, r.high, r.low, r.close, r.change, ...(volume ? [r.volume] : [])];
      cells.forEach((v, i) => (body.rows[0]!.cells[i + 1]!.textContent = v));
      body.rows[0].cells[5]!.dataset.dir = r.direction;
      return;
    }
    this.tableKey = key;
    clear(this.table);
    if (!bars.length) {
      this.table.append(h("caption", {}, t("chartTools.noBars")));
      return;
    }
    const rows = candleRows(bars, ROWS);
    const head = ["time", "o", "h", "l", "c", "change", ...(volume ? ["volume"] : [])];
    this.table.append(
      h("caption", {}, t("chartTools.table", { n: rows.length })),
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          ...head.map((k) => h("th", { scope: "col" }, t(`chartTools.${k}` as MessageKey))),
        ),
      ),
      h(
        "tbody",
        {},
        ...rows.map((r) =>
          h(
            "tr",
            {},
            h(
              "th",
              { scope: "row" },
              h(
                "button",
                {
                  type: "button",
                  class: "link",
                  onclick: () => this.panel.chart.mark(r.bar),
                },
                r.time,
              ),
            ),
            ...[r.open, r.high, r.low, r.close].map((v) => h("td", {}, v)),
            h("td", { "data-dir": r.direction }, r.change),
            volume && h("td", {}, r.volume),
          ),
        ),
      ),
    );
  }
}

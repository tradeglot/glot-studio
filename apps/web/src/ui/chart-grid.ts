// Several timeframes at once: 2 or 4 charts of the main chart's symbol. The first is the main
// chart with all its tools; the others follow its symbol, indicators and drawings, each on its
// own timeframe (live markets stream it, a price file is joined into it). The crosshair moves on
// every chart together. The number of charts and the timeframes are remembered in this browser.
import { isHosted } from "../run/hosted";
import { GlotChart, type Bar, type ChartData } from "@glot-studio/chart";
import { TIMEFRAMES, type Timeframe } from "@glot-studio/data-feed";
import { t } from "../i18n";
import type { GridCount } from "../run/chart-commands";
import { aggregateBars, barAtTime, loadGrid, saveGrid } from "../run/grid-data";
import { GridEngine } from "../run/grid-engine";
import { LiveData, isLiveValue, liveMarket, toChartBar } from "../run/live";
import { mergeStudies, type StudyDrawing } from "@glot-studio/run";
import { SAMPLE_SYMBOL } from "../workspace/sample-data";
import type { Workspace } from "../workspace/workspace";
import type { ChartPanel } from "./chart-panel";
import { h } from "./dom";
import { icon } from "./layout";

const COUNTS: readonly GridCount[] = [1, 2, 4];
/** Indicators on a forming candle re-run at most this often. */
const RERUN_MS = 15_000;
const GRID_ICON = "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z";

export const gridLabel = (n: GridCount): string =>
  n === 1 ? t("chartTools.grid.one") : t("chartTools.grid.many", { n });

/** One extra chart. */
class GridCell {
  readonly el: HTMLElement;
  readonly chart: GlotChart;
  readonly tf: HTMLSelectElement;
  /** Swaps timeframes with the main chart; a price file has only its own there. */
  private readonly main: HTMLButtonElement;
  private readonly note = h("p", { class: "grid-note", role: "status" });
  private readonly live = new LiveData();
  private bars: Bar[] = [];
  private drawn: StudyDrawing[] = [];
  private data = "";
  private filled = "";
  private runKey = "";
  private ranAt = 0;
  private generation = 0;

  constructor(
    private readonly index: number,
    timeframe: Timeframe,
    private readonly panel: ChartPanel,
    private readonly ws: Workspace,
    private readonly engine: GridEngine,
    onMain: (cell: GridCell) => void,
  ) {
    this.tf = h(
      "select",
      { class: "grid-tf", "aria-label": t("chartTools.grid.tf", { n: index + 2 }) },
      ...TIMEFRAMES.map((tf) => h("option", { value: tf, selected: tf === timeframe }, tf)),
    );
    this.main = h("button", {
      type: "button",
      class: "study-btn grid-main",
      onclick: () => onMain(this),
    });
    this.main.append(icon("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"));
    const name = () => {
      this.main.title = t("chartTools.grid.main", { tf: this.tf.value });
      this.main.setAttribute("aria-label", this.main.title);
    };
    name();
    this.tf.addEventListener("change", name);
    const body = h("div", { class: "grid-body" }, this.note);
    this.el = h(
      "div",
      { class: "grid-cell" },
      h("div", { class: "grid-head" }, this.tf, this.main),
      body,
    );
    this.chart = new GlotChart(body, { attributionLogo: true, seriesInLegend: false });
    this.live.onChange = () => this.take(this.live.bars.map(toChartBar));
    this.live.onStatus = () => this.say();
  }

  get timeframe(): Timeframe {
    return this.tf.value as Timeframe;
  }

  dispose(): void {
    this.generation++;
    this.live.stop();
    this.chart.dispose();
    this.el.remove();
  }

  /** Follows the main chart: its symbol, price file, indicators and drawings. */
  refresh(): void {
    const { data } = this.panel.pick;
    const market = isLiveValue(data) ? liveMarket(data) : undefined;
    const key = `${data}|${this.timeframe}`;
    if (key !== this.data) {
      this.data = key;
      this.filled = this.runKey = "";
      this.generation++;
      this.bars = [];
      this.drawn = [];
      this.draw();
    }
    this.main.hidden = !market;
    if (market) this.live.use(market, this.timeframe);
    else {
      this.live.stop();
      this.fromFile();
    }
    this.follow();
    this.run();
    this.say();
  }

  /** The crosshair of another chart, by time. */
  hover(time: number | null): void {
    this.chart.hoverAt(time === null ? null : barAtTime(this.bars, time));
  }

  timeAt(bar: number | null): number | null {
    return bar === null ? null : (this.bars[bar]?.time ?? null);
  }

  private fromFile(): void {
    const bars = this.panel.shown?.bars ?? [];
    const key = [bars.length, bars[0]?.time, bars[bars.length - 1]?.close].join();
    if (key === this.filled) return;
    this.filled = key;
    this.take(aggregateBars(bars, this.timeframe) ?? []);
  }

  private take(bars: Bar[]): void {
    this.bars = bars;
    this.draw();
    this.run();
    this.say();
  }

  private follow(): void {
    const list = this.panel.chart.drawings.get();
    const mine = this.chart.drawings;
    if (JSON.stringify(list) !== JSON.stringify(mine.get())) mine.set(list);
  }

  private say(): void {
    const live = isLiveValue(this.panel.pick.data);
    const tf = this.timeframe;
    this.note.textContent = this.bars.length
      ? ""
      : live
        ? (this.live.error ?? t("live.connecting"))
        : this.panel.shown?.bars.length
          ? t("chartTools.grid.tooLong", { tf })
          : t("chartTools.grid.empty", { tf });
  }

  private draw(): void {
    const base: ChartData = {
      bars: this.bars,
      series: [],
      trades: [],
      label: this.panel.shown?.label,
    };
    this.chart.setData(mergeStudies(base, this.drawn), true);
  }

  /** Runs the shown indicators again after a new candle, an edit, or a while on a forming one. */
  private run(): void {
    if (!this.bars.length) return;
    // Shared scripts with hidden code stay on the main chart: their runs per day are limited.
    const studies = this.panel.studies.current.filter(
      (s) => !s.hidden && !s.error && !isHosted(s.path),
    );
    const last = this.bars[this.bars.length - 1]!;
    const key = JSON.stringify([
      this.data,
      this.bars.length,
      last.time,
      studies.map((s) => [s.path, this.ws.files.get(s.path)]),
    ]);
    if (key === this.runKey && Date.now() - this.ranAt < RERUN_MS) return;
    this.runKey = key;
    this.ranAt = Date.now();
    const gen = ++this.generation;
    const bars = this.bars;
    const job = {
      file: `live/grid_${this.index}.csv`,
      symbol: this.live.active ? this.live.symbol : SAMPLE_SYMBOL,
      bars,
      studies: studies.map((s) => s.path),
      source: this.panel.pick.data,
    };
    const wanted = () => gen === this.generation;
    if (!job.studies.length) {
      this.drawn = [];
      this.draw();
      return;
    }
    this.engine
      .run(job, wanted)
      .then((drawn) => {
        if (!drawn || !wanted()) return;
        this.drawn = drawn;
        this.draw();
      })
      .catch(() => undefined); // no engine: the candles stay
  }
}

export class ChartGrid {
  /** Rail button that opens the choice of 1, 2 or 4 charts. */
  readonly button: HTMLButtonElement;
  private readonly menu: HTMLElement;
  private readonly choice = loadGrid();
  private readonly body: HTMLElement;
  private readonly engine: GridEngine;
  private cells: GridCell[] = [];
  private count: GridCount = 1;

  constructor(
    private readonly panel: ChartPanel,
    private readonly ws: Workspace,
  ) {
    this.engine = new GridEngine(ws);
    this.body = panel.chart.el.parentElement!;
    this.menu = h(
      "div",
      { class: "grid-menu", role: "group", "aria-label": t("chartTools.grid"), hidden: true },
      ...COUNTS.map((n) =>
        h(
          "button",
          {
            type: "button",
            class: "grid-choice",
            "data-count": n,
            "aria-pressed": String(n === 1),
            onclick: () => {
              this.show(n);
              this.open(false);
              this.button.focus();
            },
          },
          gridLabel(n),
        ),
      ),
    );
    this.button = h("button", {
      type: "button",
      class: "draw-btn",
      title: t("chartTools.grid"),
      "aria-label": t("chartTools.grid"),
      "aria-expanded": "false",
      "data-action": "grid",
      onclick: () => this.open(this.menu.hidden),
    });
    this.button.append(icon(GRID_ICON));
    this.menu.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      this.open(false);
      this.button.focus();
    });
    document.addEventListener("pointerdown", (e) => {
      const at = e.target as Node;
      if (!this.menu.contains(at) && !this.button.contains(at)) this.open(false);
    });
    this.body.append(this.menu);
    panel.chart.onHover = (bar) =>
      this.hover(null, bar === null ? null : (panel.shown?.bars[bar]?.time ?? null));
    new MutationObserver(() => this.cells.forEach((c) => c.chart.refresh())).observe(
      document.documentElement,
      { attributeFilter: ["data-theme"] },
    );
    new MutationObserver(() => this.cells.forEach((c) => c.chart.refresh())).observe(
      this.body.parentElement!,
      { attributeFilter: ["data-candles"] },
    );
  }

  /** The layout of the last visit. */
  restore(): void {
    if (this.choice.count > 1) this.show(this.choice.count);
  }

  show(count: GridCount): void {
    this.count = count;
    this.choice.count = count;
    saveGrid(this.choice);
    while (this.cells.length > count - 1) this.cells.pop()!.dispose();
    while (this.cells.length < count - 1) this.cells.push(this.cell(this.cells.length));
    this.body.dataset.grid = String(count);
    for (const b of this.menu.children)
      b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.count === String(count)));
    this.button.setAttribute("aria-pressed", String(count > 1));
    this.refresh();
  }

  refresh(): void {
    for (const c of this.cells) c.refresh();
  }

  private open(on: boolean): void {
    this.menu.hidden = !on;
    this.button.setAttribute("aria-expanded", String(on));
    if (on) this.menu.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
  }

  private cell(index: number): GridCell {
    const cell = new GridCell(
      index,
      this.choice.timeframes[index]!,
      this.panel,
      this.ws,
      this.engine,
      (c) => this.swap(c),
    );
    cell.tf.addEventListener("change", () => {
      this.choice.timeframes[index] = cell.timeframe;
      saveGrid(this.choice);
      cell.refresh();
    });
    cell.chart.onHover = (bar) => this.hover(cell, cell.timeAt(bar));
    const main = this.panel.chart.drawings;
    // A drawing moved here moves on every chart; selected here, Delete removes it.
    cell.chart.drawings.events = {
      onChange: (list) => {
        const next = structuredClone(list);
        main.set(next);
        main.events.onChange?.(main.get());
      },
      onSelect: (d) => d && main.pick(d.id),
    };
    this.body.append(cell.el);
    return cell;
  }

  /** The main chart and this one trade timeframes (a price file keeps its own). */
  private swap(cell: GridCell): void {
    const { data, timeframe } = this.panel.pick;
    if (!isLiveValue(data)) return;
    const tf = cell.timeframe;
    cell.tf.value = timeframe;
    cell.tf.dispatchEvent(new Event("change"));
    this.panel.selectData(data, tf);
  }

  private hover(from: GridCell | null, time: number | null): void {
    if (this.count === 1) return;
    for (const c of this.cells) if (c !== from) c.hover(time);
    if (from) {
      const bars = this.panel.shown?.bars ?? [];
      this.panel.chart.hoverAt(time === null ? null : barAtTime(bars, time));
    }
  }
}

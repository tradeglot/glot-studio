// Chart panel (design §4.6.1): live result of the active file on the chosen data file, plus
// the indicators the user pinned (rows at the top left; code view beside the chart).
// Re-records after edits that leave the file without errors; shows backtest trades.
// Live markets (`run/live.ts`) stream candles from a public exchange feed straight into
// this browser; the running candle moves on every update, indicators re-run on each new bar and
// every few seconds in between.
import { GlotChart, barsFromCsv, type Bar, type ChartData } from "@glot-studio/chart";
import type { GlotReport } from "../backtest/report";
import { t } from "../i18n";
import { formatDecimal } from "../backtest/format";
import {
  alertEvents,
  chartObjects,
  type AlertEvent,
  drawing,
  type Recording,
  type RunSession,
  mergeStudies,
  studySeriesNames,
  studyTitle,
  type StudyDrawing,
} from "@glot-studio/run";
export { classify, drawing } from "@glot-studio/run";
import { tradeMarks } from "../run/trade-marks";
import { loadDrawings, saveDrawings } from "../run/drawings-store";
import { HostedStudies, isHosted } from "../run/hosted";
import { SAMPLE_SYMBOL, isSampleData } from "../workspace/sample-data";
import { TIMEFRAMES, type StatusEvent, type Timeframe } from "@glot-studio/data-feed";
import {
  LIVE_PREFIX,
  LiveData,
  isLiveValue,
  liveDataPath,
  liveBadgeText,
  liveMarket,
  defaultLiveValue,
  directMarkets,
  loadReferenceMarkets,
  referenceMarkets,
  isBrokerFx,
  liveSavePath,
  toChartBar,
  sourceName,
} from "../run/live";
import type { Workspace } from "../workspace/workspace";
import { candleSelect } from "./candles";
import { errorText, run as runShared } from "../library/api";
import { CodePeek } from "./code-peek";
import { clear, h } from "./dom";
import { StudiesView, type Study, type StudyRow } from "./studies-view";

/** The prices a backtest can use without asking: what the chart shows. */
export interface ChartDataset {
  file: string;
  /** Set for live candles, which are not a project file. */
  live?: { symbol: string; label: string };
}

const DEBOUNCE_MS = 700;
/** Indicators re-run at most this often while a live bar is forming. */
const LIVE_STUDY_MS = 5000;

export class ChartPanel {
  readonly chart: GlotChart;
  readonly toolbar: HTMLElement;
  private select = h("select", { class: "chart-data", "aria-label": t("chart.data") });
  private status = h("span", { class: "chart-status muted", "aria-live": "polite" });
  private timer: ReturnType<typeof setTimeout> | undefined;
  private report: GlotReport | null = null;
  private reportEntry: string | null = null;
  private generation = 0;
  private addSelect = h("select", { class: "chart-add", "aria-label": t("studies.add") });
  readonly studies = new StudiesView();
  /** Shared scripts with hidden code: they run on the server (`run/hosted.ts`). */
  readonly hosted = new HostedStudies(runShared, errorText);
  readonly peek: CodePeek;
  private cache = new Map<string, { key: string; rec: Recording }>();
  private merged: ChartData | null = null;
  /** What the chart shows now (bars and plotted series), for extensions with `data.read`. */
  get shown(): ChartData | null {
    return this.merged;
  }
  private readonly live = new LiveData();
  private tfSelect = h("select", { class: "chart-tf", "aria-label": t("live.timeframe") });
  private liveBadge = h("span", { class: "live-badge", role: "status" });
  private saveBtn = h("button", { class: "chart-save", type: "button" }, t("live.save"));
  private liveTimer: ReturnType<typeof setTimeout> | undefined;
  private rendering = false;
  private drawing: Promise<void> = Promise.resolve();
  /** Called when the user clicks a bar (the debugger jumps there in part 4). */
  onBarClick: (bar: number) => void = () => undefined;
  /** Called after each recording with its alert events and number of alert conditions. */
  onAlerts: (events: AlertEvent[], conditions: number) => void = () => undefined;
  /** After each run of `entry`: the runtime error, or null when it ran cleanly. */
  onRun: (entry: string, error: string | null) => void = () => undefined;
  /** After the data or timeframe changes (the trader bar shows and remembers it). */
  onPick: () => void = () => undefined;
  /** The settings button of a shared script's row. */
  onShared: (path: string) => void = () => undefined;
  /** After the chart draws new data, and when the bar under the pointer changes (`bar`). */
  onShown: () => void = () => undefined;
  onCursor: (bar: number) => void = () => undefined;
  /** Settles once the relay's reference markets are in the data picker. */
  readonly marketsReady: Promise<void>;

  constructor(
    host: HTMLElement,
    private readonly ws: Workspace,
    private readonly session: RunSession | null,
    private readonly hasErrors: (path: string) => boolean,
  ) {
    const body = h("div", { class: "chart-body" });
    this.toolbar = h(
      "div",
      { class: "chart-toolbar" },
      h("strong", {}, t("chart.title")),
      this.select,
      this.tfSelect,
      this.liveBadge,
      this.saveBtn,
      this.addSelect,
      candleSelect(host, () => this.chart.refresh()),
      this.status,
    );
    host.append(this.toolbar, body);
    this.chart = new GlotChart(body, {
      attributionLogo: true,
      onBarClick: (b) => this.onBarClick(b),
      seriesInLegend: false,
      onCursor: (bar) => (this.showValues(bar), this.onCursor(bar)),
    });
    body.append(this.studies.el);
    this.peek = new CodePeek(ws);
    host.append(this.peek.el);
    this.studies.onChange = () => {
      this.syncFiles();
      this.refresh(0);
    };
    this.studies.onCode = (p) => (isHosted(p) ? this.onShared(p) : this.peek.toggle(p));
    this.addSelect.addEventListener("change", () => {
      if (this.addSelect.value) this.studies.pin(this.addSelect.value);
      this.addSelect.value = "";
    });
    this.select.addEventListener("change", () => (this.refresh(0), this.onPick()));
    this.bindLive();
    this.marketsReady = loadReferenceMarkets().then(() => this.syncFiles());
    ws.onChange(() => {
      if (ws.active) this.studies.touched(ws.active);
      this.syncFiles();
      this.refresh(0);
    });
    ws.onEdit((p) => this.studies.touched(p));
    ws.onRename((from, to) => {
      if (this.reportEntry === from) this.reportEntry = to;
      if (this.select.value === from) {
        saveDrawings(to, loadDrawings(from));
        this.syncFiles();
        this.select.value = to;
        this.onPick();
      }
      this.studies.renamed(from, to);
    });
    this.syncFiles();
    const start = defaultLiveValue();
    if (start) this.select.value = start;
  }

  /** Shows the chart on this data file or live market (`live:` value), at `tf` for live data. */
  selectData(path: string, tf?: Timeframe): void {
    this.syncFiles();
    this.select.value = path;
    if (tf) this.tfSelect.value = tf;
    this.refresh(0);
    this.onPick();
  }

  /** The data picker value and live timeframe now. */
  get pick(): { data: string; timeframe: Timeframe } {
    return { data: this.select.value, timeframe: this.tfSelect.value as Timeframe };
  }

  /** The prices on the chart as the engine knows them: a project file, or the live candles. */
  get dataset(): ChartDataset | null {
    const { data } = this.pick;
    const market = isLiveValue(data) ? this.live.market : undefined;
    if (!isLiveValue(data)) return data ? { file: data } : null;
    if (!market || !this.liveBars.length) return null;
    const { symbol, timeframe, sourceName } = this.live;
    const label = `${market.label} · ${timeframe} · ${sourceName}`;
    return { file: liveDataPath(market, timeframe), live: { symbol, label } };
  }

  /** Runs `path` on the chart's prices now and draws it (the Run button). */
  async runNow(path: string): Promise<{ bars: number; error: string | null }> {
    this.studies.reveal(path);
    void this.renderNow();
    // A newer drawing may take over while this one runs; wait for the last one.
    let seen: Promise<void>;
    do await (seen = this.drawing);
    while (seen !== this.drawing);
    const row = this.studies.current.find((s) => s.path === path);
    const bars = this.merged?.bars.length ?? 0;
    return { bars, error: row?.error ?? (bars ? null : this.status.textContent) };
  }

  /** Bars of the live market and timeframe picked now; none until that feed has answered. */
  get liveBars(): readonly Bar[] {
    const { data, timeframe } = this.pick;
    const m = this.live.market;
    if (!m || LIVE_PREFIX + m.id !== data || this.live.timeframe !== timeframe) return [];
    return this.live.bars.map(toChartBar);
  }

  /** Trades of the latest backtest of `entry` are drawn while that file is shown. */
  setReport(entry: string, report: GlotReport): void {
    this.report = report;
    this.reportEntry = entry;
    this.refresh(0);
  }

  /** Called on every edit; waits for a pause in typing. */
  edited(): void {
    this.refresh(DEBOUNCE_MS);
  }

  refresh(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.render(), delay);
  }

  private syncFiles(): void {
    clear(this.addSelect);
    this.addSelect.append(h("option", { value: "" }, `+ ${t("studies.add")}`));
    for (const f of this.ws.files.keys())
      if (f.endsWith(".glot") && !this.studies.isPinned(f))
        this.addSelect.append(h("option", { value: f }, f));
    const files = [...this.ws.files.keys()].filter((f) => f.endsWith(".csv"));
    const keep = this.select.value;
    clear(this.select);
    const option = (m: { id: string; label: string; source: string }) => {
      const v = LIVE_PREFIX + m.id;
      return h(
        "option",
        { value: v, selected: v === keep },
        `${m.label} · ${sourceName(m.source)}`,
      );
    };
    const refGroup = h("optgroup", { label: t("live.refGroup") });
    const fxGroup = h("optgroup", { label: t("live.fxGroup") });
    for (const m of referenceMarkets) (isBrokerFx(m) ? fxGroup : refGroup).append(option(m));
    const group = h("optgroup", { label: t("live.group") });
    for (const m of directMarkets()) group.append(option(m));
    for (const f of files)
      this.select.append(
        h(
          "option",
          { value: f, selected: f === keep },
          isSampleData(f) ? `${f} (${t("sample.label")})` : f,
        ),
      );
    for (const g of [refGroup, fxGroup]) if (g.children.length) this.select.append(g);
    if (group.children.length) this.select.append(group);
  }

  /** Records and draws now; resolves when done (the debugger waits on it). */
  renderNow(): Promise<void> {
    clearTimeout(this.timer);
    return this.render();
  }

  private render(): Promise<void> {
    return (this.drawing = this.renderGuarded());
  }

  private async renderGuarded(): Promise<void> {
    this.rendering = true;
    try {
      await this.renderOnce();
    } finally {
      this.rendering = false;
    }
  }

  private async renderOnce(): Promise<void> {
    const gen = ++this.generation;
    const picked = this.select.value;
    const entry = this.ws.active;
    const market = isLiveValue(picked) ? liveMarket(picked) : undefined;
    this.showLiveControls(!!market);
    if (market) this.live.use(market, this.tfSelect.value as Timeframe);
    else this.live.stop();
    const dataFile = market ? liveDataPath(market, this.live.timeframe) : picked;
    const csv = market
      ? this.live.bars.length
        ? this.live.csv()
        : undefined
      : picked
        ? this.ws.files.get(picked)
        : undefined;
    if (!csv) {
      this.draw({ bars: [], series: [], trades: [] }, [], []);
      this.status.textContent = market
        ? (this.live.error ?? t("live.connecting"))
        : t("chart.noData");
      return;
    }
    const bars = market ? this.live.bars.map(toChartBar) : barsFromCsv(csv);
    const label = market
      ? t("live.label", { source: this.live.sourceName })
      : isSampleData(dataFile)
        ? t("sample.label")
        : undefined;
    if (market && this.session) await this.session.putData(dataFile, csv);
    if (gen !== this.generation) return;
    const base: ChartData = { bars, series: [], trades: [], label };
    const live = entry?.endsWith(".glot") ? entry : null;
    const list = this.studies.list(live, (p) => this.ws.files.has(p) || !!this.hosted.get(p));
    this.status.textContent =
      live && this.hasErrors(live) ? t("chart.fixErrors") : this.session ? t("chart.updating") : "";
    const others = [...this.ws.files.keys()].filter((f) => f.endsWith(".csv") && f !== dataFile);
    const dataKey = market ? csv : String(csv.length) + csv.slice(-200);
    const drawn: StudyDrawing[] = [];
    const rows: StudyRow[] = [];
    let liveError: string | null = null;
    for (const s of list) {
      const source = this.ws.files.get(s.path) ?? "";
      const row: StudyRow = { ...s, title: studyTitle(s.path, source), series: [] };
      rows.push(row);
      if (this.hosted.get(s.path)) {
        const symbol = market ? this.live.symbol : SAMPLE_SYMBOL;
        const key = `${picked} ${market ? this.live.timeframe : dataKey}`;
        await this.hosted.draw(row, drawn, { key, symbol, csv, bars });
        if (gen !== this.generation) return;
        continue;
      }
      if (!this.session || this.hasErrors(s.path)) {
        row.error = this.hasErrors(s.path) ? t("chart.fixErrors") : null;
        continue;
      }
      try {
        const rec = await this.recordStudy(s, dataFile, dataKey, others);
        if (gen !== this.generation) return;
        row.error = rec.error;
        if (s.live) this.liveRan(rec, bars);
        if (s.hidden) continue;
        const overlay = /overlay\s*=\s*true/.test(source);
        drawn.push({
          title: row.title,
          drawn: drawing(rec.plots, bars, overlay),
          objects: chartObjects(rec.drawings, bars),
        });
        row.series = studySeriesNames(drawn, drawn.length - 1);
      } catch (e) {
        if (gen !== this.generation) return;
        row.error = e instanceof Error ? e.message : String(e);
        if (s.live) {
          liveError = row.error;
          this.onRun(s.path, row.error);
        }
      }
    }
    if (gen !== this.generation) return;
    const shown = this.reportEntry && list.some((s) => s.path === this.reportEntry && !s.hidden);
    const trades = shown && this.report ? tradeMarks(this.report) : [];
    this.draw({ ...base, trades }, drawn, rows);
    const liveRow = rows.find((r) => r.live);
    if (liveError) this.status.textContent = liveError;
    else if (live && this.hasErrors(live)) this.status.textContent = t("chart.fixErrors");
    else if (liveRow?.error)
      this.status.textContent = t("chart.runtimeError", { error: liveRow.error });
    else this.status.textContent = "";
  }

  /** Records a study, reusing the last recording of a pinned file whose inputs did not change.
   * The edited file is recorded last, so the debugger keeps stepping it. */
  private async recordStudy(
    s: Study,
    dataFile: string,
    dataKey: string,
    others: string[],
  ): Promise<Recording> {
    const key = [
      this.ws.files.get(s.path),
      dataFile,
      dataKey,
      ...others.map((o) => this.ws.files.get(o)?.length),
    ].join("\u0000");
    const hit = this.cache.get(s.path);
    if (!s.live && hit?.key === key) return hit.rec;
    const symbol = isLiveValue(this.select.value) ? this.live.symbol : SAMPLE_SYMBOL;
    const rec = await this.session!.record(s.path, dataFile, symbol, others);
    this.cache.set(s.path, { key, rec });
    return rec;
  }

  private bindLive(): void {
    for (const tf of TIMEFRAMES)
      this.tfSelect.append(h("option", { value: tf, selected: tf === "M1" }, tf));
    this.tfSelect.addEventListener("change", () => (this.refresh(0), this.onPick()));
    this.saveBtn.addEventListener("click", () => void this.saveLive());
    this.showLiveControls(false);
    this.live.onStatus = (s) => this.showLiveStatus(s);
    this.live.onChange = (c) => {
      const last = this.live.bars[this.live.bars.length - 1];
      const shown = this.merged?.bars;
      if (!last || !shown || c.reset || !shown.length) return this.refresh(0);
      // Move the running candle now; indicators catch up on the next recording.
      const end = shown[shown.length - 1]!;
      if (last.time === end.time) shown[shown.length - 1] = toChartBar(last);
      else if (last.time > end.time) shown.push(toChartBar(last));
      this.chart.setData(this.merged!, true);
      this.onShown();
      if (c.newBar) return this.refresh(0);
      if (!this.liveTimer && !this.rendering)
        this.liveTimer = setTimeout(() => {
          this.liveTimer = undefined;
          this.refresh(0);
        }, LIVE_STUDY_MS);
    };
  }

  private showLiveControls(on: boolean): void {
    this.tfSelect.hidden = !on;
    this.liveBadge.hidden = !on;
    this.saveBtn.hidden = !on;
    if (!on) {
      clearTimeout(this.liveTimer);
      this.liveTimer = undefined;
    }
  }

  private showLiveStatus(s: StatusEvent): void {
    this.liveBadge.dataset.state = s.state;
    this.liveBadge.textContent = liveBadgeText(s, this.live.market);
    if (s.quality) this.liveBadge.dataset.quality = s.quality.status;
    this.liveBadge.title = s.reason ?? t("live.note");
  }

  /** Saves the bars the chart received as a project data file (for backtests and replay). */
  private async saveLive(): Promise<void> {
    const m = this.live.market;
    if (!m || !this.live.bars.length) return;
    try {
      const path = await this.ws.create(
        liveSavePath(m, this.live.timeframe),
        this.live.csv(),
        false,
      );
      await this.renderNow(); // the new file re-renders the chart, which resets the status
      this.status.textContent = t("live.saved", { path });
    } catch (e) {
      this.status.textContent = e instanceof Error ? e.message : String(e);
    }
  }

  private liveRan(rec: Recording, bars: Bar[]): void {
    this.onAlerts(alertEvents(rec.plots, bars), rec.plots.filter((p) => p.kind === "alert").length);
    this.onRun(rec.entry, rec.error ?? null);
  }

  private draw(base: ChartData, drawn: StudyDrawing[], rows: StudyRow[]): void {
    this.merged = mergeStudies(base, drawn);
    this.chart.setData(this.merged, true);
    this.studies.render(rows);
    this.showValues(this.merged.bars.length - 1);
    this.onShown();
  }

  private showValues(bar: number): void {
    const series = this.merged?.series ?? [];
    this.studies.showValues((name) => {
      const v = series.find((s) => s.name === name)?.values[bar];
      return v === null || v === undefined ? null : formatDecimal(v);
    });
  }
}

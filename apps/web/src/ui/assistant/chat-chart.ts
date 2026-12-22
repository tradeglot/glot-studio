// A small live chart inside the assistant chat (C11): the person asks for a chart or a price and
// sees it in the conversation, with timeframe buttons, without leaving the chat. "Open chart"
// still moves it to the Market chart. Only the newest charts keep their feed running.
import { GlotChart, type PriceLine } from "@glot-studio/chart";
import type { Timeframe } from "@glot-studio/data-feed";
import { t } from "../../i18n";
import { LiveData, liveMarket, toChartBar } from "../../run/live";
import { h } from "../dom";

/** Timeframes offered on a chat chart. */
export const CHAT_TFS: readonly Timeframe[] = ["M1", "M5", "M15", "H1", "H4", "D1"];

export interface ChatChartDeps {
  /** Chart data value (`live:…`) of a symbol, or null without a market. */
  valueOf: (symbol: string) => string | null;
  /** Opens the symbol on the Market chart at this timeframe. */
  openChart: (symbol: string, tf: Timeframe) => void;
}

export class ChatChart {
  readonly el: HTMLElement;
  private readonly data = new LiveData();
  private chart: GlotChart | null = null;
  private readonly body: HTMLElement;
  private readonly tfButtons = new Map<Timeframe, HTMLButtonElement>();

  constructor(
    private readonly symbol: string,
    private tf: Timeframe,
    private readonly deps: ChatChartDeps,
    live: boolean,
    /** Levels drawn as lines (a report's support and resistance); not draggable. */
    private readonly levels: { price: number; label: string }[] = [],
  ) {
    this.body = h("div", { class: "chat-mini-chart" });
    const tfs = h("div", { class: "chat-tfs", role: "group", "aria-label": t("live.timeframe") });
    for (const x of CHAT_TFS) {
      const b = h(
        "button",
        { type: "button", class: "chat-tf", onclick: () => this.use(x) },
        x,
      ) as HTMLButtonElement;
      this.tfButtons.set(x, b);
      tfs.append(b);
    }
    const open = h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost chat-chart",
        onclick: () => this.deps.openChart(this.symbol, this.tf),
      },
      t("assistant.openChart"),
    );
    this.el = h(
      "div",
      { class: "chat-chart-card" },
      h("div", { class: "chat-chart-head" }, h("span", { class: "chat-chart-sym" }, symbol), tfs),
      this.body,
      open,
    );
    this.data.onChange = () => this.draw();
    this.mark();
    if (live) this.use(tf);
    else this.body.hidden = true;
  }

  /** Starts (or switches) the feed at `tf` and draws as bars come in. */
  use(tf: Timeframe): void {
    const value = this.deps.valueOf(this.symbol);
    const market = value ? liveMarket(value) : undefined;
    this.tf = tf;
    this.mark();
    if (!market) return;
    this.body.hidden = false;
    this.chart ??= new GlotChart(this.body, { attributionLogo: true, seriesInLegend: false });
    this.data.use(market, tf);
    this.draw();
  }

  /** Stops the feed; the last bars stay drawn. */
  stop(): void {
    this.data.stop();
  }

  private draw(): void {
    const bars = this.data.bars.map(toChartBar);
    this.chart?.setData({ bars, series: [], trades: [] }, true);
    if (this.chart && this.levels.length)
      this.chart.priceLines.set(
        this.levels.map((l, i): PriceLine => ({
          id: `level-${i}`,
          price: l.price,
          label: l.label,
          kind: "alert",
        })),
      );
  }

  private mark(): void {
    for (const [x, b] of this.tfButtons) b.setAttribute("aria-pressed", String(x === this.tf));
  }
}

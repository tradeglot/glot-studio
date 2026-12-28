// Portfolio overview: four
// number tiles, the equity curve (7, 30, 90 days), results by who decided, the accounts table, the
// P/L calendar and the open positions. Paper is the only account orders use; venue connections are listed read
// only and never added to the paper equity.
import type { EquityDay } from "@glot-studio/paper";
import { formatDecimal } from "../../backtest/format";
import { t } from "../../i18n";
import { fmtMoney } from "../../trader/paper-math";
import type { ActiveAccount } from "../../trader/active-account";
import { titleOf } from "../../trader/own-accounts";
import type { PaperSession } from "../../trader/paper-session";
import {
  DECIDERS,
  byDecider,
  change,
  equityCurve,
  maxDrawdownPct,
  periodChange,
} from "../../trader/stats";
import { h } from "../dom";
import { moneyBadge } from "../own/parts";
import { openTable } from "../positions/tables";
import { PnlCalendar } from "./calendar";
import { curveSvg } from "./curve";
import { RiskMeters } from "./meters";
import { card, dirOf, signedPct, tableContext, tile } from "./parts";

const SPANS = [7, 30, 90] as const;
type Span = (typeof SPANS)[number];

export interface Venue {
  name: string;
}

export class OverviewView {
  readonly el: HTMLElement;
  private span: Span = 30;
  private editing = false;
  private venues: Venue[] = [];
  private readonly tiles = {
    total: tile("total", "portfolio.tile.total"),
    today: tile("today", "portfolio.tile.today"),
    month: tile("month", "portfolio.tile.month"),
    drawdown: tile("drawdown", "portfolio.tile.drawdown"),
  };
  private readonly curve = card("pf-curve", t("portfolio.curve.title", { n: 30 }));
  private readonly spanButtons: HTMLButtonElement[];
  private readonly deciders = card("pf-deciders", t("portfolio.deciders.title"));
  private readonly accounts = card("pf-accounts", t("portfolio.accounts.title"));
  private readonly meters: RiskMeters;
  private readonly open = card("pf-open", t("portfolio.open.title"));
  private readonly calendar: PnlCalendar;

  constructor(
    private readonly session: PaperSession,
    private readonly pick: (symbol: string) => void,
    private readonly own: { store: ActiveAccount; use: (key: string) => void },
    private readonly now: () => number = () => Date.now(),
  ) {
    this.calendar = new PnlCalendar(() => this.session.account.state().history, this.now);
    this.meters = new RiskMeters(session.account);
    own.store.subscribe(() => this.renderAccounts(this.session.account.equity()));
    this.spanButtons = SPANS.map((n) =>
      h(
        "button",
        {
          type: "button",
          class: "pf-span",
          "data-span": n,
          "aria-pressed": String(n === this.span),
          onclick: () => {
            this.span = n;
            this.render();
          },
        },
        t("portfolio.curve.span", { n }),
      ),
    );
    this.curve.head.append(
      h(
        "div",
        { class: "pf-spans", role: "group", "aria-label": t("portfolio.curve.spans") },
        ...this.spanButtons,
      ),
    );
    this.el = h(
      "div",
      { class: "pf-overview" },
      h("div", { class: "pf-tiles" }, ...Object.values(this.tiles).map((x) => x.el)),
      this.meters.el,
      h(
        "div",
        { class: "pf-overview-main" },
        this.curve.el,
        h("div", { class: "pf-overview-side" }, this.deciders.el, this.accounts.el),
      ),
      this.calendar.el,
      this.open.el,
    );
  }

  /** Venue connections read from TradeGlot ID (signed in), shown read only. */
  setVenues(venues: Venue[]): void {
    this.venues = venues;
    this.render();
  }

  render(): void {
    if (this.editing) return;
    const account = this.session.account;
    const now = this.now();
    const equity = account.equity();
    const days = account.equityDays();
    this.renderTiles(equity, days, now);
    this.meters.render();
    const points = equityCurve(days, equity, now, this.span);
    this.curve.head.querySelector(".pf-card-title")!.textContent = t("portfolio.curve.title", {
      n: this.span,
    });
    for (const b of this.spanButtons)
      b.setAttribute("aria-pressed", String(Number(b.dataset.span) === this.span));
    this.curve.body.replaceChildren(
      curveSvg(points),
      points.length < 3 ? h("p", { class: "pf-note muted" }, t("portfolio.curve.few")) : "",
    );
    this.calendar.render();
    this.renderDeciders(now);
    this.renderAccounts(equity);
    const ctx = tableContext(
      this.session,
      this.pick,
      (on) => (this.editing = on),
      () => this.render(),
    );
    this.open.body.replaceChildren(openTable(account.state().positions, ctx));
  }

  private renderTiles(equity: number, days: readonly EquityDay[], now: number): void {
    const account = this.session.account;
    const money = (x: number) => formatDecimal(x.toFixed(2), 2);
    const real = this.venues.length
      ? t("portfolio.tile.realVenues", { n: this.venues.length })
      : t("portfolio.tile.realNone");
    this.tiles.total.set(
      money(equity),
      `${t("portfolio.tile.paper", { amount: money(equity) })} · ${real}`,
    );
    const today = change(account.dayStartEquity(), equity);
    this.tiles.today.set(fmtMoney(today.amount, true), signedPct(today.pct), dirOf(today.amount));
    const month = periodChange(days, equity, now, 30);
    this.tiles.month.set(
      fmtMoney(month.amount, true),
      `${signedPct(month.pct)} · ${t("portfolio.tile.noPromise")}`,
      dirOf(month.amount),
    );
    const dd = maxDrawdownPct(equityCurve(days, equity, now, 90).map((p) => p.equity));
    this.tiles.drawdown.set(
      dd === 0 ? "0.0%" : signedPct(-dd, 1),
      t("portfolio.tile.pauseAt", { pct: account.rules.pauseDrawdownPct }),
      dd === 0 ? "flat" : "down",
    );
  }

  private renderDeciders(now: number): void {
    const sums = byDecider(this.session.account.state().history, now, 30);
    const most = Math.max(1, ...DECIDERS.map((k) => Math.abs(sums[k])));
    this.deciders.body.replaceChildren(
      ...DECIDERS.map((k) =>
        h(
          "div",
          { class: "pf-decider", "data-decider": k, "data-dir": dirOf(sums[k]) },
          h("span", { class: "pf-decider-name" }, t(`portfolio.decider.${k}`)),
          h("span", { class: "pf-decider-value num" }, fmtMoney(sums[k], true)),
          h(
            "span",
            { class: "pf-decider-track", "aria-hidden": "true" },
            h("span", {
              class: "pf-decider-bar",
              style: `width: ${Math.round((Math.abs(sums[k]) / most) * 100)}%`,
            }),
          ),
        ),
      ),
      h("p", { class: "pf-note muted" }, t("portfolio.deciders.note")),
    );
  }

  private renderAccounts(equity: number): void {
    const row = (name: string, badge: HTMLElement, eq: string, level: string | HTMLElement) =>
      h(
        "tr",
        {},
        h("td", {}, name),
        h("td", {}, badge),
        h("td", { class: "num" }, eq),
        h("td", { class: "num" }, level),
      );
    const paper = h("span", { class: "pf-type", "data-type": "paper" }, t("trader.paper"));
    const mine = this.own.store.accounts;
    const use = (key: string, name: string) =>
      h(
        "button",
        {
          type: "button",
          class: "btn btn-ghost row-action pf-use",
          "aria-label": t("own.useFor", { name }),
          onclick: () => this.own.use(key),
        },
        t("own.useIt"),
      );
    const listed = new Set(mine.map((a) => a.name));
    const real = () =>
      h("span", { class: "pf-type", "data-type": "real" }, t("portfolio.accounts.realRead"));
    const rows = [
      row(t("trader.chip.paperRow"), paper, formatDecimal(equity.toFixed(2), 2), "A1"),
      ...mine.map((a) =>
        row(
          titleOf(a),
          moneyBadge(a.money),
          a.equity === null ? "–" : fmtMoney(Number(a.equity)),
          use(a.key, titleOf(a)),
        ),
      ),
      ...this.venues.filter((v) => !listed.has(v.name)).map((v) => row(v.name, real(), "–", "A0")),
    ];
    const cols = ["account", "type", "equity", "level"] as const;
    this.accounts.body.replaceChildren(
      h(
        "table",
        { class: "positions-table pf-accounts-table" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            ...cols.map((c) => h("th", { scope: "col" }, t(`portfolio.accounts.col.${c}`))),
          ),
        ),
        h("tbody", {}, ...rows),
      ),
      this.venues.length || mine.length
        ? h("p", { class: "pf-note muted" }, t("portfolio.accounts.notAdded"))
        : "",
    );
  }
}

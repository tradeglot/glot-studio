// Profit and loss calendar card (one cell per UTC day of a month, Sunday first): closed profit or
// loss of the day, blue for up and orange for down, then the month summary. Months change with
// the arrows; a future month is not offered. The source is any list of closed results, so the
// same card serves the paper account and read-only venues (ui/account/venue-pnl.ts).
import { t, type MessageKey } from "../../i18n";
import { fmtMoney } from "../../trader/paper-math";
import {
  dailyPnl,
  monthKey,
  monthSummary,
  monthWeeks,
  shiftMonth,
  type CalendarDay,
  type ClosedResult,
} from "../../trader/pnl-calendar";
import { h } from "../dom";
import { card, dirOf, type Card } from "./parts";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export interface CalendarOptions {
  /** The sentence under the summary: what a day's number means for this account. */
  note: MessageKey;
  /** Count closed trades (paper); a venue's day is a change of value, not trades. */
  trades: boolean;
}
const PAPER: CalendarOptions = { note: "portfolio.calendar.note", trades: true };

export class PnlCalendar {
  readonly el: HTMLElement;
  private month: string;
  private readonly box: Card;
  private readonly label = h("span", { class: "pf-cal-month num", "aria-live": "polite" });
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;

  constructor(
    private readonly results: () => readonly ClosedResult[],
    private readonly now: () => number = () => Date.now(),
    private readonly opts: CalendarOptions = PAPER,
  ) {
    this.month = monthKey(this.now());
    const step = (delta: number, key: "prev" | "next") =>
      h(
        "button",
        {
          type: "button",
          class: "pf-cal-step",
          "aria-label": t(`portfolio.calendar.${key}`),
          onclick: () => {
            this.month = shiftMonth(this.month, delta);
            this.render();
          },
        },
        delta < 0 ? "\u2039" : "\u203A",
      );
    this.prev = step(-1, "prev");
    this.next = step(1, "next");
    this.box = card(
      "pf-calendar",
      t("portfolio.calendar.title"),
      h("div", { class: "pf-cal-nav" }, this.prev, this.label, this.next),
    );
    this.el = this.box.el;
  }

  render(): void {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    const thisMonth = today.slice(0, 7);
    if (this.month > thisMonth) this.month = thisMonth;
    this.label.textContent = this.month;
    this.next.disabled = this.month >= thisMonth;
    const days = dailyPnl(this.results(), this.month);
    const head = h(
      "tr",
      {},
      ...WEEKDAYS.map((d) => h("th", { scope: "col" }, t(`portfolio.calendar.day.${d}`))),
    );
    const rows = monthWeeks(this.month).map((week) =>
      h("tr", {}, ...week.map((day) => this.cell(day, days.get(day ?? ""), today))),
    );
    this.box.body.replaceChildren(
      h(
        "table",
        { class: "pf-cal", "aria-label": t("portfolio.calendar.alt", { month: this.month }) },
        h("thead", {}, head),
        h("tbody", {}, ...rows),
      ),
      this.summary(days),
      h("p", { class: "pf-note muted" }, t(this.opts.note)),
    );
  }

  private cell(day: string | null, d: CalendarDay | undefined, today: string): HTMLElement {
    if (day === null) return h("td", { class: "pf-cal-cell", "data-empty": "true" });
    const future = day > today;
    const value = d ? fmtMoney(d.pnl, true) : future ? "" : "\u2013";
    return h(
      "td",
      {
        class: "pf-cal-cell",
        "data-day": day,
        "data-dir": d ? dirOf(d.pnl) : "none",
        "data-future": String(future),
        "aria-current": day === today ? "date" : null,
        title: d && this.opts.trades ? t("portfolio.calendar.trades", { n: d.trades }) : null,
      },
      h("span", { class: "pf-cal-date num" }, String(Number(day.slice(8)))),
      h("span", { class: "pf-cal-value num" }, value),
    );
  }

  private summary(days: ReadonlyMap<string, CalendarDay>): HTMLElement {
    const s = monthSummary(days);
    const item = (key: "net" | "days" | "trades" | "best" | "worst", value: string, dir = "flat") =>
      h(
        "div",
        { class: "pf-cal-sum" },
        h("dt", {}, t(`portfolio.calendar.sum.${key}`)),
        h("dd", { class: "num", "data-dir": dir }, value),
      );
    const dayText = (d: CalendarDay | null) =>
      d ? `${fmtMoney(d.pnl, true)} · ${d.day.slice(5)}` : "\u2013";
    return h(
      "dl",
      { class: "pf-cal-sums" },
      item("net", fmtMoney(s.net, true), dirOf(s.net)),
      item("days", t("portfolio.calendar.daysValue", { up: s.upDays, down: s.downDays })),
      this.opts.trades ? item("trades", String(s.trades)) : null,
      item("best", dayText(s.best), s.best ? "up" : "flat"),
      item("worst", dayText(s.worst), s.worst ? "down" : "flat"),
    );
  }
}

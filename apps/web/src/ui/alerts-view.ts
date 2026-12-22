// Alerts view: bars where the program's `alertcondition`s were true in the latest chart run,
// newest first (Glot alert.md §10.2). The Studio only lists them; it sends no notification and
// an alert never places an order (§10.4). Click a row to go to that bar.
import { formatTime } from "../backtest/format";
import { t } from "../i18n";
import type { AlertEvent } from "@glot-studio/run";
import { clear, h } from "./dom";
import type { PanelView } from "./panel";

/** At most this many rows are listed; the count in the tab is the full number. */
const MAX_ROWS = 500;

export class AlertsView implements PanelView {
  readonly id = "alerts";
  readonly body = h("div", { class: "alerts" });
  private events: AlertEvent[] = [];
  private conditions = 0;
  /** Called with the bar of a clicked row. */
  onPick: (bar: number) => void = () => undefined;
  /** Called after each update so the tab badge refreshes. */
  onUpdate: () => void = () => undefined;

  constructor() {
    this.render();
  }

  title = () => t("panel.alerts");
  badge = () => (this.events.length ? String(this.events.length) : "");

  set(events: AlertEvent[], conditions: number): void {
    this.events = events;
    this.conditions = conditions;
    this.render();
    this.onUpdate();
  }

  private render(): void {
    clear(this.body);
    this.body.append(h("p", { class: "muted alerts-note" }, t("alerts.note")));
    if (this.events.length === 0) {
      const empty = this.conditions ? t("alerts.noneFired") : t("alerts.none");
      this.body.append(h("p", { class: "muted" }, empty));
      return;
    }
    const list = h("ul", { class: "alert-list" });
    for (const e of this.events.slice(0, MAX_ROWS)) {
      list.append(
        h(
          "li",
          {},
          h(
            "button",
            { class: "alert-row", onclick: () => this.onPick(e.bar) },
            h("span", { class: "alert-time" }, formatTime(e.time)),
            h("span", { class: "alert-title" }, e.title),
            h("span", { class: "alert-message muted" }, e.message),
          ),
        ),
      );
    }
    this.body.append(list);
    if (this.events.length > MAX_ROWS)
      this.body.append(
        h("p", { class: "muted" }, t("alerts.more", { n: String(this.events.length - MAX_ROWS) })),
      );
  }
}

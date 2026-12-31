// How close the paper account is to its money rules now: today's loss, what the open positions still
// risk, and the drop from the account's peak, each against its limit. A full bar means new orders
// pause (open risk: that losing every stop would reach the daily limit).
import type { PaperAccount } from "@glot-studio/paper";
import { t, type MessageKey } from "../../i18n";
import { openRisk } from "../../trader/stats";
import { h } from "../dom";
import { card } from "./parts";

export interface Meter {
  id: "day" | "open" | "peak";
  now: number;
  limit: number;
  /** Open positions without a stop: their risk is not in `now`. */
  noStop?: number;
}

/** The three meters, in percent of the account. */
export function metersOf(a: PaperAccount): Meter[] {
  const equity = a.equity();
  const start = a.dayStartEquity();
  const peak = a.peakEquity();
  const drop = (from: number) => (from > 0 ? Math.max(0, ((from - equity) / from) * 100) : 0);
  const risk = openRisk(a.state().positions, equity);
  const { dailyLossPct, pauseDrawdownPct } = a.rules;
  return [
    { id: "day", now: drop(start), limit: dailyLossPct },
    { id: "open", now: risk.pct, limit: dailyLossPct, noStop: risk.noStop },
    { id: "peak", now: drop(peak), limit: pauseDrawdownPct },
  ];
}

const pct = (x: number) =>
  `${x.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export class RiskMeters {
  readonly el: HTMLElement;
  private readonly rows = new Map<
    string,
    { bar: HTMLElement; text: HTMLElement; row: HTMLElement }
  >();
  private readonly free = h(
    "p",
    { class: "pf-note ticket-free", hidden: true },
    t("trader.free.note"),
  );

  constructor(private readonly account: PaperAccount) {
    const c = card("pf-meters", t("portfolio.meters.title"));
    for (const { id } of metersOf(account)) {
      const bar = h("span", { class: "pf-meter-bar" });
      const text = h("span", { class: "pf-meter-text num" });
      const row = h(
        "div",
        { class: "pf-meter", "data-meter": id },
        h("span", { class: "pf-meter-name" }, t(`portfolio.meters.${id}` as MessageKey)),
        h("span", { class: "pf-meter-track", "aria-hidden": "true" }, bar),
        text,
      );
      this.rows.set(id, { bar, text, row });
      c.body.append(row);
    }
    c.body.append(this.free);
    this.el = c.el;
  }

  render(): void {
    for (const m of metersOf(this.account)) {
      const r = this.rows.get(m.id)!;
      const share = m.limit > 0 ? Math.min(1, m.now / m.limit) : 0;
      r.bar.style.width = `${Math.round(share * 100)}%`;
      r.row.dataset.level = share >= 1 ? "full" : share >= 0.7 ? "near" : "ok";
      const extra = m.noStop ? ` · ${t("portfolio.summary.noStop", { n: m.noStop })}` : "";
      r.text.textContent = `${pct(m.now)} / ${pct(m.limit)}${extra}`;
    }
    this.free.hidden = !this.account.free;
  }
}

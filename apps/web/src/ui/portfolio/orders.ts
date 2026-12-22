// Portfolio orders page: open
// positions, pending orders with "Cancel all pending", today's history with a CSV export, and a
// summary with open risk against the daily loss limit and "Hold 1 s to close all". Paper only.
import { t } from "../../i18n";
import { downloadCsv, historyCsv } from "../../trader/portfolio-csv";
import { fmtMoney } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { change, closedToday, openRisk } from "../../trader/stats";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { historyTable, openPnl, openTable, pendingTable } from "../positions/tables";
import { toast } from "../toast";
import { card, dirOf, tableContext } from "./parts";

const pct = (x: number, d: number) =>
  x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export class OrdersView {
  readonly el: HTMLElement;
  private editing = false;
  private readonly open = card("pf-orders-open", t("portfolio.orders.open"));
  private readonly pending: ReturnType<typeof card>;
  private readonly history: ReturnType<typeof card>;
  private readonly summary = h("dl", { class: "pf-summary-list" });
  private readonly cancelAll: HTMLButtonElement;
  private readonly exportBtn: HTMLButtonElement;
  private readonly closeAll: HoldButton;

  constructor(
    private readonly session: PaperSession,
    private readonly pick: (symbol: string) => void,
    private readonly now: () => number = () => Date.now(),
  ) {
    const account = session.account;
    this.cancelAll = h(
      "button",
      { type: "button", class: "btn btn-small pf-cancel-all" },
      t("portfolio.orders.cancelAll"),
    );
    this.cancelAll.addEventListener("click", () => {
      const ids = account.state().pending.map((o) => o.id);
      for (const id of ids) account.cancel(id);
      toast(t("portfolio.orders.cancelled", { n: ids.length }));
    });
    this.exportBtn = h(
      "button",
      { type: "button", class: "btn btn-small pf-export" },
      t("portfolio.export"),
    );
    this.exportBtn.addEventListener("click", () => {
      const rows = closedToday(account.state().history, this.now());
      downloadCsv(
        `paper-history-${new Date(this.now()).toISOString().slice(0, 10)}.csv`,
        historyCsv(rows, (s) => session.scale(s)),
      );
    });
    this.pending = card("pf-orders-pending", t("portfolio.orders.pending"), this.cancelAll);
    this.history = card("pf-orders-history", t("portfolio.orders.history"), this.exportBtn);
    this.closeAll = new HoldButton({
      label: t("portfolio.orders.closeAll"),
      ms: 1000,
      className: "pf-close-all",
      onFire: () => toast(t("trader.positions.closedAll", { n: account.closeAll() })),
    });
    const summary = card("pf-summary", t("portfolio.summary.title"));
    summary.body.append(
      this.summary,
      this.closeAll.el,
      h("p", { class: "pf-note muted" }, t("portfolio.summary.note")),
    );
    this.el = h(
      "div",
      { class: "pf-orders" },
      h("div", { class: "pf-orders-main" }, this.open.el, this.pending.el, this.history.el),
      summary.el,
    );
  }

  render(): void {
    if (this.editing) return;
    const account = this.session.account;
    const st = account.state();
    const ctx = tableContext(
      this.session,
      this.pick,
      (on) => (this.editing = on),
      () => this.render(),
    );
    const title = (c: ReturnType<typeof card>, text: string) =>
      (c.head.querySelector(".pf-card-title")!.textContent = text);
    title(this.open, t("portfolio.orders.openN", { n: st.positions.length }));
    title(this.pending, t("portfolio.orders.pendingN", { n: st.pending.length }));
    this.open.body.replaceChildren(openTable(st.positions, ctx));
    this.pending.body.replaceChildren(pendingTable(st.pending, ctx));
    const today = closedToday(st.history, this.now());
    this.history.body.replaceChildren(historyTable(today, ctx, true));
    this.cancelAll.disabled = st.pending.length === 0;
    this.exportBtn.disabled = today.length === 0;
    this.closeAll.setDisabled(st.positions.length === 0);
    this.renderSummary();
  }

  private renderSummary(): void {
    const account = this.session.account;
    const st = account.state();
    const equity = account.equity();
    const risk = openRisk(st.positions, equity);
    const pnl = st.positions.reduce((s, p) => s + (openPnl(p, account.quote(p.symbol)) ?? 0), 0);
    const today = change(account.dayStartEquity(), equity);
    const riskText =
      `${pct(risk.pct, 2)}% / ${pct(st.rules.dailyLossPct, 1)}%` +
      (risk.noStop ? ` · ${t("portfolio.summary.noStop", { n: risk.noStop })}` : "");
    const rows: [string, string, string, string?][] = [
      [
        "count",
        t("portfolio.summary.count"),
        t("portfolio.summary.orders", { n: st.positions.length }),
      ],
      ["risk", t("portfolio.summary.risk"), riskText],
      [
        "openPnl",
        t("portfolio.summary.openPnl"),
        fmtMoney(pnl, true),
        dirOf(Math.round(pnl * 100)),
      ],
      [
        "todayPnl",
        t("portfolio.summary.todayPnl"),
        fmtMoney(today.amount, true),
        dirOf(today.amount),
      ],
      ["account", t("portfolio.summary.account"), t("trader.chip.paperRow")],
    ];
    this.summary.replaceChildren(
      ...rows.map(([key, label, value, dir]) =>
        h(
          "div",
          { class: "pf-summary-row", "data-row": key },
          h("dt", {}, label),
          h("dd", { class: "num", "data-dir": dir ?? "flat" }, value),
        ),
      ),
    );
  }
}

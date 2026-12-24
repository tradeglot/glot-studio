// Positions panel: under the chart in
// the Market section, 220 px high and resizable. Tabs Open, Pending, History, Journal; the total
// open profit or loss and "Hold to close all" (1 s) at the right. Stop and Target cells edit in
// place and go through the gate again (`PaperAccount.modify`); a row click shows its symbol on
// the chart. Paper only: closing is the paper account's own method.
import { t } from "../../i18n";
import { fmtMoney, throttle } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { toast } from "../toast";
import { positionActions } from "./actions";
import { editLevel } from "./edit-cell";
import { firstSteps } from "./first-steps";
import {
  historyTable,
  journalTable,
  openPnl,
  openTable,
  pendingTable,
  type TableContext,
} from "./tables";

type Tab = "open" | "pending" | "history" | "journal";
const TABS: Tab[] = ["open", "pending", "history", "journal"];
const DEFAULT_SIZE = 220;

const sameUtcDay = (a: number, b: number) =>
  new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);

export class PositionsPanel {
  readonly el: HTMLElement;
  private tab: Tab = "open";
  private editing = false;
  private allDays = false;
  private readonly steps = firstSteps();
  private readonly tabs: HTMLButtonElement[];
  private readonly body = h("div", { class: "positions-body", role: "tabpanel" });
  private readonly total = h("span", { class: "positions-total" });
  private readonly allDaysBox = h("input", { type: "checkbox", class: "positions-all-days" });
  private readonly allDaysLabel: HTMLElement;
  private readonly closeAll: HoldButton;

  constructor(
    private readonly session: PaperSession,
    private readonly pick: (symbol: string) => void,
  ) {
    this.tabs = TABS.map((id) =>
      h("button", {
        type: "button",
        role: "tab",
        class: "positions-tab",
        "data-tab": id,
        id: `positions-tab-${id}`,
        "aria-selected": "false",
      }),
    );
    for (const b of this.tabs) b.addEventListener("click", () => this.show(b.dataset.tab as Tab));
    this.closeAll = new HoldButton({
      label: t("trader.positions.closeAll"),
      ms: 1000,
      className: "positions-close-all",
      onFire: () => {
        const n = session.account.closeAll();
        toast(t("trader.positions.closedAll", { n }));
      },
    });
    this.allDaysBox.addEventListener("change", () => {
      this.allDays = this.allDaysBox.checked;
      this.render();
    });
    this.allDaysLabel = h(
      "label",
      { class: "positions-days" },
      this.allDaysBox,
      t("trader.positions.allDays"),
    );
    const tablist = h(
      "div",
      { class: "positions-tabs", role: "tablist", "aria-label": t("trader.positions.title") },
      ...this.tabs,
    );
    tablist.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const i = TABS.indexOf(this.tab) + (e.key === "ArrowRight" ? 1 : -1);
      this.show(TABS[(i + TABS.length) % TABS.length]!);
      this.tabs[TABS.indexOf(this.tab)]?.focus();
    });
    this.el = h(
      "section",
      { class: "positions-panel", "aria-label": t("trader.positions.title") },
      h("div", { class: "positions-handle", "aria-hidden": "true" }),
      h(
        "div",
        { class: "positions-bar" },
        tablist,
        h("div", { class: "positions-right" }, this.allDaysLabel, this.total, this.closeAll.el),
      ),
      this.body,
    );
    this.bindResize();
    session.subscribe(throttle(() => this.render(), 250));
    this.render();
  }

  show(tab: Tab): void {
    this.tab = tab;
    this.editing = false;
    this.render();
  }

  private context(): TableContext {
    return {
      ...positionActions(this.session),
      edit: (id, field, cell) => this.edit(id, field, cell),
      pick: (symbol) => this.pick(symbol),
    };
  }

  render(): void {
    if (this.editing) return;
    const st = this.session.account.state();
    const account = this.session.account;
    const counts = { open: st.positions.length, pending: st.pending.length };
    for (const b of this.tabs) {
      const id = b.dataset.tab as Tab;
      const label = t(`trader.positions.tab.${id}`);
      b.textContent = id === "open" || id === "pending" ? `${label} (${counts[id]})` : label;
      b.setAttribute("aria-selected", String(id === this.tab));
      b.tabIndex = id === this.tab ? 0 : -1;
    }
    this.body.setAttribute("aria-labelledby", `positions-tab-${this.tab}`);
    const sum = st.positions.reduce((s, p) => s + (openPnl(p, account.quote(p.symbol)) ?? 0), 0);
    this.total.textContent = t("trader.positions.total", { amount: fmtMoney(sum, true) });
    this.total.dataset.dir = sum > 0 ? "up" : sum < 0 ? "down" : "flat";
    this.closeAll.setDisabled(st.positions.length === 0);
    this.allDaysLabel.hidden = this.tab !== "history";
    const ctx = this.context();
    const now = Date.now();
    const untouched = !st.positions.length && !st.pending.length && !st.history.length;
    const view =
      this.tab === "open"
        ? untouched
          ? this.steps
          : openTable(st.positions, ctx)
        : this.tab === "pending"
          ? pendingTable(st.pending, ctx)
          : this.tab === "history"
            ? historyTable(
                this.allDays ? st.history : st.history.filter((c) => sameUtcDay(c.closedAt, now)),
                ctx,
                !this.allDays,
              )
            : journalTable(account.journal());
    // The steps stay in place, so a press or the focus on one is not lost between redraws.
    if (this.body.firstChild !== view) this.body.replaceChildren(view);
  }

  /** Stop or Target cell as a field; redraws when it is done. */
  private edit(id: number, field: "sl" | "tp", cell: HTMLElement): void {
    this.editing = editLevel(this.session, id, field, cell, () => {
      this.editing = false;
      this.render();
    });
  }

  /** Drag the top edge to change the height; double-click resets it. */
  private bindResize(): void {
    const handle = this.el.querySelector<HTMLElement>(".positions-handle")!;
    const host = () => this.el.parentElement;
    handle.addEventListener("pointerdown", (e) => {
      const parent = host();
      if (!parent) return;
      e.preventDefault();
      const start = e.clientY;
      const from = this.el.getBoundingClientRect().height;
      const max = parent.getBoundingClientRect().height * 0.6;
      const move = (ev: PointerEvent) => {
        const size = Math.round(Math.min(max, Math.max(120, from + start - ev.clientY)));
        parent.style.setProperty("--positions-size", `${size}px`);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    handle.addEventListener("dblclick", () =>
      host()?.style.setProperty("--positions-size", `${DEFAULT_SIZE}px`),
    );
  }
}

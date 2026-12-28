// The panel under the chart while one of the person's own accounts is in use: its open positions,
// waiting orders and closed ones, in the place and with the tabs of the paper account's panel.
import { t, type MessageKey } from "../../i18n";
import type { ActiveAccount } from "../../trader/active-account";
import { openSum, titleOf } from "../../trader/own-accounts";
import { h } from "../dom";
import { dirOf } from "../portfolio/parts";
import { ownActions } from "./own-actions";
import { amount, assetsTable, closedTable, ordersTable, positionsTable } from "./parts";

type Tab = "open" | "pending" | "history";
const TABS: Tab[] = ["open", "pending", "history"];

/** What an own account shows on `tab`; shared with the Portfolio. */
export function ownTable(store: ActiveAccount, tab: Tab, origin: () => string): HTMLElement {
  const say = (key: MessageKey) => h("p", { class: "positions-empty muted" }, t(key));
  const l = store.live;
  if (!l) return say(store.error ?? "acct.mt5login.reading");
  const act = ownActions(store, origin);
  if (tab === "open") {
    if (l.positions) return positionsTable(l.positions, act.position);
    return assetsTable(l);
  }
  if (tab === "pending") return l.orders ? ordersTable(l.orders, act.order) : say("own.noOrders");
  if (l.closed) return closedTable(l.closed);
  if (store.historyError) return say(store.historyError);
  return say(store.current?.venue === "mt5" ? "own.history.reading" : "own.noHistory");
}

export class OwnPositions {
  readonly el: HTMLElement;
  private tab: Tab = "open";
  private drawn = "";
  private readonly tabs: HTMLButtonElement[];
  private readonly body = h("div", {
    class: "positions-body",
    role: "tabpanel",
    "aria-live": "off",
  });
  private readonly total = h("span", { class: "positions-total" });
  private readonly who = h("span", { class: "own-who muted" });

  constructor(
    private readonly store: ActiveAccount,
    private readonly origin: () => string,
  ) {
    this.tabs = TABS.map((id) =>
      h("button", {
        type: "button",
        role: "tab",
        class: "positions-tab",
        "data-tab": id,
        id: `own-tab-${id}`,
        onclick: () => this.show(id),
      }),
    );
    const list = h(
      "div",
      { class: "positions-tabs", role: "tablist", "aria-label": t("trader.positions.title") },
      ...this.tabs,
    );
    list.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const i = TABS.indexOf(this.tab) + (e.key === "ArrowRight" ? 1 : TABS.length - 1);
      this.show(TABS[i % TABS.length]!);
      this.tabs[TABS.indexOf(this.tab)]!.focus();
    });
    this.el = h(
      "div",
      { class: "own-positions", hidden: true },
      h(
        "div",
        { class: "positions-bar" },
        list,
        h("div", { class: "positions-right" }, this.who, this.total),
      ),
      this.body,
    );
    store.subscribe(() => this.render());
    this.render();
  }

  show(tab: Tab): void {
    this.tab = tab;
    this.drawn = "";
    if (tab === "history") void this.store.loadHistory();
    this.render();
  }

  render(): void {
    const { store } = this;
    const a = store.current;
    this.el.hidden = !a;
    if (!a) return;
    if (this.tab === "history") void store.loadHistory();
    const l = store.live;
    // Drawn again only when something shown changed, so focus and a button being held stay.
    const now = JSON.stringify([a.key, this.tab, l, store.error, store.historyError]);
    if (now === this.drawn) return;
    this.drawn = now;
    const counts = { open: l?.positions?.length, pending: l?.orders?.length, history: undefined };
    for (const b of this.tabs) {
      const id = b.dataset.tab as Tab;
      const name = t(
        id === "open" && l && !l.positions ? "own.tab.assets" : `trader.positions.tab.${id}`,
      );
      b.textContent = counts[id] === undefined ? name : `${name} (${counts[id]})`;
      b.setAttribute("aria-selected", String(id === this.tab));
      b.tabIndex = id === this.tab ? 0 : -1;
    }
    this.body.setAttribute("aria-labelledby", `own-tab-${this.tab}`);
    this.who.textContent = titleOf(a);
    const sum = openSum(l);
    this.total.textContent =
      sum === null ? "" : t("trader.positions.total", { amount: amount(sum, true) });
    this.total.dataset.dir = dirOf(sum);
    this.body.replaceChildren(
      ...(store.error && l ? [h("p", { class: "ac-refuse", role: "alert" }, t(store.error))] : []),
      ownTable(store, this.tab, this.origin),
    );
  }
}

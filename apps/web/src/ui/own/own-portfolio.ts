// The Portfolio while one of the person's own accounts is in use: its figures, open positions,
// waiting orders and closed ones (or what an exchange account holds). Read from the venue; nothing of
// it is added to the paper account.
import { t, type MessageKey } from "../../i18n";
import type { ActiveAccount } from "../../trader/active-account";
import { closedSince, openSum, titleOf } from "../../trader/own-accounts";
import { h } from "../dom";
import { card, dirOf, tile, type Card } from "../portfolio/parts";
import { ownTable } from "./own-positions";
import { amount, moneyBadge } from "./parts";

const DAY = 86_400_000;

export class OwnPortfolio {
  readonly el: HTMLElement;
  private drawn = "";
  private readonly head = h("div", { class: "own-pf-head" });
  private readonly tiles = {
    equity: tile("own-equity", "acct.mt5.equity"),
    open: tile("own-open", "trader.acct.open"),
    today: tile("own-today", "own.tile.today"),
    month: tile("own-month", "own.tile.month"),
  };
  private readonly cards: Record<"open" | "pending" | "history", Card> = {
    open: card("own-open", t("trader.positions.tab.open")),
    pending: card("own-pending", t("trader.positions.tab.pending")),
    history: card("own-history", t("trader.positions.tab.history")),
  };

  constructor(
    private readonly store: ActiveAccount,
    private readonly origin: () => string,
    /** True while the Portfolio is on screen. */
    private readonly shown: () => boolean,
  ) {
    this.el = h(
      "div",
      { class: "own-portfolio pf-overview", hidden: true },
      this.head,
      h("div", { class: "pf-tiles" }, ...Object.values(this.tiles).map((x) => x.el)),
      ...Object.values(this.cards).map((c) => c.el),
      h("p", { class: "pf-note muted" }, t("own.foot")),
    );
    store.subscribe(() => this.render());
    this.render();
  }

  render(): void {
    const { store } = this;
    const a = store.current;
    this.el.hidden = !a;
    if (!a || !this.shown()) return;
    void store.loadHistory();
    const now = JSON.stringify([a, store.live, store.error, store.historyError]);
    if (now === this.drawn) return;
    this.drawn = now;
    this.paint();
  }

  private paint(): void {
    const { store } = this;
    const a = store.current!;
    const l = store.live;
    const read = store.readAt === null ? "" : new Date(store.readAt).toLocaleTimeString("en-GB");
    this.head.replaceChildren(
      h("h3", {}, titleOf(a)),
      moneyBadge(a.money),
      h(
        "span",
        { class: "muted" },
        [a.server, read && t("own.readAt", { time: read })].filter(Boolean).join(" · "),
      ),
      store.error ? h("p", { class: "ac-refuse", role: "alert" }, t(store.error)) : "",
    );
    const { equity, open, today, month } = this.tiles;
    const unit = l?.currency ?? "";
    equity.set(
      amount(l?.equity ?? a.equity),
      l?.balance ? t("own.balance", { amount: `${amount(l.balance)} ${unit}`.trim() }) : unit,
    );
    const put = (x: typeof open, v: number | null, note: MessageKey) =>
      x.set(amount(v, true), v === null ? "" : t(note), dirOf(v));
    put(open, openSum(l), "own.tile.openNote");
    const t0 = Date.now();
    put(today, closedSince(l?.closed ?? null, new Date().setHours(0, 0, 0, 0)), "own.tile.closed");
    put(month, closedSince(l?.closed ?? null, t0 - 30 * DAY), "own.tile.closed");
    open.el.hidden = today.el.hidden = month.el.hidden = a.venue === "other";
    for (const id of ["open", "pending", "history"] as const)
      this.cards[id].body.replaceChildren(ownTable(store, id, this.origin));
    this.cards.open.head.querySelector(".pf-card-title")!.textContent = t(
      a.venue === "other" ? "own.tab.assets" : "trader.positions.tab.open",
    );
    this.cards.pending.el.hidden = a.venue !== "mt5";
    this.cards.history.el.hidden = a.venue === "other";
  }
}

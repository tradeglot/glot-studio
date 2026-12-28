// Three numbers a trader checks before every order, in the top bar left of the account chip: open
// profit or loss, today's result, and what may still be lost today under the money rules. With one
// of the person's own accounts in use: its open profit or loss, what closed today, and its balance.
// The chip beside it names the account.
import { t, type MessageKey } from "../i18n";
import { fmtMoney } from "../trader/paper-math";
import type { ActiveAccount } from "../trader/active-account";
import { closedSince, openSum } from "../trader/own-accounts";
import type { PaperSession } from "../trader/paper-session";
import { reportTiles } from "../trader/report";
import { h } from "./dom";
import { openPnl } from "./positions/tables";

type Item = "open" | "today" | "left";

export function mountAccountStrip(
  host: HTMLElement,
  session: PaperSession,
  store: ActiveAccount,
): { paint(): void } {
  const values = new Map<Item, HTMLElement>();
  const labels = new Map<Item, HTMLElement>();
  const item = (id: Item) => {
    const value = h("span", { class: "acct-value", "data-item": id }, "–");
    values.set(id, value);
    const label = h("span", { class: "acct-label" }, t(`trader.acct.${id}` as MessageKey));
    labels.set(id, label);
    return h(
      "span",
      { class: "acct-item", title: t(`trader.acct.${id}.hint` as MessageKey) },
      label,
      value,
    );
  };
  const el = h(
    "div",
    { class: "acct-strip", role: "group", "aria-label": t("trader.acct.title") },
    item("open"),
    item("today"),
    item("left"),
  );
  host.append(el);

  const put = (id: Item, amount: number | null, signed: boolean) => {
    const out = values.get(id)!;
    out.textContent = fmtMoney(amount, signed);
    // An amount shown as 0.00 has no color, whatever its hidden decimals say.
    const cents = Math.round((amount ?? 0) * 100);
    if (signed) out.dataset.dir = cents > 0 ? "up" : cents < 0 ? "down" : "flat";
  };
  /** The figures of the person's own account in use. */
  const paintOwn = () => {
    const l = store.live;
    put("open", openSum(l), true);
    put("today", closedSince(l?.closed ?? null, new Date().setHours(0, 0, 0, 0)), true);
    put("left", l?.balance == null ? null : Number(l.balance), false);
  };
  const paint = () => {
    const own = store.current !== null;
    labels.get("today")!.textContent = t(own ? "own.tile.today" : "trader.acct.today");
    labels.get("left")!.textContent = t(own ? "acct.mt5.balance" : "trader.acct.left");
    for (const [id, el] of labels)
      el.parentElement!.title = own ? "" : t(`trader.acct.${id}.hint` as MessageKey);
    if (own) return paintOwn();
    const a = session.account;
    const st = a.state();
    const tiles = reportTiles({
      equity: a.equity(),
      dayStartEquity: a.dayStartEquity(),
      openOrders: st.positions.length + st.pending.length,
      dailyLossPct: a.rules.dailyLossPct,
      movers: [],
      partnerBuys: null,
      now: Date.now(),
    });
    put(
      "open",
      st.positions.reduce((sum, p) => sum + (openPnl(p, a.quote(p.symbol)) ?? 0), 0),
      true,
    );
    put("today", tiles.todayPnl, true);
    put("left", tiles.lossLeft, false);
  };
  paint();
  return { paint };
}

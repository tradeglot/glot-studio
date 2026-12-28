// Pieces shared by the views of the account in use: the money badge, figures and tables.
import { formatDecimal, formatPrice } from "../../backtest/format";
import { t, type MessageKey } from "../../i18n";
import type { Money, OwnClosed, OwnLive, OwnOrder, OwnPosition } from "../../trader/own-accounts";
import { fmtMoney } from "../../trader/paper-math";
import { h } from "../dom";
import { dirOf } from "../portfolio/parts";
import { sideBadge } from "../positions/tables";

export const moneyBadge = (money: Money): HTMLElement =>
  h("span", { class: "own-badge", "data-money": money }, t(`own.badge.${money}`));

export const amount = (v: string | number | null, signed = false): string =>
  v === null ? "–" : fmtMoney(Number(v), signed);

const num = (text: string, dir?: string) =>
  h("td", dir ? { class: "num cell-pnl", "data-dir": dir } : { class: "num" }, text);
const lots = (v: string | null) => num(v === null ? "–" : formatDecimal(v, 2));
const result = (v: string | null) => num(amount(v, true), dirOf(v === null ? null : Number(v)));

function table(cols: MessageKey[], rows: HTMLElement[], empty: MessageKey): HTMLElement {
  if (!rows.length) return h("p", { class: "positions-empty muted" }, t(empty));
  return h(
    "table",
    { class: "positions-table" },
    h("thead", {}, h("tr", {}, ...cols.map((c) => h("th", { scope: "col" }, t(c))))),
    h("tbody", {}, ...rows),
  );
}

export type RowActions<T> = ((row: T) => Node[]) | null;

export function positionsTable(
  rows: readonly OwnPosition[],
  actions: RowActions<OwnPosition>,
): HTMLElement {
  const cols: MessageKey[] = [
    "trader.col.symbol",
    "trader.col.side",
    "trader.col.lots",
    "trader.col.entry",
    "trader.col.now",
    "trader.col.stop",
    "trader.col.target",
    "trader.col.pnl",
  ];
  if (actions) cols.push("trader.col.action");
  const trs = rows.map((p) =>
    h(
      "tr",
      { "data-ticket": p.id },
      h("td", { class: "sym" }, p.symbol),
      h("td", {}, sideBadge(p.side)),
      lots(p.lots),
      num(formatPrice(p.entry)),
      num(formatPrice(p.price)),
      num(formatPrice(p.stop)),
      num(formatPrice(p.target)),
      result(p.pnl),
      actions ? h("td", { class: "act" }, ...actions(p)) : null,
    ),
  );
  return table(cols, trs, "trader.positions.noOpen");
}

export function ordersTable(rows: readonly OwnOrder[], actions: RowActions<OwnOrder>): HTMLElement {
  const cols: MessageKey[] = [
    "trader.col.symbol",
    "trader.col.type",
    "trader.col.lots",
    "trader.col.price",
    "trader.col.now",
    "trader.col.stop",
    "trader.col.target",
  ];
  if (actions) cols.push("trader.col.action");
  const trs = rows.map((o) =>
    h(
      "tr",
      { "data-ticket": o.id },
      h("td", { class: "sym" }, o.symbol),
      h("td", {}, sideBadge(o.side, o.type)),
      lots(o.lots),
      num(formatPrice(o.price)),
      num(formatPrice(o.now)),
      num(formatPrice(o.stop)),
      num(formatPrice(o.target)),
      actions ? h("td", { class: "act" }, ...actions(o)) : null,
    ),
  );
  return table(cols, trs, "trader.positions.noPending");
}

export function closedTable(rows: readonly OwnClosed[]): HTMLElement {
  const trs = rows.map((c) =>
    h(
      "tr",
      { "data-ticket": c.id },
      h("td", { class: "num" }, c.at === null ? "–" : new Date(c.at).toLocaleString("en-GB")),
      h("td", { class: "sym" }, c.symbol),
      h("td", {}, sideBadge(c.side)),
      lots(c.lots),
      num(formatPrice(c.entry)),
      num(formatPrice(c.exit)),
      result(c.pnl),
    ),
  );
  return table(
    [
      "trader.col.time",
      "trader.col.symbol",
      "trader.col.side",
      "trader.col.lots",
      "trader.col.entry",
      "trader.col.exit",
      "trader.col.pnl",
    ],
    trs,
    "trader.positions.noHistory",
  );
}

export function assetsTable(live: OwnLive): HTMLElement {
  const trs = [...live.assets]
    .sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0))
    .map((x) =>
      h(
        "tr",
        {},
        h("td", { class: "sym" }, x.asset),
        num(x.free),
        num(x.locked),
        num(amount(x.value)),
      ),
    );
  return table(
    ["own.col.asset", "own.col.free", "own.col.locked", "own.col.value"],
    trs,
    "own.noAssets",
  );
}

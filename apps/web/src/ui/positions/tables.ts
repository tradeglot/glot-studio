// Tables of the positions panel (C08): open positions, pending orders, history and the journal.
// Builders only; the panel decides when to draw and handles the actions.
import {
  exitPrice,
  onLossSide,
  pnlAt,
  type Closed,
  type JournalEntry,
  type Pending,
  type Position,
  type Quote,
  type Source,
} from "@glot-studio/paper";
import { formatTime } from "../../backtest/format";
import { t, type MessageKey } from "../../i18n";
import { fmtDistance, fmtLots, fmtMoney, fmtPrice } from "../../trader/paper-math";
import { h } from "../dom";

export interface TableContext {
  scale(symbol: string): number;
  quote(symbol: string): Quote | null;
  /** Closes the position, or `lots` of it. */
  close(id: number, lots?: number): void;
  /** Moves the stop to the entry. */
  breakEven(id: number): void;
  cancel(id: number): void;
  /** Turns a Stop or Target cell into a field. */
  edit(id: number, field: "sl" | "tp", cell: HTMLElement): void;
  /** Shows the symbol on the chart. */
  pick(symbol: string): void;
}

type Cell = Node | string;

const dirOf = (x: number | null) => (x === null ? "flat" : x > 0 ? "up" : x < 0 ? "down" : "flat");

export function sourceBadge(source: Source): HTMLElement {
  return h(
    "span",
    { class: "source-badge", "data-source": source },
    t(`trader.source.${source}` as MessageKey),
  );
}

export function sideBadge(side: "BUY" | "SELL", type?: string): HTMLElement {
  const word = t(side === "BUY" ? "trader.buy" : "trader.sell");
  const text = type
    ? `${word} ${t(`trader.ticket.type.${type}` as MessageKey).toLowerCase()}`
    : word;
  return h("span", { class: "side-badge", "data-side": side }, text);
}

function table(cols: MessageKey[], rows: HTMLElement[], empty: MessageKey): HTMLElement {
  if (!rows.length) return h("p", { class: "positions-empty muted" }, t(empty));
  return h(
    "table",
    { class: "positions-table" },
    h("thead", {}, h("tr", {}, ...cols.map((c) => h("th", { scope: "col" }, t(c))))),
    h("tbody", {}, ...rows),
  );
}

const td = (cls: string, ...c: Cell[]) => h("td", { class: cls }, ...c);

/** Profit or loss of an open position now, or null without a price. */
export function openPnl(p: Position, quote: Quote | null): number | null {
  const price = exitPrice(p.side, quote ?? undefined);
  return price === null ? null : pnlAt(p, price);
}

/** True in profit with the stop still short of the entry: only then can the stop move there. */
export function canBreakEven(p: Position, now: number | null): boolean {
  if (now === null || !onLossSide(p.side, now, p.entry)) return false;
  return p.sl === null || onLossSide(p.side, p.entry, p.sl);
}

export function openTable(rows: readonly Position[], ctx: TableContext): HTMLElement {
  const trs = rows.map((p) => {
    const s = ctx.scale(p.symbol);
    const q = ctx.quote(p.symbol);
    const now = exitPrice(p.side, q ?? undefined);
    const pnl = openPnl(p, q);
    const levelCell = (field: "sl" | "tp") => {
      const cell = td(`num cell-${field}`);
      const label = t(
        field === "sl" ? "trader.positions.editStop" : "trader.positions.editTarget",
        {
          symbol: p.symbol,
        },
      );
      const btn = h(
        "button",
        { type: "button", class: "cell-edit", "aria-label": label, title: label },
        fmtPrice(p[field], s),
      );
      btn.addEventListener("click", (e) => (e.stopPropagation(), ctx.edit(p.id, field, cell)));
      cell.append(btn);
      return cell;
    };
    // `short` stands in for the word when the panel is narrow (`styles/desk.css`).
    const action = (kind: string, short: string, run: () => void, off = false) => {
      const label = t(`trader.positions.${kind}One` as MessageKey, { symbol: p.symbol });
      const btn = h(
        "button",
        {
          type: "button",
          class: "btn btn-ghost row-action",
          "data-act": kind,
          "data-short": short,
          disabled: off,
          "aria-label": label,
          title: label,
        },
        t(`trader.positions.${kind}` as MessageKey),
      );
      btn.addEventListener("click", (e) => (e.stopPropagation(), run()));
      return btn;
    };
    const half = Math.floor(p.lots * 50 + 1e-9) / 100;
    const actions = [
      action("half", "½", () => ctx.close(p.id, half), half < 0.01),
      action("even", "BE", () => ctx.breakEven(p.id), !canBreakEven(p, now)),
      action("close", "×", () => ctx.close(p.id)),
    ];
    const tr = h(
      "tr",
      { "data-id": p.id, "data-symbol": p.symbol, class: "pick-row" },
      td("sym", p.symbol),
      td("", sideBadge(p.side)),
      td("num", fmtLots(p.lots)),
      td("num", fmtPrice(p.entry, s)),
      td("num cell-now", fmtPrice(now, s)),
      levelCell("sl"),
      levelCell("tp"),
      h("td", { class: "num cell-pnl", "data-dir": dirOf(pnl) }, fmtMoney(pnl, true)),
      td("", sourceBadge(p.source)),
      td("act", ...actions),
    );
    tr.addEventListener("click", () => ctx.pick(p.symbol));
    return tr;
  });
  return table(
    [
      "trader.col.symbol",
      "trader.col.side",
      "trader.col.lots",
      "trader.col.entry",
      "trader.col.now",
      "trader.col.stop",
      "trader.col.target",
      "trader.col.pnl",
      "trader.col.source",
      "trader.col.action",
    ],
    trs,
    "trader.positions.noOpen",
  );
}

export function pendingTable(rows: readonly Pending[], ctx: TableContext): HTMLElement {
  const trs = rows.map((o) => {
    const s = ctx.scale(o.symbol);
    const q = ctx.quote(o.symbol);
    const ref = q ? (q.last ?? null) : null;
    const cancel = h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost row-action",
        "aria-label": t("trader.positions.cancelOne", { symbol: o.symbol }),
      },
      t("trader.positions.cancel"),
    );
    cancel.addEventListener("click", (e) => (e.stopPropagation(), ctx.cancel(o.id)));
    const tr = h(
      "tr",
      { "data-id": o.id, "data-symbol": o.symbol, class: "pick-row" },
      td("sym", o.symbol),
      td("", sideBadge(o.side, o.type)),
      td("num", fmtLots(o.lots)),
      td("num", fmtPrice(o.price, s)),
      td("num", ref === null ? "–" : fmtDistance(o.price - ref, s)),
      td("", sourceBadge(o.source)),
      td("muted", t("trader.positions.gtc")),
      td("act", cancel),
    );
    tr.addEventListener("click", () => ctx.pick(o.symbol));
    return tr;
  });
  return table(
    [
      "trader.col.symbol",
      "trader.col.type",
      "trader.col.lots",
      "trader.col.price",
      "trader.col.distance",
      "trader.col.source",
      "trader.col.expires",
      "trader.col.action",
    ],
    trs,
    "trader.positions.noPending",
  );
}

const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16) + " UTC";

export function historyTable(rows: readonly Closed[], ctx: TableContext, today: boolean) {
  const trs = [...rows].reverse().map((c) => {
    const s = ctx.scale(c.symbol);
    return h(
      "tr",
      { "data-id": c.id },
      td("num", today ? hhmm(c.closedAt) : formatTime(c.closedAt)),
      td("sym", c.symbol),
      td("", sideBadge(c.side)),
      td("num", fmtLots(c.lots)),
      td("num", fmtPrice(c.entry, s)),
      td("num", fmtPrice(c.exit, s)),
      h("td", { class: "num cell-pnl", "data-dir": dirOf(c.pnl) }, fmtMoney(c.pnl, true)),
      td("", sourceBadge(c.source)),
    );
  });
  return table(
    [
      "trader.col.time",
      "trader.col.symbol",
      "trader.col.side",
      "trader.col.lots",
      "trader.col.entry",
      "trader.col.exit",
      "trader.col.pnl",
      "trader.col.source",
    ],
    trs,
    today ? "trader.positions.noHistoryToday" : "trader.positions.noHistory",
  );
}

/** Journal, newest first, read only. The detail text is the package's own English record. */
export function journalTable(rows: readonly JournalEntry[]): HTMLElement {
  const trs = [...rows]
    .reverse()
    .map((j) =>
      h(
        "tr",
        { "data-kind": j.kind },
        td("num", formatTime(j.at)),
        td("", sourceBadge(j.source)),
        td("journal-kind", t(`trader.journal.${j.kind}` as MessageKey)),
        td("journal-text", j.text),
      ),
    );
  return table(
    ["trader.col.time", "trader.col.source", "trader.col.what", "trader.col.result"],
    trs,
    "trader.positions.noJournal",
  );
}

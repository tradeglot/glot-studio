// Portfolio journal: every
// record of the paper account, newest first, for today, 7 or 30 days; nothing can be edited or
// deleted. Signed in, the entries TradeGlot ID keeps (from every device) are shown with this
// browser's own. Export CSV writes the rows shown.
import type { JournalEntry } from "@glot-studio/paper";
import { formatTime } from "../../backtest/format";
import { t, type MessageKey } from "../../i18n";
import { downloadCsv, journalCsv } from "../../trader/portfolio-csv";
import { fmtLots, fmtMoney, fmtPrice } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { dayKey } from "../../trader/stats";
import { h } from "../dom";
import { sourceBadge } from "../positions/tables";
import { card, dirOf } from "./parts";

const SPANS = ["today", "7", "30"] as const;
type Span = (typeof SPANS)[number];
const DAY = 86_400_000;
const keyOf = (e: JournalEntry) => `${e.at}|${e.kind}|${e.text}`;

/** Entries of `span` before `now`, newest first; `extra` (from ID) joins without doubles. */
export function journalRows(
  own: readonly JournalEntry[],
  extra: readonly JournalEntry[],
  span: Span,
  now: number,
): JournalEntry[] {
  const seen = new Set(own.map(keyOf));
  const all = [...own, ...extra.filter((e) => !seen.has(keyOf(e)))];
  const keep =
    span === "today"
      ? (e: JournalEntry) => dayKey(e.at) === dayKey(now)
      : (e: JournalEntry) => e.at >= now - Number(span) * DAY;
  return all.filter(keep).sort((a, b) => b.at - a.at);
}

function what(e: JournalEntry): string {
  const kind = t(`trader.journal.${e.kind}` as MessageKey);
  if (!e.side || e.lots === undefined) return kind;
  const side = t(e.side === "BUY" ? "trader.buy" : "trader.sell");
  return t("portfolio.journal.what", { kind, side, lots: fmtLots(e.lots) });
}

function result(e: JournalEntry): HTMLElement | string {
  if (e.kind === "fill")
    return h(
      "span",
      { class: "pf-result", "data-result": "filled" },
      t("portfolio.journal.filled"),
    );
  if (e.kind === "blocked") {
    const why = e.block ? t(`portfolio.block.${e.block}` as MessageKey) : "";
    const text = why ? t("portfolio.journal.blockedWhy", { why }) : t("trader.journal.blocked");
    return h("span", { class: "pf-result", "data-result": "blocked", title: e.text }, text);
  }
  if (e.kind === "close" && e.pnl !== undefined)
    return h("span", { class: "cell-pnl", "data-dir": dirOf(e.pnl) }, fmtMoney(e.pnl, true));
  return "";
}

export class JournalView {
  readonly el: HTMLElement;
  private span: Span = "today";
  private extra: JournalEntry[] = [];
  private readonly panel: ReturnType<typeof card>;
  private readonly buttons: HTMLButtonElement[];
  private readonly exportBtn: HTMLButtonElement;
  private shown: JournalEntry[] = [];

  constructor(
    private readonly session: PaperSession,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.buttons = SPANS.map((s) =>
      h(
        "button",
        {
          type: "button",
          class: "pf-span",
          "data-span": s,
          onclick: () => {
            this.span = s;
            this.render();
          },
        },
        t(`portfolio.journal.span.${s}`),
      ),
    );
    this.panel = card(
      "pf-journal",
      t("portfolio.journal.title"),
      h(
        "div",
        { class: "pf-spans", role: "group", "aria-label": t("portfolio.journal.spans") },
        ...this.buttons,
      ),
    );
    this.exportBtn = h(
      "button",
      { type: "button", class: "btn btn-small pf-export" },
      t("portfolio.export"),
    );
    this.exportBtn.addEventListener("click", () =>
      downloadCsv(`paper-journal-${dayKey(this.now())}.csv`, journalCsv([...this.shown].reverse())),
    );
    this.el = h("div", { class: "pf-journal-wrap" }, this.panel.el);
    this.panel.el.append(
      h(
        "div",
        { class: "pf-card-foot" },
        h("span", { class: "muted" }, t("portfolio.journal.foot")),
        this.exportBtn,
      ),
    );
  }

  /** Entries read from TradeGlot ID (every device's), shown with this browser's. */
  setExtra(entries: JournalEntry[]): void {
    this.extra = entries;
    this.render();
  }

  render(): void {
    for (const b of this.buttons)
      b.setAttribute("aria-pressed", String(b.dataset.span === this.span));
    const rows = journalRows(this.session.account.journal(), this.extra, this.span, this.now());
    this.shown = rows;
    this.exportBtn.disabled = rows.length === 0;
    if (!rows.length) {
      this.panel.body.replaceChildren(
        h("p", { class: "positions-empty muted" }, t("trader.positions.noJournal")),
      );
      return;
    }
    const today = this.span === "today";
    const cols = ["time", "source", "what", "symbol", "price", "result", "ref"] as const;
    const scale = (s?: string) => (s ? this.session.scale(s) : 2);
    const trs = rows.map((e) =>
      h(
        "tr",
        { "data-kind": e.kind },
        h(
          "td",
          { class: "num" },
          today ? `${new Date(e.at).toISOString().slice(11, 16)} UTC` : formatTime(e.at),
        ),
        h("td", {}, sourceBadge(e.source)),
        h("td", {}, what(e)),
        h("td", { class: "sym" }, e.symbol ?? ""),
        h("td", { class: "num" }, e.price === undefined ? "–" : fmtPrice(e.price, scale(e.symbol))),
        h("td", {}, result(e)),
        h("td", { class: "num muted", title: e.text }, `j-${e.id.toString(16).padStart(3, "0")}`),
      ),
    );
    this.panel.body.replaceChildren(
      h(
        "table",
        { class: "positions-table pf-journal-table" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            ...cols.map((c) => h("th", { scope: "col" }, t(`portfolio.journal.col.${c}`))),
          ),
        ),
        h("tbody", {}, ...trs),
      ),
    );
  }
}

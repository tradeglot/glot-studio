// Morning report card, top of the
// Assistant's right column: total equity, today's P/L, open orders, loss left today, and a
// paragraph built from data by `trader/report.ts` (no model). Watchlist prices come from a few
// short-lived feeds that stop once each symbol has its bars.
import { t, type MessageKey } from "../../i18n";
import { WatchFeeds } from "../../run/watch-feeds";
import { fmtMoney, throttle } from "../../trader/paper-math";
import { paperSymbol, type PaperSession } from "../../trader/paper-session";
import { reportParts, reportTiles, reportTime, type ReportInput } from "../../trader/report";
import { changeOf, loadList } from "../watchlist-model";
import { h } from "../dom";

/** At most this many watchlist symbols are priced for the paragraph. */
const MOVERS = 5;

function tile(label: string, id: string): [HTMLElement, HTMLElement] {
  const value = h("strong", { class: "report-value", "data-tile": id });
  return [
    h("div", { class: "report-tile" }, h("span", { class: "report-label muted" }, label), value),
    value,
  ];
}

export function reportCard(session: PaperSession): HTMLElement {
  const watch = (loadList() ?? []).slice(0, MOVERS);
  const feeds = new WatchFeeds();
  const title = h("h3", { class: "assistant-card-title", id: "assistant-report-title" });
  const [equityTile, equity] = tile(t("trader.report.equity"), "equity");
  const [pnlTile, pnl] = tile(t("trader.report.pnl"), "pnl");
  const [openTile, open] = tile(t("trader.report.open"), "open");
  const [lossTile, loss] = tile(t("trader.report.lossLeft"), "loss");
  const text = h("p", { class: "report-text" });

  /** Change today per watchlist value, kept after its feed stops. */
  const changes = new Map<string, number>();
  const movers = (): ReportInput["movers"] =>
    watch.flatMap((v) => {
      const pct = changes.get(v);
      const symbol = paperSymbol(v);
      return pct !== undefined && symbol ? [{ symbol, pct }] : [];
    });

  const paint = () => {
    const a = session.account;
    const st = a.state();
    const input: ReportInput = {
      equity: a.equity(),
      dayStartEquity: a.dayStartEquity(),
      openOrders: st.positions.length + st.pending.length,
      dailyLossPct: a.rules.dailyLossPct,
      movers: movers(),
      partnerBuys: null,
      now: Date.now(),
    };
    const tiles = reportTiles(input);
    const time = reportTime(new Date());
    title.textContent = t("trader.report.title", { time: time ?? t("trader.report.today") });
    equity.textContent = fmtMoney(tiles.equity);
    pnl.textContent = fmtMoney(tiles.todayPnl, true);
    pnl.dataset.dir = tiles.todayPnl > 0 ? "up" : tiles.todayPnl < 0 ? "down" : "flat";
    open.textContent = String(tiles.openOrders);
    loss.textContent = fmtMoney(tiles.lossLeft);
    text.textContent = reportParts(input)
      .map((p) => t(p.key as MessageKey, p.vars))
      .join(" ");
  };
  const later = throttle(paint, 1000);
  session.subscribe(later);
  feeds.onUpdate = (v) => {
    const c = changeOf(feeds.bars(v), Date.now());
    if (c?.pct != null) changes.set(v, c.pct);
    later();
    if (watch.every((v) => feeds.bars(v).length)) feeds.stopAll();
  };
  feeds.sync(watch);
  setTimeout(() => feeds.stopAll(), 20_000);
  paint();
  return h(
    "section",
    { class: "assistant-card report-card", "aria-labelledby": "assistant-report-title" },
    h("div", { class: "assistant-card-head" }, title),
    h("div", { class: "report-tiles" }, equityTile, pnlTile, openTile, lossTile),
    text,
    h("p", { class: "report-note muted" }, t("trader.report.paper")),
  );
}

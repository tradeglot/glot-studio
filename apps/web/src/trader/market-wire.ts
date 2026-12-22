// Market table and partner scores: one `ScoreFeed` over the K1 hub bridge for the watchlist column and the
// market table. Open chart and Set alert go to the chart and the alert form; Fill ticket fills the
// paper ticket with the suggestion sized by the money rules, and the person still holds to send.
// Mounts the watchlist too (`ui/watchlist.ts`), so `main.ts` gets it from here. Nothing here
// sends an order anywhere.
import type { Workspace } from "../workspace/workspace";
import type { ChartPanel } from "../ui/chart-panel";
import type { Layout } from "../ui/layout";
import { SuggestionDetail, type Pick } from "../ui/market/detail";
import { MarketTable } from "../ui/market/table";
import { mountWatchScores } from "../ui/market/watch-scores";
import { symbolEntries } from "../ui/trader-bar";
import { mountWatchlist, type Watchlist } from "../ui/watchlist";
import { WATCH_LIMIT } from "../ui/watchlist-model";
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { liveChoices } from "./inbox-wire";
import { safeStorage } from "./portfolio-wire";
import { WatchSync } from "./watch-sync";
import type { Trader } from "./mount";
import { paperSymbol } from "./paper-session";
import { ScoreFeed } from "./score-feed";

export interface MarketWiring {
  feed: ScoreFeed;
  table: MarketTable;
  watchlist: Watchlist;
}

/** Signed in: the same watch list on the phone app and here. */
async function shareWatchlist(list: Watchlist, ready: Promise<void>): Promise<void> {
  const me = await loadAccount().catch(() => null);
  if (!me?.user) return;
  await ready;
  const sync = new WatchSync(list, accountApi, liveChoices, safeStorage(), WATCH_LIMIT);
  window.addEventListener("focus", () => void sync.sync());
  await sync.start();
}

const traderRole = () => document.body.dataset.role === "trader";

export function wireMarket(w: {
  layout: Layout;
  trader: Trader;
  chart: ChartPanel;
  ws: Workspace;
}): MarketWiring {
  const { trader, chart } = w;
  const watchlist = mountWatchlist(w.layout.chart, chart, w.ws);
  const { session, rail } = trader;
  const live = () => symbolEntries(w.ws).filter((e) => e.kind === "live");
  const symbols = () => [...new Set(live().flatMap((e) => paperSymbol(e.value) ?? []))];
  const feed = new ScoreFeed(symbols);
  const quote = (symbol: string) => session.account.quote(symbol)?.last ?? null;

  const show = (value: string) => {
    table.close();
    rail.show("market");
    if (value !== chart.pick.data) chart.selectData(value);
  };
  const fill: ConstructorParameters<typeof SuggestionDetail>[1]["fill"] = (p, draft) => {
    show(p.value);
    void session.whenQuoted(p.symbol).then(() =>
      trader.ticket.fill(
        {
          side: draft.side,
          type: draft.type,
          lots: draft.lots,
          price: draft.price ?? null,
          sl: draft.sl ?? null,
          tp: draft.tp ?? null,
          source: "partner",
        },
        session.scale(p.symbol),
      ),
    );
  };
  const detail = new SuggestionDetail(session, {
    openChart: (p: Pick) => show(p.value),
    setAlert: (p: Pick) => {
      table.close();
      trader.inbox.newAlert(p.value);
    },
    fill,
  });
  const table = new MarketTable({
    feed,
    detail,
    entries: live,
    watching: () => watchlist.values,
    alertValues: () => trader.inbox.alerts.values(),
    toggleWatch: (v) =>
      void (watchlist.values.includes(v) ? watchlist.remove(v, false) : watchlist.add(v, false)),
    quote,
    onClose: () => {
      table.close();
      watchlist.el.querySelector<HTMLElement>(".watch-expand")?.focus();
    },
  });
  w.layout.workbench.append(table.el);

  const paint = mountWatchScores(
    watchlist,
    feed,
    (value, symbol) => watchlist.last(value) ?? quote(symbol),
    () => table.open(),
  );
  watchlist.onRender = () => {
    paint();
    table.render();
  };
  trader.inbox.alerts.subscribe(() => table.render());

  void chart.marketsReady.then(() => feed.start(traderRole));
  void shareWatchlist(watchlist, chart.marketsReady);
  new MutationObserver(() => {
    if (traderRole() && feed.status === "loading") void feed.refresh();
    if (!traderRole()) table.close();
  }).observe(document.body, { attributes: true, attributeFilter: ["data-role"] });
  return { feed, table, watchlist };
}

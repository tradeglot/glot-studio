// Market table and partner scores: one `ScoreFeed` over the K1 hub bridge for the watchlist column and the
// market table. Open chart and Set alert go to the chart and the alert form; Fill ticket fills the
// paper ticket with the suggestion sized by the money rules, and the person still holds to send.
// Fills the Markets section: the table and the economic calendar as its tabs.
// Mounts the watchlist too (`ui/watchlist.ts`), so `main.ts` gets it from here. Nothing here
// sends an order anywhere.
import type { Workspace } from "../workspace/workspace";
import type { ChartPanel } from "../ui/chart-panel";
import type { Layout } from "../ui/layout";
import { SuggestionDetail, type Pick } from "../ui/market/detail";
import { MarketTable } from "../ui/market/table";
import { mountWatchScores } from "../ui/market/watch-scores";
import { mountSectionTabs, type SectionTabs } from "../ui/section-tabs";
import { symbolEntries } from "../ui/trader-bar";
import { provideSection } from "../ui/trader-sections";
import { mountWatchlist, type Watchlist } from "../ui/watchlist";
import { WATCH_LIMIT } from "../ui/watchlist-model";
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { t } from "../i18n";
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

type ScanTab = "prices" | "calendar";

/**
 * The Markets section: the table and the calendar run only while their tab is on screen. Returns
 * what opens a tab from the Trade section.
 */
function wireScan(trader: Trader, table: MarketTable): (tab: ScanTab) => void {
  const { rail, calendar } = trader;
  let tabs: SectionTabs<ScanTab> | null = null;
  const run = (tab: ScanTab | null) => {
    if (tab === "prices") table.open();
    else table.close();
    if (tab === "calendar") calendar.open();
    else calendar.close();
  };
  provideSection("scan", (host) => {
    tabs = mountSectionTabs<ScanTab>(
      host,
      "scan",
      t("trader.section.scan"),
      [
        { id: "prices", label: t("market.title"), body: table.el },
        { id: "calendar", label: t("calendar.title"), body: calendar.el },
      ],
      (tab) => rail.current === "scan" && run(tab),
    );
  });
  rail.onShow((id) => run(id === "scan" && tabs ? tabs.current : null));
  if (rail.current === "scan" && traderRole()) run(tabs!.current);
  const open = (tab: ScanTab) => {
    rail.show("scan");
    tabs?.show(tab);
    (tab === "prices" ? table : calendar).focus();
  };
  calendar.onOpen = () => open("calendar");
  calendar.onClose = () => {
    rail.show("market");
    calendar.opener.focus();
  };
  return open;
}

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
    setAlert: (p: Pick) => trader.inbox.newAlert(p.value),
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
      rail.show("market");
      watchlist.el.querySelector<HTMLElement>(".watch-expand")?.focus();
    },
  });
  const openScan = wireScan(trader, table);

  const paint = mountWatchScores(
    watchlist,
    feed,
    (value, symbol) => watchlist.last(value) ?? quote(symbol),
    () => openScan("prices"),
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

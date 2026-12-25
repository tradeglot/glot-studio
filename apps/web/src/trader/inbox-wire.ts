// Wires the inbox, the bell, price alerts and the morning report (slice S6: C03, C10, C12, C13).
// Producers: the paper journal (blocks, fills, closes, stop and target hits), price alerts on the
// session's quotes, and, when signed in, TradeGlot ID's connection list, automation switch and
// A2 proposals (`ProposalFeed`, polled every 30 s; their cards sit at the top of the Inbox).
// The inbox and the price alerts are the Alerts section; the compact inbox card and the report sit
// in the Assistant section. Nothing here places an order.
import { loadTraderPrefs } from "./trader-prefs";
import type { PriceLine } from "@glot-studio/chart";
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { t } from "../i18n";
import { LIVE_PREFIX, directMarkets, referenceMarkets, sourceName } from "../run/live";
import { AlertsTab } from "../ui/alerts-tab";
import { InboxView, inboxCard, type ActOn } from "../ui/assistant/inbox";
import { reportCard } from "../ui/assistant/report";
import type { AssistantExtras } from "../ui/assistant/section";
import type { ChartPanel } from "../ui/chart-panel";
import { notify } from "../ui/notify";
import { mountSectionTabs } from "../ui/section-tabs";
import { toast } from "../ui/toast";
import { PushSwitch } from "../ui/push-switch";
import { mountBell } from "../ui/trader-bell";
import type { TraderRail } from "../ui/trader-rail";
import { provideSection } from "../ui/trader-sections";
import { AlertBook, type PriceAlert } from "./alerts";
import type { ExtraLines } from "./chart-lines";
import { Inbox, automationStopped, connectionProblems } from "./inbox";
import { fmtPrice, paperSymbolOf } from "./paper-math";
import { paperSymbol, type PaperSession } from "./paper-session";
import { browserPushEnv, pushOn } from "./push";
import { ProposalFeed } from "./proposal-feed";
import { ServerAlerts } from "./server-alerts";
import { ProposalCards } from "../ui/auto/proposal-cards";

/** How often the account's connection list and automation switch are read again. */
const POLL_MS = 5 * 60_000;

function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export interface InboxWiring {
  inbox: Inbox;
  alerts: AlertBook;
  /** A2 proposals waiting for the person, shared with the Automation section. */
  proposals: ProposalFeed;
  extras: AssistantExtras;
  lines: ExtraLines;
  /** The command box's alert action: the alert form on the chart's symbol (Trader role). */
  newAlert: (value: string | null) => void;
}

export function liveChoices(): { value: string; symbol: string; label: string }[] {
  const all = [...referenceMarkets, ...directMarkets()];
  const count = new Map<string, number>();
  for (const m of all)
    count.set(paperSymbolOf(m.query), (count.get(paperSymbolOf(m.query)) ?? 0) + 1);
  return all.map((m) => {
    const symbol = paperSymbolOf(m.query, m.source);
    const pair = paperSymbolOf(m.query);
    const label = (count.get(pair) ?? 0) > 1 ? `${pair} · ${sourceName(m.source)}` : pair;
    return { value: LIVE_PREFIX + m.id, symbol, label };
  });
}

async function readAccount(inbox: Inbox): Promise<void> {
  const now = Date.now();
  const [conns, auto] = await Promise.allSettled([
    accountApi("account/connections"),
    accountApi("account/automation"),
  ]);
  if (conns.status === "fulfilled")
    for (const n of connectionProblems(conns.value, now)) inbox.add(n);
  if (auto.status === "fulfilled") {
    const n = automationStopped(auto.value, now);
    if (n) inbox.add(n);
  }
}

export function wireInbox(w: {
  rail: TraderRail;
  session: PaperSession;
  chart: ChartPanel;
  bellHost: HTMLElement;
}): InboxWiring {
  const inbox = new Inbox(browserStorage());
  const alerts = new AlertBook(browserStorage());
  const quotes = new Map<string, number>();
  const scaleOf = (value: string) => w.session.scale(paperSymbol(value) ?? "");
  let formValue: string | null = null;

  const openTab = (tab: "inbox" | "alerts") => {
    const want = tab === "inbox" ? "#trade/inbox" : `#trade/inbox/${tab}`;
    if (location.hash !== want) location.hash = want;
    w.rail.show("inbox");
  };
  const act: ActOn = (a) => {
    if (a.kind === "chart") {
      if (a.value !== w.chart.pick.data) w.chart.selectData(a.value);
      w.rail.show("market");
    } else if (a.kind === "guide") w.rail.show("account");
    else w.rail.show(a.to);
  };

  const watchValues = () =>
    w.session.watch([...alerts.values(), ...(formValue ? [formValue] : [])]);
  const pushEnv = browserPushEnv();
  const pushSwitch = new PushSwitch(pushEnv);
  const alertsTab = new AlertsTab({
    extra: pushSwitch.el,
    book: alerts,
    markets: liveChoices,
    current: (v) => quotes.get(v) ?? null,
    scale: scaleOf,
    watching: (v) => {
      formValue = v;
      watchValues();
    },
  });
  alerts.subscribe(watchValues);
  void w.chart.marketsReady.then(() => alertsTab.refreshMarkets());
  w.session.onQuote((value, last) => {
    quotes.set(value, last);
    alerts.onQuote(value, last);
    if (value === alertsTab.value) alertsTab.quote();
  });
  alerts.onHit((a: PriceAlert) => {
    const shown = fmtPrice(a.price, scaleOf(a.value));
    const vars = { symbol: a.symbol, price: shown };
    toast(t("trader.alerts.toast", { ...vars, dir: t(`trader.alerts.dir.${a.dir}`) }));
    inbox.add({
      at: a.hit ?? Date.now(),
      kind: "alert",
      key: a.dir === "above" ? "trader.inbox.text.alertAbove" : "trader.inbox.text.alertBelow",
      vars: a.note ? { ...vars, price: `${shown} (${a.note})` } : vars,
      action: { kind: "chart", value: a.value },
    });
    if (!loadTraderPrefs().notify.alerts) return;
    // The server copy notifies by push: the page shows the toast only.
    if (a.serverId && pushOn(pushEnv.storage)) return;
    notify(
      t("trader.alerts.title"),
      t("trader.alerts.toast", { ...vars, dir: t(`trader.alerts.dir.${a.dir}`) }),
    );
  });
  watchValues();

  const syncJournal = () => inbox.syncJournal(w.session.account.journal());
  w.session.account.subscribe(syncJournal);
  syncJournal();

  void loadAccount()
    .then((me) => {
      if (!me.user) return;
      const valueOf = (symbol: string) =>
        liveChoices().find((m) => m.symbol === symbol)?.value ?? null;
      const mirror = new ServerAlerts(alerts, accountApi, scaleOf, valueOf);
      void w.chart.marketsReady.then(() => mirror.start());
      window.addEventListener("focus", () => void mirror.pull());
      void pushSwitch.show();
      void readAccount(inbox);
      setInterval(() => void readAccount(inbox), POLL_MS);
    })
    .catch(() => undefined);

  mountBell(w.bellHost, inbox, () => openTab("inbox"));
  const proposals = new ProposalFeed(inbox);
  proposals.start();
  const inboxView = new InboxView(inbox, act, new ProposalCards(proposals, "inbox-proposals").el);

  provideSection("inbox", (host) => {
    mountSectionTabs(host, "inbox", t("trader.section.inbox"), [
      { id: "inbox", label: t("assistant.tab.inbox"), body: inboxView.el },
      { id: "alerts", label: t("assistant.tab.alerts"), body: alertsTab.el },
    ]);
  });

  const lines: ExtraLines = {
    lines: (): PriceLine[] => {
      const value = w.chart.pick.data;
      if (!value) return [];
      const scale = scaleOf(value);
      return alerts.activeFor(value).map((a) => ({
        id: `alert:${a.id}`,
        price: a.price,
        kind: "alert",
        label: t("trader.alerts.line", { price: fmtPrice(a.price, scale) }),
      }));
    },
    subscribe: (fn) => void alerts.subscribe(fn),
  };

  return {
    inbox,
    alerts,
    proposals,
    lines,
    extras: {
      inboxCard: inboxCard(inbox, act, () => openTab("inbox")),
      report: () => reportCard(w.session),
    },
    newAlert: (value) => {
      openTab("alerts");
      alertsTab.prefill(value);
    },
  };
}

// The person's own accounts on the trading desk: the picker in the top bar, and the views that take the
// place of the paper ticket, order panel and portfolio while one of them is in use. Accounts are read
// when the desk opens, when the window comes back and when one was added or removed.
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { t } from "../i18n";
import { liveMarket, sourceName } from "../run/live";
import type { ChartPanel } from "../ui/chart-panel";
import { OwnPositions } from "../ui/own/own-positions";
import { OwnTicket } from "../ui/own/own-ticket";
import { swap } from "../ui/own/swap";
import type { PositionsPanel } from "../ui/positions/positions-panel";
import type { Ticket } from "../ui/ticket/ticket";
import { toast } from "../ui/toast";
import type { TraderRail } from "../ui/trader-rail";
import { ID_ORIGIN, countryLevels } from "./account-data";
import { ActiveAccount } from "./active-account";
import { titleOf, type OwnAccount } from "./own-accounts";
import type { PaperSession } from "./paper-session";
import { realOrdersIn } from "./pass-accounts";
import { safeStorage } from "./portfolio-wire";
import { countryOf } from "./venues";

const RELOAD_MS = 60_000;

export interface OwnWiring {
  store: ActiveAccount;
  origin: () => string;
  /** Uses this account (null: paper) and shows the desk. */
  use: (key: string | null) => Promise<void>;
  /** The ticket of the own account in use, ready for this side; false on paper. */
  side: (side: "BUY" | "SELL") => boolean;
  /** Reads the list again after an account was added or removed. */
  reload: () => Promise<void>;
}

export function ownStore(): ActiveAccount {
  return new ActiveAccount({
    api: accountApi,
    signedIn: () => loadAccount().then((a) => a.user !== null),
    storage: safeStorage(),
    visible: () => !document.hidden,
  });
}

const chosen = (a: OwnAccount | null) =>
  toast(a ? t("own.now", { name: titleOf(a) }) : t("own.nowPaper"));

export function wireOwn(w: {
  store: ActiveAccount;
  rail: TraderRail;
  session: PaperSession;
  chart: ChartPanel;
  ticket: Ticket;
  positions: PositionsPanel;
}): OwnWiring {
  const { store, session, ticket } = w;
  let origin = ID_ORIGIN;
  let realOrders: boolean | null = null;
  let asked = false;

  /** Whether real orders are on in the person's country, once there is a real account to ask for. */
  const readCountry = async () => {
    if (asked || !store.accounts.some((a) => a.money === "real")) return;
    asked = true;
    const me = await loadAccount();
    origin = me.signInOrigin ?? ID_ORIGIN;
    const country = countryOf(await accountApi("account/profile").catch(() => null));
    const levels = await countryLevels(country, origin);
    realOrders = levels ? realOrdersIn(levels) : null;
    own.paint();
  };

  const own = new OwnTicket({
    store,
    chart: () => {
      const symbol = session.ticketSymbol;
      const value = w.chart.pick.data;
      const m = value ? liveMarket(value) : undefined;
      return {
        symbol,
        last: symbol ? (session.account.quote(symbol)?.last ?? null) : null,
        source: m ? sourceName(m.source) : "TradeGlot",
      };
    },
    id: () => ({ origin, realOrders }),
    maxRiskPct: () => session.account.rules.maxRiskPct,
    pickAccount: () => w.rail.chip.open(),
  });
  ticket.divert = (c) => {
    if (!store.current) return false;
    own.fill(c);
    return true;
  };
  const positions = new OwnPositions(store, () => origin);

  let last: string | null = session.ticketSymbol;
  session.subscribe(() => {
    if (store.current && session.ticketSymbol !== last) {
      last = session.ticketSymbol;
      own.follow();
    }
  });
  let was: string | null = null;
  store.subscribe(() => {
    const key = store.current?.key ?? null;
    // Styles hide the paper parts beside the own ones (`styles/own.css`).
    swap(ticket.el, own.el, store);
    swap(w.positions.el, positions.el, store);
    if (key === was) return;
    was = key;
    last = session.ticketSymbol;
    if (key) own.follow();
    void readCountry();
  });

  let readAt = 0;
  const reload = async () => {
    readAt = Date.now();
    await store.reload();
    void readCountry();
  };
  window.addEventListener("focus", () => {
    if (Date.now() - readAt > RELOAD_MS) void reload();
  });
  void reload();
  w.rail.chip.use(store, chosen);
  return {
    store,
    origin: () => origin,
    reload,
    side: (side) => {
      if (!store.current) return false;
      own.follow();
      own.focusSide(side);
      return true;
    },
    use: async (key) => {
      if (key && !store.accounts.some((a) => a.key === key)) await reload();
      if ((store.current?.key ?? null) !== key) {
        store.choose(key);
        chosen(store.current);
      }
      w.rail.show("market");
    },
  };
}

// Portfolio wiring: the
// paper account synced with TradeGlot ID when signed in (`paper-sync.ts`), and the Portfolio
// section's views. Signed out, everything stays in this browser and nothing asks the network.
import type { Rules } from "@glot-studio/paper";
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { JournalView } from "../ui/portfolio/journal";
import { OwnPortfolio } from "../ui/own/own-portfolio";
import { swap } from "../ui/own/swap";
import { OrdersView } from "../ui/portfolio/orders";
import { OverviewView, type Venue } from "../ui/portfolio/overview";
import { RulesPanel } from "../ui/portfolio/rules";
import { mountPortfolio, type PortfolioSection } from "../ui/portfolio/section";
import { provideSection } from "../ui/trader-sections";
import type { TraderRail } from "../ui/trader-rail";
import type { OwnWiring } from "./own-wire";
import { throttle } from "./paper-math";
import { PaperSync, entriesFromId } from "./paper-sync";
import type { PaperSession } from "./paper-session";

async function venuesFromId(): Promise<Venue[]> {
  try {
    const r = await accountApi<{ venues?: { name?: unknown; connected?: unknown }[] }>(
      "account/connections",
    );
    return (r.venues ?? [])
      .filter((v) => v.connected === true && typeof v.name === "string")
      .map((v) => ({ name: v.name as string }));
  } catch {
    return [];
  }
}

export interface PortfolioWiring {
  sync: PaperSync;
}

export function wirePortfolio(deps: {
  rail: TraderRail;
  session: PaperSession;
  own: OwnWiring;
  pick: (symbol: string) => void;
}): PortfolioWiring {
  const { session, rail, own } = deps;
  const signedIn = loadAccount().then((a) => a.user !== null);
  const sync = new PaperSync(session.account, {
    api: (path, init) => accountApi(path, init),
    signedIn: () => signedIn,
    storage: safeStorage(),
    onFocus: (fn) => {
      window.addEventListener("focus", fn);
      document.addEventListener("visibilitychange", () => document.hidden || fn());
    },
    keepRules: () => session.rulesFrom === "account",
  });
  void sync.start();

  let section: PortfolioSection | null = null;
  let rules: RulesPanel | null = null;
  let lastRules = JSON.stringify(session.account.rules);
  const draw = throttle(() => {
    const now = JSON.stringify(session.account.rules);
    if (now !== lastRules) {
      lastRules = now;
      rules?.reset();
    }
    if (rail.current === "portfolio") section?.render();
  }, 250);
  session.subscribe(draw);
  let ownView: OwnPortfolio | null = null;
  rail.onShow((id) => {
    if (id !== "portfolio") return;
    section?.render();
    ownView?.render();
  });

  provideSection("portfolio", (host) => {
    const overview = new OverviewView(session, deps.pick, {
      store: own.store,
      use: (key) => void own.use(key),
    });
    const orders = new OrdersView(session, deps.pick);
    const journal = new JournalView(session);
    rules = new RulesPanel({
      session,
      signedIn,
      save: (r: Rules) => accountApi("account/money-rules", { method: "PUT", body: r }),
    });
    section = mountPortfolio(host, { overview, orders, journal, rules }, sync);
    ownView = new OwnPortfolio(own.store, own.origin, () => rail.current === "portfolio");
    const { el } = ownView;
    const mark = () => swap(host, el, own.store);
    own.store.subscribe(mark);
    mark();
    void signedIn.then(async (on) => {
      if (!on) return;
      overview.setVenues(await venuesFromId());
      try {
        journal.setExtra(entriesFromId(await accountApi("account/paper/journal?limit=200")));
      } catch {
        // ID unreachable: this browser's journal is shown alone
      }
    });
  });
  return { sync };
}

export function safeStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

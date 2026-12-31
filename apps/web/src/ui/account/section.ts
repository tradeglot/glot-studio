// Account section of the Trader rail: the Account tab (TradeGlot ID card, connections, sharing with the partner, money rules and
// dictionary cards), Add connection (`#trade/account/connect`) and Settings
// (`#trade/account/settings`). Nothing here places an order; a real one is signed on TradeGlot ID.
import { t } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { PASS_VENUE } from "../../trader/pass-accounts";
import type { PaperSession } from "../../trader/paper-session";
import { h } from "../dom";
import { nodeCard } from "../node/account-card";
import { ConnectView } from "./connect";
import { connectionsCard, sharingCard } from "./connections";
import { dictionaryCard, idCard, rulesCard } from "./id-card";
import { settingsView } from "./settings";

export type AccountView = "account" | "connect" | "settings";
const TABS = ["account", "settings"] as const;

/** Add connection with the "ID and pass" form open (linked from the account menu). */
export const PASS_HASH = "#trade/account/pass";
/** The same for the MT5 sign-in form. */
export const MT5_HASH = "#trade/account/mt5login";
const PICKS: Record<string, string> = { [PASS_HASH]: PASS_VENUE, [MT5_HASH]: "mt5login" };
const pickFromHash = (): string | undefined => PICKS[location.hash];

/** The view named by `#trade/account/<view>`, `account` for `#trade/account`, else null. */
export function accountViewFromHash(hash: string): AccountView | null {
  if (hash === "#trade/account") return "account";
  if (hash in PICKS) return "connect";
  const m = /^#trade\/account\/([a-z]+)$/.exec(hash);
  return m && ["account", "connect", "settings"].includes(m[1]!) ? (m[1] as AccountView) : null;
}

export interface AccountSection {
  setData(d: AccountData): void;
  show(view: AccountView, pick?: string): void;
}

function tabButtons(show: (id: (typeof TABS)[number]) => void): HTMLButtonElement[] {
  return TABS.map((id) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `account-tab-${id}`,
        class: "pf-tab",
        "data-tab": id,
        "aria-controls": `account-pane-${id}`,
        onclick: () => show(id),
      },
      t(`acct.tab.${id}`),
    ),
  );
}

function tabPanel(id: string, ...children: HTMLElement[]): HTMLElement {
  return h(
    "div",
    {
      role: "tabpanel",
      id: `account-pane-${id}`,
      class: "pf-pane",
      "aria-labelledby": `account-tab-${id}`,
    },
    ...children,
  );
}

export function mountAccountSection(
  host: HTMLElement,
  deps: { session: PaperSession; reload: () => void; use: (key: string) => void },
): AccountSection {
  let data: AccountData | null = null;
  let current: AccountView = "account";
  const connect = new ConnectView({ back: () => show("account"), reload: deps.reload });
  const main = h("div", { class: "ac-main" });
  const settings = h("div", { class: "ac-settings-pane" });
  const panes = { account: main, connect: connect.el, settings };
  const tabs = tabButtons((id) => show(id));
  const tablist = h(
    "div",
    { class: "pf-tabs", role: "tablist", "aria-label": t("trader.section.account") },
    ...tabs,
  );
  tablist.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    show(current === "settings" ? "account" : "settings");
    tabs.find((b) => b.dataset.tab === current)?.focus();
  });
  const accountPane = tabPanel("account", main, connect.el);
  const settingsPane = tabPanel("settings", settings);

  function drawMain(): void {
    const add = (id?: string) => show("connect", id);
    main.replaceChildren(
      h(
        "div",
        { class: "ac-col" },
        idCard(data),
        connectionsCard({ ...deps, data, add }),
        data?.signedIn ? sharingCard(data) : null,
      ),
      h(
        "div",
        { class: "ac-col ac-side" },
        nodeCard(data),
        rulesCard(deps.session.account.rules),
        dictionaryCard(),
      ),
    );
    settings.replaceChildren(settingsView(data?.signedIn === true));
  }

  function show(view: AccountView, pick?: string): void {
    // Until the account is read, an address that names Add connection is kept, not rewritten.
    const waiting = view === "connect" && data === null;
    if (view === "connect" && !data?.signedIn) view = "account";
    current = view;
    const tab = view === "settings" ? "settings" : "account";
    tabs.forEach((b) => {
      const on = b.dataset.tab === tab;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    accountPane.hidden = tab !== "account";
    settingsPane.hidden = tab !== "settings";
    for (const [id, el] of Object.entries(panes)) if (id !== "settings") el.hidden = id !== view;
    if (view === "connect" && pick !== undefined) connect.pick(pick);
    if (view === "account") drawMain();
    if (!waiting && location.hash.startsWith("#trade/account")) {
      const want = view === "account" ? "#trade/account" : `#trade/account/${view}`;
      if (location.hash !== want) history.replaceState(history.state, "", want);
    }
  }

  host.classList.add("ac-section");
  host.append(
    h(
      "div",
      { class: "pf-head" },
      h("h2", { class: "pf-title" }, t("trader.section.account")),
      tablist,
    ),
    accountPane,
    settingsPane,
  );
  drawMain();
  show(accountViewFromHash(location.hash) ?? "account");
  window.addEventListener("hashchange", () => {
    const v = accountViewFromHash(location.hash);
    if (v) show(v, pickFromHash());
  });
  return {
    setData(d) {
      data = d;
      connect.setData(d);
      drawMain();
      show(accountViewFromHash(location.hash) ?? current, pickFromHash());
    },
    show,
  };
}

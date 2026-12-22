// Portfolio section of the Trader rail: Overview, Orders, and Journal with money rules. `#trade/portfolio/<tab>` opens a
// tab. The head says where the paper account is kept (this browser, or TradeGlot ID and when it
// last synced); the foot carries the risk sentence on every tab.
import { t } from "../../i18n";
import type { PaperSync } from "../../trader/paper-sync";
import { h } from "../dom";
import type { JournalView } from "./journal";
import type { OrdersView } from "./orders";
import type { OverviewView } from "./overview";
import type { RulesPanel } from "./rules";

export type PortfolioTab = "overview" | "orders" | "journal";
const TABS: readonly PortfolioTab[] = ["overview", "orders", "journal"];

/** The tab named by `#trade/portfolio/<tab>`, or null. */
export function portfolioTabFromHash(hash: string): PortfolioTab | null {
  const m = /^#trade\/portfolio\/([a-z]+)$/.exec(hash);
  return m && (TABS as readonly string[]).includes(m[1]!) ? (m[1] as PortfolioTab) : null;
}

export interface PortfolioViews {
  overview: OverviewView;
  orders: OrdersView;
  journal: JournalView;
  rules: RulesPanel;
}

export interface PortfolioSection {
  show(tab: PortfolioTab): void;
  /** Draws the shown tab again (the caller throttles). */
  render(): void;
}

function syncLine(sync: PaperSync): HTMLElement {
  const el = h("p", { class: "pf-sync muted", role: "status" });
  const paint = () => {
    el.dataset.status = sync.status;
    const time = sync.at === null ? "" : new Date(sync.at).toISOString().slice(11, 16);
    el.textContent = t(`portfolio.sync.${sync.status}`, { time });
  };
  sync.subscribe(paint);
  paint();
  return el;
}

export function mountPortfolio(
  host: HTMLElement,
  views: PortfolioViews,
  sync: PaperSync,
): PortfolioSection {
  let current: PortfolioTab = "overview";
  const tabs = TABS.map((id) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `portfolio-tab-${id}`,
        class: "pf-tab",
        "data-tab": id,
        "aria-controls": `portfolio-pane-${id}`,
        onclick: () => show(id),
      },
      t(`portfolio.tab.${id}`),
    ),
  );
  const bodies: Record<PortfolioTab, HTMLElement> = {
    overview: views.overview.el,
    orders: views.orders.el,
    journal: h("div", { class: "pf-journal-page" }, views.journal.el, views.rules.el),
  };
  const panes = TABS.map((id) =>
    h(
      "div",
      {
        role: "tabpanel",
        id: `portfolio-pane-${id}`,
        class: "pf-pane",
        "aria-labelledby": `portfolio-tab-${id}`,
      },
      bodies[id],
    ),
  );
  const tablist = h(
    "div",
    { class: "pf-tabs", role: "tablist", "aria-label": t("trader.section.portfolio") },
    ...tabs,
  );
  tablist.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = TABS.indexOf(current) + (e.key === "ArrowRight" ? 1 : TABS.length - 1);
    show(TABS[i % TABS.length]!);
    tabs[TABS.indexOf(current)]!.focus();
  });
  function render(): void {
    if (current === "overview") views.overview.render();
    else if (current === "orders") views.orders.render();
    else views.journal.render();
  }
  function show(id: PortfolioTab): void {
    current = id;
    tabs.forEach((b, i) => {
      const on = b.dataset.tab === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      panes[i]!.hidden = !on;
    });
    if (location.hash.startsWith("#trade/portfolio")) {
      const want = id === "overview" ? "#trade/portfolio" : `#trade/portfolio/${id}`;
      if (location.hash !== want) history.replaceState(history.state, "", want);
    }
    render();
  }
  host.classList.add("pf-section");
  host.append(
    h(
      "div",
      { class: "pf-head" },
      h("h2", { class: "pf-title" }, t("trader.section.portfolio")),
      tablist,
      syncLine(sync),
    ),
    ...panes,
    h("p", { class: "pf-risk muted" }, t("portfolio.risk")),
  );
  show(portfolioTabFromHash(location.hash) ?? "overview");
  window.addEventListener("hashchange", () => {
    const tab = portfolioTabFromHash(location.hash);
    if (tab) show(tab);
  });
  return { show, render };
}

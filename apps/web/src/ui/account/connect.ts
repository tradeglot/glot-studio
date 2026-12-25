// Add a connection (C23, DT12): search box and a grid of venue and partner cards on the left, the
// selected entry on the right (`venue-form.ts`). The catalog is the static list in
// `trader/venues.ts` plus any venue TradeGlot ID lists that the list does not know yet.
import { t, type MessageKey } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { catalogWith, filterCatalog, howKey, type CatalogEntry } from "../../trader/venues";
import { h } from "../dom";
import { venuePanel } from "./venue-form";

/** Same width as the one-column rule in `account.css`. */
const ONE_COLUMN = "(max-width: 1100px)";

export interface ConnectDeps {
  back: () => void;
  reload: () => void;
}

export class ConnectView {
  readonly el: HTMLElement;
  private readonly grid = h("div", { class: "ac-grid", role: "list" });
  private readonly panel = h("section", {
    class: "pf-card ac-venue",
    "aria-labelledby": "ac-venue-title",
  });
  private readonly search: HTMLInputElement;
  private data: AccountData | null = null;
  private picked: string | null = null;

  constructor(private readonly deps: ConnectDeps) {
    this.search = h("input", {
      type: "search",
      class: "ac-input ac-search",
      placeholder: t("acct.add.search"),
      "aria-label": t("acct.add.search"),
    });
    this.search.addEventListener("input", () => this.drawGrid());
    this.el = h(
      "div",
      { class: "ac-connect" },
      h(
        "section",
        { class: "pf-card ac-catalog", "aria-labelledby": "ac-add-title" },
        h(
          "div",
          { class: "pf-card-head" },
          h("h3", { class: "pf-card-title", id: "ac-add-title" }, t("acct.add.title")),
          h(
            "button",
            { type: "button", class: "btn btn-ghost ac-back", onclick: () => deps.back() },
            t("acct.add.back"),
          ),
        ),
        h("div", { class: "pf-card-body" }, this.search, this.grid),
      ),
      this.panel,
    );
  }

  /** New account data: redraws the grid; the open form keeps what the person typed. */
  setData(d: AccountData): void {
    const first = this.data === null;
    this.data = d;
    this.drawGrid();
    if (first || !this.picked) this.drawPanel();
  }

  /** Picks an entry (or nothing) and draws its panel. */
  pick(id: string | null): void {
    this.picked = id;
    this.drawGrid();
    this.drawPanel();
  }

  /** A press on a card or Cancel: in one column the form is below the grid, so go to it. */
  private pickHere(id: string | null): void {
    this.pick(id);
    if (window.matchMedia(ONE_COLUMN).matches)
      (id ? this.panel : this.el).scrollIntoView({ block: "start" });
  }

  private entries(): CatalogEntry[] {
    // Signing in to MT5 is offered only while the service is switched on.
    const mt5 = this.data?.mt5.on === true;
    return catalogWith(this.data?.venues ?? []).filter((e) => e.how !== "login" || mt5);
  }

  private linked(e: CatalogEntry): boolean {
    const d = this.data;
    if (!d) return false;
    if (e.how === "webhook") return d.alerts;
    if (e.how === "ea") return d.terminals.length > 0;
    if (e.how === "login") return d.mt5.accounts.length > 0;
    if (e.how === "pass") return d.passAccounts.length > 0;
    return e.how === "partner"
      ? d.partners.includes(e.id)
      : d.venues.some((v) => v.id === e.id && v.connected);
  }

  private drawGrid(): void {
    const words = (e: CatalogEntry) => `${t(`acct.kind.${e.kind}` as MessageKey)} ${t(howKey(e))}`;
    const list = filterCatalog(this.entries(), this.search.value, words);
    this.grid.replaceChildren(
      ...list.map((e) =>
        h(
          "div",
          { role: "listitem" },
          h(
            "button",
            {
              type: "button",
              class: "ac-venue-card",
              "data-venue": e.id,
              "aria-pressed": String(e.id === this.picked),
              onclick: () => this.pickHere(e.id),
            },
            h("span", { class: "ac-venue-name" }, e.name),
            this.linked(e)
              ? h("span", { class: "ac-badge", "data-state": "linked" }, t("acct.add.linked"))
              : null,
            h("span", { class: "ac-venue-kind muted" }, t(`acct.kind.${e.kind}` as MessageKey)),
            h("span", { class: "ac-venue-how muted" }, t(howKey(e))),
          ),
        ),
      ),
    );
    if (!list.length) this.grid.append(h("p", { class: "muted" }, t("acct.add.none")));
  }

  private drawPanel(): void {
    const e = this.entries().find((x) => x.id === this.picked);
    const foot = h("p", { class: "pf-card-foot muted ac-foot" }, t("acct.add.foot"));
    if (!e || !this.data) {
      this.panel.replaceChildren(
        h(
          "div",
          { class: "pf-card-body" },
          h("p", { class: "muted", id: "ac-venue-title" }, t("acct.add.pick")),
        ),
        foot,
      );
      return;
    }
    this.panel.replaceChildren(
      ...venuePanel(e, {
        data: this.data,
        cancel: () => this.pickHere(null),
        saved: () => this.deps.reload(),
      }),
      foot,
    );
  }
}

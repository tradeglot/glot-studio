// "Your AI" (the Automation section of the Trader rail): TradeGlot's stop-all banner, orders waiting
// for a yes, the card that turns a bot on (first here while there is none), every paper bot with one
// switch, "Hold to turn off every bot" (pauses them; open positions stay open), one bot's view, the
// outside apps the person connected, and what happened. Bots run on TradeGlot's servers on the paper
// account only; nothing here can reach a venue or broker.
import { t } from "../../i18n";
import type {
  Automation,
  FormValues,
  JournalRow,
  Mandate,
  ServerSession,
} from "../../trader/auto-sessions";
import type { Funds } from "../../trader/bot-start";
import type { ConnectedApp } from "../../trader/connected-apps";
import { DEFAULT_CAPS, spareLimits, type Caps } from "../../trader/mandates";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import { activeBots, appsCard, botList, spareCard, stoppedList, type ListDeps } from "./ai-list";
import { eventsTable, timeOf } from "./parts";
import type { PartnerList } from "./partner-picker";
import { SessionForm, type StartError } from "./session-form";
import { sessionView } from "./session-view";
import { StartCard } from "./start-card";

export interface AutoData {
  /** "off": accounts are off on this Studio; false: signed out. */
  signedIn: boolean | "off";
  automation: Automation;
  sessions: ServerSession[];
  maxRunning: number;
  journals: Map<string, JournalRow[]>;
  mandates: Mandate[];
  /** Outside apps such as Claude the person let in. */
  apps: ConnectedApp[];
  /** The money rules every bot stays within. */
  caps: Caps;
  /** The sessions list could not be read. */
  failed: boolean;
}

export interface AutoDeps extends Omit<ListDeps, "open"> {
  symbols: () => string[];
  /** Equity of the paper account now and its highest. */
  funds: () => Funds;
  start: (body: Record<string, unknown>) => Promise<StartError | null>;
  /** The start card's bot; resolves to an error in words, or null. */
  startSimple: (values: FormValues) => Promise<string | null>;
  /** Opens the change dialog of a bot. */
  edit: (s: ServerSession) => void;
  /** Deletes a stopped bot. */
  remove: (s: ServerSession) => void;
  /** MT5 demo accounts a new bot can trade, besides paper. */
  demoAccounts: () => { id: string; label: string }[];
  /** Partner strategies for the session form (hub bridge), or why none can be offered. */
  partners: () => Promise<PartnerList>;
  pauseAll: () => void;
  /** The A2 proposal cards (shared feed with the Inbox). */
  proposalCards: HTMLElement;
}

export class AutoSection {
  private data: AutoData | null = null;
  /** What the person opened: the start card, the session form, or nothing. */
  private adding: "card" | "form" | null = null;
  private viewing: string | null = null;
  private readonly banner = h("div", { class: "auto-banner", role: "alert", hidden: true });
  private readonly stopAll: HoldButton;
  private readonly newBtn: HTMLButtonElement;
  private readonly quick: StartCard;
  private readonly form: SessionForm;
  private readonly main = h("div", { class: "auto-main" });
  /** Fixed slots, so a refresh never moves the start card or the form (and the focus in them). */
  private readonly slots = {
    proposals: h("div", {}),
    quick: h("div", { hidden: true }),
    form: h("div", { hidden: true }),
    view: h("div", {}),
    bots: h("div", {}),
    others: h("div", {}),
    events: h("div", {}),
  };
  private readonly list: ListDeps;

  constructor(
    host: HTMLElement,
    private readonly deps: AutoDeps,
  ) {
    host.classList.add("pf-section", "auto-section");
    this.list = { ...deps, open: (id) => this.open(id) };
    this.stopAll = new HoldButton({
      label: t("auto.stopAll"),
      ms: 1000,
      className: "auto-stop-all",
      onFire: () => deps.pauseAll(),
    });
    this.newBtn = h(
      "button",
      { type: "button", class: "btn auto-new-btn", onclick: () => this.add("card") },
      t("auto.new"),
    );
    this.quick = new StartCard({
      caps: () => this.data?.caps ?? DEFAULT_CAPS,
      funds: deps.funds,
      start: deps.startSimple,
      custom: (v) => {
        this.form.setValues(v);
        this.add("form");
      },
      close: () => this.add(null),
    });
    this.form = new SessionForm({
      symbols: deps.symbols,
      start: deps.start,
      partners: deps.partners,
      demoAccounts: deps.demoAccounts,
      cancel: () => this.add("card"),
    });
    this.slots.quick.append(this.quick.el);
    this.slots.form.append(this.form.el);
    host.append(
      h(
        "div",
        { class: "pf-head" },
        h("h2", { class: "pf-title" }, t("trader.section.auto")),
        h("p", { class: "pf-risk muted" }, t("auto.risk")),
      ),
      this.banner,
      this.main,
    );
    this.render();
  }

  setData(d: AutoData): void {
    this.data = d;
    this.render();
  }

  /** The paper account changed: only the start card depends on it. */
  fundsChanged(): void {
    if (this.data?.signedIn === true && !this.slots.quick.hidden) this.quick.paint();
  }

  /** Ids of the sessions running now (for "turn off every bot"). */
  runningIds(): string[] {
    return this.data?.sessions.filter((s) => s.state === "running").map((s) => s.id) ?? [];
  }

  /** Opens the start card or the session form, or puts both away. */
  add(what: "card" | "form" | null): void {
    this.adding = what;
    this.render();
    if (what === "form") this.form.el.querySelector<HTMLElement>("input[name=strategy]")?.focus();
  }

  /** Shows one bot's view (null closes it). */
  open(id: string | null): void {
    this.viewing = id;
    this.render();
    if (id) this.slots.view.querySelector("button")?.focus();
  }

  private render(): void {
    const d = this.data;
    if (!d) {
      this.main.replaceChildren(h("p", { class: "muted", role: "status" }, t("auto.loading")));
      return;
    }
    if (d.signedIn !== true) {
      this.main.replaceChildren(this.signedOut(d.signedIn === "off"));
      return;
    }
    // A read that arrives while a button is held must not take the button away.
    if (this.main.querySelector("[data-holding]")) return;
    this.paintBanner(d.automation);
    if (this.main.firstChild !== this.slots.proposals)
      this.main.replaceChildren(...Object.values(this.slots));
    if (!this.slots.proposals.firstChild) this.slots.proposals.append(this.deps.proposalCards);
    const bots = activeBots(d.sessions);
    const adding = this.adding ?? (bots.length || d.failed ? null : "card");
    this.slots.quick.hidden = adding !== "card";
    this.slots.form.hidden = adding !== "form";
    this.quick.setClosable(bots.length > 0);
    this.quick.setBlocked(d.automation.stopped);
    this.quick.paint();
    this.form.setBlocked(d.automation.stopped);
    this.slots.view.replaceChildren(...this.viewCard(d));
    this.slots.bots.replaceChildren(...this.botsCard(d, bots.length > 0));
    const now = Date.now();
    this.slots.others.replaceChildren(
      ...[
        appsCard(d.apps, this.list),
        spareCard(spareLimits(d.mandates, d.sessions), now, this.list),
      ].filter((x) => x !== null),
    );
    this.slots.events.replaceChildren(...this.eventsCard(d));
  }

  private signedOut(off: boolean): HTMLElement {
    return h(
      "div",
      { class: "trader-empty", "data-empty": "auto" },
      h("h3", { class: "trader-empty-title" }, t(off ? "auto.off.title" : "auto.signedOut.title")),
      h("p", { class: "trader-empty-text" }, t(off ? "auto.off.text" : "auto.signedOut.text")),
      off
        ? ""
        : h(
            "button",
            {
              type: "button",
              class: "btn btn-primary",
              onclick: () =>
                document.querySelector<HTMLElement>('[data-action="sign-in"]')?.click(),
            },
            t("trader.signedOut.signIn"),
          ),
    );
  }

  private paintBanner(a: Automation): void {
    this.banner.hidden = !a.stopped;
    if (!a.stopped) return;
    const since = a.since
      ? t("auto.banner.since", {
          time: `${new Date(a.since).toLocaleDateString("en-GB")} ${timeOf(a.since)}`,
        })
      : "";
    this.banner.replaceChildren(
      h("strong", {}, t("auto.banner.title")),
      " ",
      t("auto.banner.text"),
      since ? ` ${since}` : "",
      a.reason
        ? h(
            "span",
            { class: "auto-banner-reason" },
            ` ${t("auto.banner.reason", { reason: a.reason })}`,
          )
        : "",
    );
  }

  private viewCard(d: AutoData): HTMLElement[] {
    const s = this.viewing ? d.sessions.find((x) => x.id === this.viewing) : undefined;
    return s
      ? [sessionView(s, d.journals.get(s.id) ?? [], d.mandates, this.deps, () => this.open(null))]
      : [];
  }

  private botsCard(d: AutoData, any: boolean): HTMLElement[] {
    const old = stoppedList(d.sessions, this.list);
    if (!any && !d.failed) return old ? [old] : [];
    const running = this.runningIds().length;
    this.newBtn.disabled = d.automation.stopped || running >= d.maxRunning;
    this.newBtn.title = d.automation.stopped
      ? t("auto.err.stopped")
      : running >= d.maxRunning
        ? t("auto.err.tooMany", { n: d.maxRunning })
        : "";
    const count = h("span", { class: "muted" }, t("auto.running", { n: running, m: d.maxRunning }));
    const c = card("auto-bots-card", t("auto.sessions.title"), count, this.newBtn);
    c.body.append(
      d.failed
        ? h("p", { class: "alerts-problem", role: "alert" }, t("auto.sessions.failed"))
        : botList(d, Date.now(), this.list),
    );
    this.stopAll.setDisabled(running === 0);
    if (running)
      c.body.append(this.stopAll.el, h("p", { class: "pf-note muted" }, t("auto.stopAllHint")));
    if (old) c.body.append(old);
    return [c.el];
  }

  private eventsCard(d: AutoData): HTMLElement[] {
    const names = new Map(d.sessions.map((s) => [s.id, s.name]));
    const rows = [...d.journals.values()]
      .flat()
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, 30);
    if (!rows.length) return [];
    const c = card("auto-events-card", t("auto.events.title"));
    c.body.append(eventsTable(rows, names));
    return [c.el];
  }
}

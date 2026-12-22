// Automation section of the Trader rail: TradeGlot's stop-all banner, tiles, "Hold 1 s to stop all" (pauses every
// running session; open positions stay open), the sessions table, the new session form, one
// session's view, the events of all sessions, and the levels column. Sessions run on TradeGlot's
// servers on the paper account only; nothing here can reach a venue or broker.
import { t } from "../../i18n";
import type { Automation, JournalRow, Mandate, ServerSession } from "../../trader/auto-sessions";
import { pnlOf } from "../../trader/auto-sessions";
import { fmtMoney } from "../../trader/paper-math";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card, tile } from "../portfolio/parts";
import type { SessionSeed } from "../../trader/mandates";
import { checksCard, levelsCard, limitsCard } from "./levels";
import { eventsTable, timeOf } from "./parts";
import type { PartnerList } from "./partner-picker";
import { SessionForm, type StartError } from "./session-form";
import { sessionView } from "./session-view";
import { sessionsTable, type SessionAction } from "./sessions-table";

export interface AutoData {
  /** "off": accounts are off on this Studio; false: signed out. */
  signedIn: boolean | "off";
  automation: Automation;
  sessions: ServerSession[];
  maxRunning: number;
  journals: Map<string, JournalRow[]>;
  mandates: Mandate[];
  venues: string[];
  /** The sessions list could not be read. */
  failed: boolean;
}

export interface AutoDeps {
  symbols: () => string[];
  start: (body: Record<string, unknown>) => Promise<StartError | null>;
  /** Partner strategies for the new session form (hub bridge), or why none can be offered. */
  partners: () => Promise<PartnerList>;
  act: (id: string, action: SessionAction) => void;
  pauseAll: () => void;
  /** The A2 proposal cards (shared feed with the Inbox). */
  proposalCards: HTMLElement;
  /** Opens the mandate dialog prefilled from the session form, or to sign `m` again. */
  signLimits: (from: { seed: SessionSeed } | { mandate: Mandate }) => void;
  revoke: (m: Mandate) => void;
}

export class AutoSection {
  private data: AutoData | null = null;
  /** Proposals waiting, null when ID has no proposal queue (tile hidden). */
  private proposals: number | null = null;
  private formOpen = false;
  private viewing: string | null = null;
  private readonly banner = h("div", { class: "auto-banner", role: "alert", hidden: true });
  private readonly tiles = {
    running: tile("running", "auto.tile.running"),
    paused: tile("paused", "auto.tile.paused"),
    pnl: tile("pnl", "auto.tile.pnl"),
    proposals: tile("proposals", "auto.tile.proposals"),
  };
  private readonly stopAll: HoldButton;
  private readonly newBtn: HTMLButtonElement;
  private readonly form: SessionForm;
  private readonly main = h("div", { class: "auto-main" });
  /** Fixed slots, so a refresh never moves the form (and its focus). */
  private readonly slots = {
    tiles: h("div", {}),
    proposals: h("div", {}),
    form: h("div", { hidden: true }),
    view: h("div", {}),
    sessions: h("div", {}),
    events: h("div", {}),
  };
  private readonly side = h("div", { class: "auto-side" });

  constructor(
    host: HTMLElement,
    private readonly deps: AutoDeps,
  ) {
    host.classList.add("pf-section", "auto-section");
    this.stopAll = new HoldButton({
      label: t("auto.stopAll"),
      ms: 1000,
      className: "pf-close-all auto-stop-all",
      onFire: () => deps.pauseAll(),
    });
    this.stopAll.button.title = t("auto.stopAllHint");
    this.newBtn = h(
      "button",
      { type: "button", class: "btn btn-primary auto-new-btn", onclick: () => this.openForm(true) },
      t("auto.new"),
    );
    this.form = new SessionForm({
      symbols: deps.symbols,
      mandates: () => this.data?.mandates ?? [],
      start: deps.start,
      partners: deps.partners,
      signLimits: (seed) => deps.signLimits({ seed }),
      cancel: () => this.openForm(false),
    });
    this.slots.form.append(this.form.el);
    host.append(
      h(
        "div",
        { class: "pf-head" },
        h("h2", { class: "pf-title" }, t("trader.section.auto")),
        h("p", { class: "pf-risk muted" }, t("auto.risk")),
      ),
      this.banner,
      h("div", { class: "auto-layout" }, this.main, this.side),
    );
    this.render();
  }

  setData(d: AutoData): void {
    this.data = d;
    this.render();
  }

  /** Ids of the sessions running now (for Stop all). */
  runningIds(): string[] {
    return this.data?.sessions.filter((s) => s.state === "running").map((s) => s.id) ?? [];
  }

  /** The proposals tile: how many wait (null hides it). */
  setProposals(n: number | null): void {
    this.proposals = n;
    if (this.data?.signedIn === true) this.slots.tiles.replaceChildren(this.tileRow(this.data));
  }

  openForm(on: boolean, level?: "A3"): void {
    this.formOpen = on;
    if (on && level) this.form.setLevel(level);
    this.render();
    if (on) this.form.el.querySelector<HTMLInputElement>("input[name=name]")?.focus();
  }

  /** Shows one session's view (null closes it). */
  open(id: string | null): void {
    this.viewing = id;
    this.render();
  }

  private render(): void {
    const d = this.data;
    if (!d) {
      this.main.replaceChildren(h("p", { class: "muted", role: "status" }, t("auto.loading")));
      return;
    }
    if (d.signedIn !== true) {
      this.main.replaceChildren(this.signedOut(d.signedIn === "off"));
      this.side.replaceChildren(checksCard());
      return;
    }
    this.paintBanner(d.automation);
    this.form.setBlocked(d.automation.stopped);
    if (this.main.firstChild !== this.slots.tiles)
      this.main.replaceChildren(...Object.values(this.slots));
    this.slots.tiles.replaceChildren(this.tileRow(d));
    if (!this.slots.proposals.firstChild) this.slots.proposals.append(this.deps.proposalCards);
    this.slots.form.hidden = !this.formOpen;
    this.form.paint();
    this.slots.view.replaceChildren(...this.viewCard(d));
    this.slots.sessions.replaceChildren(this.sessionsCard(d));
    this.slots.events.replaceChildren(this.eventsCard(d));
    this.side.replaceChildren(
      levelsCard(d.mandates, d.venues),
      checksCard(),
      limitsCard(d.mandates, {
        again: (m) => this.deps.signLimits({ mandate: m }),
        revoke: (m) => this.deps.revoke(m),
        newA3: () => this.openForm(true, "A3"),
      }),
    );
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

  private tileRow(d: AutoData): HTMLElement {
    const running = d.sessions.filter((s) => s.state === "running").length;
    const paused = d.sessions.filter((s) => s.state === "paused").length;
    let pnl: number | null = null;
    for (const s of d.sessions) {
      const p = pnlOf(d.journals.get(s.id) ?? []);
      if (p !== null) pnl = (pnl ?? 0) + p;
    }
    this.tiles.running.set(`${running} / ${d.maxRunning}`, t("auto.tile.runningNote"));
    this.tiles.paused.set(String(paused), t("auto.tile.pausedNote"));
    const dir = pnl === null || pnl === 0 ? "flat" : pnl > 0 ? "up" : "down";
    this.tiles.pnl.set(pnl === null ? "–" : fmtMoney(pnl, true), t("auto.tile.pnlNote"), dir);
    this.tiles.proposals.set(String(this.proposals ?? 0), t("auto.tile.proposalsNote"));
    this.tiles.proposals.el.hidden = this.proposals === null;
    this.stopAll.setDisabled(running === 0);
    this.newBtn.disabled = d.automation.stopped || running >= d.maxRunning;
    this.newBtn.title = d.automation.stopped
      ? t("auto.err.stopped")
      : running >= d.maxRunning
        ? t("auto.err.tooMany", { n: d.maxRunning })
        : "";
    return h(
      "div",
      { class: "auto-strip" },
      h("div", { class: "pf-tiles" }, ...Object.values(this.tiles).map((x) => x.el)),
      h("div", { class: "auto-strip-stop" }, this.stopAll.el),
    );
  }

  private viewCard(d: AutoData): HTMLElement[] {
    const s = this.viewing ? d.sessions.find((x) => x.id === this.viewing) : undefined;
    return s ? [sessionView(s, d.journals.get(s.id) ?? [], () => this.open(null))] : [];
  }

  private sessionsCard(d: AutoData): HTMLElement {
    const c = card("auto-sessions-card", t("auto.sessions.title"), this.newBtn);
    c.body.append(
      d.failed
        ? h("p", { class: "alerts-problem", role: "alert" }, t("auto.sessions.failed"))
        : sessionsTable(d.sessions, d.journals, d.automation.stopped, {
            act: this.deps.act,
            open: (id) => this.open(id),
          }),
    );
    return c.el;
  }

  private eventsCard(d: AutoData): HTMLElement {
    const names = new Map(d.sessions.map((s) => [s.id, s.name]));
    const rows = [...d.journals.values()]
      .flat()
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, 30);
    const c = card("auto-events-card", t("auto.events.title"));
    c.body.append(eventsTable(rows, names));
    return c.el;
  }
}

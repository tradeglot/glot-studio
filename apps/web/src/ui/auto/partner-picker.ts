// Partner strategy picker of the new session form (kind "partner"): the strategies the partner
// serves, read through the hub bridge the first time the kind is chosen, and why none can be
// offered (signed out, partner not linked, sharing off, the money rules switch off, a failure).
// Sharing fixes link to Account (`#trade/account`), where the person turns the switches on.
// The form limits its timeframes to the chosen strategy's. Paper only; nothing here trades.
import { t, type MessageKey } from "../../i18n";
import type { PartnerReason, PartnerStrategy } from "../../trader/partner-strategies";
import { h } from "../dom";

export type PartnerList = { strategies: PartnerStrategy[] } | { reason: PartnerReason };

const ACCOUNT_LINK: readonly PartnerReason[] = ["notLinked", "sharingOff", "rulesOff"];

export class PartnerPicker {
  readonly el: HTMLElement;
  private readonly select = h("select", {
    class: "alerts-input",
    name: "strategyId",
    id: "auto-strategyId",
  });
  private readonly status = h("p", { class: "auto-partner-status", "aria-live": "polite" });
  private strategies: PartnerStrategy[] = [];
  private state: "idle" | "loading" | "ok" | PartnerReason = "idle";

  constructor(
    private readonly load: () => Promise<PartnerList>,
    private readonly changed: () => void,
  ) {
    this.select.addEventListener("change", () => this.changed());
    this.el = h(
      "div",
      { class: "auto-partner" },
      h(
        "label",
        { class: "alerts-field", for: "auto-strategyId" },
        h("span", { class: "alerts-label" }, t("auto.partner.strategy")),
        this.select,
      ),
      this.status,
      h("p", { class: "auto-hint muted" }, t("auto.partner.note")),
    );
    this.paint();
  }

  /** Reads the list the first time the kind is shown; after a failure, Try again reads it. */
  show(): void {
    if (this.state === "idle") void this.refresh();
  }

  /** The chosen strategy, or null. */
  selected(): PartnerStrategy | null {
    return this.strategies.find((s) => s.id === this.select.value) ?? null;
  }

  /** True when a strategy can be started now. */
  ready(): boolean {
    return this.state === "ok" && this.selected() !== null;
  }

  async refresh(): Promise<void> {
    this.state = "loading";
    this.paint();
    let r: PartnerList;
    try {
      r = await this.load();
    } catch {
      r = { reason: "error" };
    }
    if ("reason" in r) {
      this.strategies = [];
      this.state = r.reason;
    } else {
      this.strategies = r.strategies;
      this.state = "ok";
    }
    this.paint();
    this.changed();
  }

  private paint(): void {
    const keep = this.select.value;
    this.select.replaceChildren(
      h("option", { value: "" }, t("auto.partner.choose")),
      ...this.strategies.map((s) =>
        h("option", { value: s.id, selected: s.id === keep }, s.name === s.id ? s.id : s.name),
      ),
    );
    if (this.strategies.length === 1 && !keep) this.select.value = this.strategies[0]!.id;
    this.select.disabled = this.state !== "ok" || !this.strategies.length;
    this.status.dataset.state = this.state;
    const s = this.state;
    if (s === "ok" && this.strategies.length) {
      this.status.hidden = true;
      return;
    }
    this.status.hidden = s === "idle";
    if (s === "idle") return;
    const key: MessageKey =
      s === "ok" ? "auto.partner.none" : (`auto.partner.state.${s}` as MessageKey);
    this.status.replaceChildren(
      t(key),
      " ",
      ACCOUNT_LINK.includes(s as PartnerReason)
        ? h(
            "a",
            { class: "auto-partner-link", href: "#trade/account" },
            t("auto.partner.openAccount"),
          )
        : "",
      s === "error"
        ? h(
            "button",
            {
              type: "button",
              class: "btn btn-small auto-partner-retry",
              onclick: () => void this.refresh(),
            },
            t("auto.partner.retry"),
          )
        : "",
    );
  }
}

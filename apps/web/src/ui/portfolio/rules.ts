// Money rules editor: one
// gate for every order, whoever drafts it. Signed in, the rules live in TradeGlot ID: a change
// that only tightens applies at once; loosening needs a passkey and starts after 24 hours, which
// this Studio does not ask for yet, so a looser value is refused with that note. Signed out, the
// rules are this browser's and save at once.
import type { Rules } from "@glot-studio/paper";
import { AccountError } from "../../account/api";
import { t } from "../../i18n";
import type { PaperSession } from "../../trader/paper-session";
import { h } from "../dom";
import { toast } from "../toast";
import { looserRules, ruleText, RULE_ROWS, stepRule, type NumRule } from "./rules-model";

export interface RulesDeps {
  session: PaperSession;
  signedIn: Promise<boolean>;
  /** PUT `/api/account/money-rules` with the fields; answers ID's body. */
  save(rules: Rules): Promise<{ rules?: Partial<Rules>; pending?: unknown; pendingAt?: unknown }>;
}

export class RulesPanel {
  readonly el: HTMLElement;
  private draft: Rules;
  private online = false;
  private readonly values = new Map<NumRule, HTMLElement>();
  private readonly stopSwitch: HTMLInputElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly note = h("p", { class: "pf-rules-note", role: "status" });
  private readonly where = h("p", { class: "pf-note muted" });

  constructor(private readonly deps: RulesDeps) {
    this.draft = { ...deps.session.account.rules };
    const rows = RULE_ROWS.map((r) => this.row(r.key));
    this.stopSwitch = h("input", {
      type: "checkbox",
      role: "switch",
      class: "pf-switch",
      id: "pf-rule-stop",
    });
    this.stopSwitch.addEventListener("change", () => {
      this.draft.requireStop = this.stopSwitch.checked;
      this.paint();
    });
    this.saveBtn = h(
      "button",
      { type: "button", class: "btn btn-primary pf-rules-save" },
      t("portfolio.rules.save"),
    );
    this.saveBtn.addEventListener("click", () => void this.submit());
    this.el = h(
      "section",
      { class: "pf-card pf-rules", "aria-labelledby": "pf-rules-title" },
      h(
        "div",
        { class: "pf-card-head" },
        h("h3", { class: "pf-card-title", id: "pf-rules-title" }, t("portfolio.rules.title")),
      ),
      h(
        "div",
        { class: "pf-card-body" },
        ...rows,
        h(
          "div",
          { class: "pf-rule pf-rule-switch" },
          h(
            "label",
            { for: "pf-rule-stop", class: "pf-rule-name" },
            t("portfolio.rules.requireStop"),
          ),
          this.stopSwitch,
        ),
        h("p", { class: "pf-note muted" }, t("portfolio.rules.applies")),
        this.saveBtn,
        this.note,
        this.where,
      ),
    );
    void deps.signedIn.then((on) => {
      this.online = on;
      this.paint();
    });
    this.paint();
  }

  /** The rules in use changed (ID answered, or another device): start over from them. */
  reset(): void {
    this.draft = { ...this.deps.session.account.rules };
    this.paint();
  }

  private row(key: NumRule): HTMLElement {
    const value = h("output", { class: "pf-rule-value num", id: `pf-rule-${key}` });
    this.values.set(key, value);
    const step = (dir: 1 | -1) =>
      h(
        "button",
        {
          type: "button",
          class: "btn btn-small pf-step",
          "data-step": dir > 0 ? "up" : "down",
          "aria-label": t(dir > 0 ? "portfolio.rules.raise" : "portfolio.rules.lower", {
            rule: t(`portfolio.rules.${key}`),
          }),
          "aria-controls": value.id,
          onclick: () => {
            this.draft[key] = stepRule(key, this.draft[key], dir);
            this.paint();
          },
        },
        dir > 0 ? "+" : "\u2212",
      );
    return h(
      "div",
      { class: "pf-rule", "data-rule": key },
      h(
        "div",
        { class: "pf-rule-text" },
        h("span", { class: "pf-rule-name" }, t(`portfolio.rules.${key}`)),
        h("span", { class: "pf-rule-hint muted" }, t(`portfolio.rules.${key}.hint`)),
      ),
      value,
      step(-1),
      step(1),
    );
  }

  private paint(): void {
    for (const [key, el] of this.values) el.textContent = ruleText(key, this.draft[key]);
    this.stopSwitch.checked = this.draft.requireStop;
    const now = this.deps.session.account.rules;
    const changed = (Object.keys(this.draft) as (keyof Rules)[]).some(
      (k) => this.draft[k] !== now[k],
    );
    this.saveBtn.disabled = !changed;
    this.where.textContent = t(this.online ? "portfolio.rules.inId" : "portfolio.rules.local");
  }

  private async submit(): Promise<void> {
    const session = this.deps.session;
    const now = { ...session.account.rules };
    if (!this.online) {
      session.account.setRules(this.draft);
      this.note.textContent = "";
      toast(t("portfolio.rules.savedLocal"));
      return this.reset();
    }
    const loose = looserRules(now, this.draft);
    const tight: Rules = { ...this.draft };
    for (const k of loose) (tight as unknown as Record<string, unknown>)[k] = now[k];
    const tightens = (Object.keys(tight) as (keyof Rules)[]).some((k) => tight[k] !== now[k]);
    this.note.dataset.kind = loose.length ? "refused" : "";
    this.note.textContent = loose.length
      ? t("portfolio.rules.needsPasskey", {
          rules: loose.map((k) => t(`portfolio.rules.${k}`)).join(", "),
        })
      : "";
    if (!tightens) return this.reset();
    try {
      const body = await this.deps.save(tight);
      session.applyRules({ ...tight, ...(body.rules ?? {}) });
      toast(t("portfolio.rules.saved"));
    } catch (e) {
      const code = e instanceof AccountError ? e.code : "network";
      toast(t("portfolio.rules.failed", { code }), "problem");
    }
    this.reset();
  }
}

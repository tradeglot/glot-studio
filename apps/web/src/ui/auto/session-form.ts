// New session form (C16, server-run): name, symbol, timeframe, what decides (the built-in
// moving-average cross, the person's Glot program, or a partner strategy whose signals become
// paper order drafts; its timeframes are limited to the ones the strategy serves), risk per order, max open, stop (always),
// target, and the level: A2 proposals only, or A3 within signed limits (needs an active mandate
// for a Glot bot on that symbol; without one, "Sign A3 limits" opens the mandate dialog
// prefilled from this form). Starting is refused while TradeGlot's stop-all switch is on.
// The engine's first compile error is shown under the program. Paper only.
import { t, type MessageKey } from "../../i18n";
import {
  TIMEFRAMES,
  mandateFor,
  sessionBody,
  type FormValues,
  type Level,
  type Mandate,
} from "../../trader/auto-sessions";
import type { SessionSeed } from "../../trader/mandates";
import { allowedTimeframes, keepTimeframe } from "../../trader/partner-strategies";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { pct } from "./parts";
import { PartnerPicker, type PartnerList } from "./partner-picker";

/** A refused start in words; `sharing` adds the link to Account's sharing switches. */
export interface StartError {
  message: string;
  detail?: string;
  sharing?: boolean;
}

export interface FormDeps {
  symbols: () => string[];
  mandates: () => Mandate[];
  /** Starts the session; resolves to an error in words (and a compile detail), or null. */
  start: (body: Record<string, unknown>) => Promise<StartError | null>;
  /** The partner strategies, or why none can be offered. */
  partners: () => Promise<PartnerList>;
  /** Opens the mandate dialog (C17) prefilled from the form. */
  signLimits: (seed: SessionSeed) => void;
  cancel: () => void;
}

const input = (name: string, attrs: Record<string, string | number> = {}) =>
  h("input", { class: "alerts-input", name, id: `auto-${name}`, autocomplete: "off", ...attrs });

function field(name: string, label: MessageKey, el: HTMLElement, hint?: string): HTMLElement {
  return h(
    "label",
    { class: "alerts-field", for: `auto-${name}` },
    h("span", { class: "alerts-label" }, t(label)),
    el,
    hint ? h("span", { class: "auto-hint muted" }, hint) : "",
  );
}

function radios(
  name: string,
  items: [string, MessageKey, MessageKey][],
  checked: string,
): HTMLElement {
  return h(
    "fieldset",
    { class: "auto-choice" },
    ...items.map(([value, title, note]) =>
      h(
        "label",
        { class: "auto-choice-item" },
        h("input", { type: "radio", name, value, checked: value === checked }),
        h(
          "span",
          {},
          h("span", { class: "auto-level-name" }, t(title)),
          h("span", { class: "muted" }, t(note)),
        ),
      ),
    ),
  );
}

export class SessionForm {
  readonly el: HTMLElement;
  private readonly form = h("form", { class: "auto-form", "aria-label": t("auto.form.title") });
  private readonly f = {
    name: input("name", { maxlength: 60 }),
    symbol: input("symbol", { list: "auto-symbols", value: "XAUUSD" }),
    timeframe: h("select", { class: "alerts-input", name: "timeframe", id: "auto-timeframe" }),
    fast: input("fast", { inputmode: "numeric", value: "9" }),
    slow: input("slow", { inputmode: "numeric", value: "21" }),
    source: h("textarea", {
      class: "alerts-input auto-source",
      name: "source",
      id: "auto-source",
      rows: 8,
      spellcheck: "false",
    }),
    riskPct: input("riskPct", { inputmode: "decimal", value: "0.5" }),
    maxPositions: input("maxPositions", { inputmode: "numeric", value: "2" }),
    stopPct: input("stopPct", { inputmode: "decimal", value: "1" }),
    targetPct: input("targetPct", { inputmode: "decimal", value: "" }),
  };
  private readonly rule = h("div", { class: "auto-grid" });
  private readonly program = h("div", {});
  private readonly mandateNote = h("p", { class: "auto-mandate", "aria-live": "polite" });
  private readonly problem = h("p", { class: "alerts-problem", role: "alert" });
  private readonly detail = h("pre", { class: "auto-compile", hidden: true });
  private readonly submit = h(
    "button",
    { type: "submit", class: "btn btn-primary auto-start" },
    t("auto.form.start"),
  );
  private blocked = false;
  private readonly picker: PartnerPicker;
  private tfList = "";

  constructor(private readonly deps: FormDeps) {
    this.picker = new PartnerPicker(deps.partners, () => this.paint());
    this.timeframes([...TIMEFRAMES]);
    const list = h("datalist", { id: "auto-symbols" });
    this.rule.append(
      field("fast", "auto.form.fast", this.f.fast),
      field("slow", "auto.form.slow", this.f.slow),
    );
    this.program.append(field("source", "auto.form.source", this.f.source), this.detail);
    this.form.append(
      field("name", "auto.form.name", this.f.name),
      h(
        "div",
        { class: "auto-grid" },
        field("symbol", "auto.form.symbol", this.f.symbol),
        field("timeframe", "auto.form.timeframe", this.f.timeframe),
      ),
      list,
      h("h4", { class: "auto-form-label" }, t("auto.form.decider")),
      radios(
        "strategy",
        [
          ["rule", "auto.decider.rule", "auto.form.ruleNote"],
          ["source", "auto.decider.glot", "auto.form.glotNote"],
          ["partner", "auto.decider.partner", "auto.partner.kindNote"],
        ],
        "rule",
      ),
      this.rule,
      this.program,
      this.picker.el,
      h("h4", { class: "auto-form-label" }, t("auto.form.account")),
      radios(
        "level",
        [
          ["A2", "auto.form.a2", "auto.form.a2Note"],
          ["A3", "auto.form.a3", "auto.form.a3Note"],
        ],
        "A2",
      ),
      this.mandateNote,
      h(
        "div",
        { class: "auto-grid" },
        field("riskPct", "auto.form.risk", this.f.riskPct, "%"),
        field("stopPct", "auto.form.stop", this.f.stopPct, t("auto.form.stopHint")),
        field("targetPct", "auto.form.target", this.f.targetPct, t("auto.form.optional")),
        field("maxPositions", "auto.form.maxOpen", this.f.maxPositions),
      ),
      h("p", { class: "pf-note muted" }, t("auto.form.where")),
      this.problem,
      h(
        "div",
        { class: "auto-form-buttons" },
        h(
          "button",
          { type: "button", class: "btn btn-ghost", onclick: () => deps.cancel() },
          t("auto.form.cancel"),
        ),
        this.submit,
      ),
    );
    this.form.addEventListener("change", () => this.paint());
    this.f.symbol.addEventListener("input", () => this.paint());
    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      void this.send();
    });
    const c = card("auto-new", t("auto.form.title"));
    c.body.append(this.form);
    this.el = c.el;
    this.paint();
  }

  /** TradeGlot's stop-all switch: starting is refused while it is on. */
  setBlocked(on: boolean): void {
    this.blocked = on;
    this.paint();
  }

  /** Picks a level (the signed limits card opens the form at A3). */
  setLevel(level: Level): void {
    const r = this.form.querySelector<HTMLInputElement>(`input[name=level][value="${level}"]`);
    if (r) r.checked = true;
    this.paint();
  }

  private choice(name: string): string {
    return this.form.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value ?? "";
  }

  private partner(): boolean {
    return this.choice("strategy") === "partner";
  }

  private mandate(): Mandate | null {
    return this.choice("level") === "A3"
      ? mandateFor(this.deps.mandates(), this.f.symbol.value, this.partner())
      : null;
  }

  /** Offers only `list` in the timeframe picker, keeping the choice when it is still allowed. */
  private timeframes(list: string[]): void {
    const key = list.join(",");
    if (key === this.tfList) return;
    this.tfList = key;
    const keep = keepTimeframe(list, this.f.timeframe.value || "M15");
    this.f.timeframe.replaceChildren(
      ...list.map((tf) => h("option", { value: tf, selected: tf === keep }, tf)),
    );
    this.f.timeframe.value = keep;
  }

  paint(): void {
    const list = this.form.querySelector("datalist")!;
    if (!list.children.length)
      list.append(...this.deps.symbols().map((s) => h("option", { value: s })));
    const source = this.choice("strategy") === "source";
    const partner = this.partner();
    this.rule.hidden = source || partner;
    this.program.hidden = !source;
    this.picker.el.hidden = !partner;
    if (partner) this.picker.show();
    const chosen = partner ? this.picker.selected() : null;
    this.timeframes(chosen ? allowedTimeframes(chosen) : [...TIMEFRAMES]);
    const a3 = this.choice("level") === "A3";
    const m = this.mandate();
    this.mandateNote.hidden = !a3;
    this.mandateNote.dataset.state = m ? "ok" : "missing";
    this.mandateNote.replaceChildren(
      m
        ? t("auto.form.mandateOk", { risk: pct(m.maxRiskPct), open: m.maxOpen })
        : t(partner ? "auto.partner.mandateNone" : "auto.form.mandateNone", {
            symbol: this.f.symbol.value.trim().toUpperCase() || "–",
          }),
      m ? "" : " ",
      m
        ? ""
        : h(
            "button",
            {
              type: "button",
              class: "btn btn-small auto-sign-limits",
              onclick: () =>
                this.deps.signLimits({
                  name: this.f.name.value,
                  symbol: this.f.symbol.value,
                  riskPct: this.f.riskPct.value,
                  maxPositions: this.f.maxPositions.value,
                  partner,
                }),
            },
            t("auto.form.mandateSign"),
          ),
    );
    this.submit.disabled = this.blocked || (a3 && !m) || (partner && !this.picker.ready());
    this.submit.title = this.blocked ? t("auto.err.stopped") : "";
  }

  private values(): FormValues {
    const v = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) => el.value;
    return {
      name: v(this.f.name),
      symbol: v(this.f.symbol),
      timeframe: v(this.f.timeframe),
      strategy: this.partner()
        ? "partner"
        : this.choice("strategy") === "source"
          ? "source"
          : "rule",
      strategyId: this.picker.selected()?.id ?? "",
      partnerTfs: this.picker.selected()?.tfs ?? null,
      fast: v(this.f.fast),
      slow: v(this.f.slow),
      source: v(this.f.source),
      riskPct: v(this.f.riskPct),
      maxPositions: v(this.f.maxPositions),
      stopPct: v(this.f.stopPct),
      targetPct: v(this.f.targetPct),
      level: this.choice("level") as Level,
      mandateId: this.mandate()?.id ?? null,
    };
  }

  private async send(): Promise<void> {
    this.detail.hidden = true;
    const r = sessionBody(this.values());
    if ("problem" in r) {
      this.problem.textContent = t(`auto.problem.${r.problem}` as MessageKey);
      return;
    }
    this.problem.textContent = "";
    this.submit.disabled = true;
    this.submit.textContent = t("auto.form.starting");
    const err = await this.deps.start(r.body);
    this.submit.textContent = t("auto.form.start");
    this.paint();
    if (!err) {
      this.f.name.value = "";
      return;
    }
    this.problem.replaceChildren(
      err.message,
      err.sharing ? " " : "",
      err.sharing
        ? h(
            "a",
            { class: "auto-partner-link", href: "#trade/account" },
            t("auto.partner.openAccount"),
          )
        : "",
    );
    if (err.detail) {
      this.detail.textContent = err.detail;
      this.detail.hidden = false;
    }
  }
}

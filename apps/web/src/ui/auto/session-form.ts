// The session form behind "Another bot, or my own numbers" (C16, server-run): what decides (the
// built-in moving-average cross, the person's Glot program, or a partner strategy whose signals
// become paper order drafts; its timeframes are limited to the ones the strategy serves), symbol,
// timeframe, asks first (A2) or runs by itself for some days (A3), and every number, prefilled from
// the start card. A stop is always set. Holding the button gives the limits with the start; TradeGlot
// ID keeps them within the money rules. Refused while TradeGlot's stop-all switch is on. The
// engine's first compile error is shown under the program. The paper account, or an MT5 demo account of
// the person; a bot on a real account is signed elsewhere.
import { t, type MessageKey } from "../../i18n";
import {
  MT5_TIMEFRAMES,
  TIMEFRAMES,
  sessionBody,
  type FormValues,
  type Level,
} from "../../trader/auto-sessions";
import { DURATIONS } from "../../trader/mandates";
import { allowedTimeframes, keepTimeframe } from "../../trader/partner-strategies";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import { PartnerPicker, type PartnerList } from "./partner-picker";

/** A refused start in words; `sharing` adds the link to Account's sharing switches. */
export interface StartError {
  message: string;
  detail?: string;
  sharing?: boolean;
}

export interface FormDeps {
  symbols: () => string[];
  /** MT5 demo accounts of the person that can trade. */
  demoAccounts: () => { id: string; label: string }[];
  /** Starts the session; resolves to an error in words (and a compile detail), or null. */
  start: (body: Record<string, unknown>) => Promise<StartError | null>;
  /** The partner strategies, or why none can be offered. */
  partners: () => Promise<PartnerList>;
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
    account: h("select", { class: "alerts-input", name: "account", id: "auto-account" }),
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
    dailyLossPct: input("dailyLossPct", { inputmode: "decimal" }),
    pauseDrawdownPct: input("pauseDrawdownPct", { inputmode: "decimal" }),
    days: h(
      "select",
      { class: "alerts-input", name: "days", id: "auto-days" },
      ...DURATIONS.map((n) => h("option", { value: String(n) }, t("auto.form.daysN", { n }))),
    ),
  };
  private readonly rule = h("div", { class: "auto-grid" });
  private readonly program = h("div", {});
  private readonly daysField = field("days", "auto.form.days", this.f.days);
  private readonly accountField = field("account", "auto.form.account", this.f.account);
  private readonly problem = h("p", { class: "alerts-problem", role: "alert" });
  private readonly detail = h("pre", { class: "auto-compile", hidden: true });
  private readonly submit = new HoldButton({
    label: t("auto.start.hold"),
    className: "auto-start",
    onFire: () => void this.send(),
  });
  private readonly where = h("p", { class: "pf-note muted" });
  private busy = false;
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
      this.accountField,
      h(
        "div",
        { class: "auto-grid" },
        field("symbol", "auto.form.symbol", this.f.symbol),
        field("timeframe", "auto.form.timeframe", this.f.timeframe),
      ),
      list,
      h("h4", { class: "auto-form-label" }, t("auto.start.levelLabel")),
      radios(
        "level",
        [
          ["A2", "auto.start.ask", "auto.start.askNote"],
          ["A3", "auto.form.self", "auto.form.selfNote"],
        ],
        "A2",
      ),
      this.daysField,
      h("h4", { class: "auto-form-label" }, t("auto.form.numbers")),
      h(
        "div",
        { class: "auto-grid" },
        field("pauseDrawdownPct", "auto.form.drawdown", this.f.pauseDrawdownPct, "%"),
        field("dailyLossPct", "auto.form.daily", this.f.dailyLossPct, "%"),
        field("riskPct", "auto.form.risk", this.f.riskPct, "%"),
        field("stopPct", "auto.form.stop", this.f.stopPct, t("auto.form.stopHint")),
        field("targetPct", "auto.form.target", this.f.targetPct, t("auto.form.optional")),
        field("maxPositions", "auto.form.maxOpen", this.f.maxPositions),
        field("name", "auto.form.name", this.f.name),
      ),
      this.where,
      this.problem,
      h(
        "div",
        { class: "auto-form-buttons" },
        h(
          "button",
          { type: "button", class: "btn btn-ghost", onclick: () => deps.cancel() },
          t("auto.form.cancel"),
        ),
        this.submit.el,
      ),
    );
    this.form.addEventListener("change", (e) => {
      if ((e.target as HTMLInputElement).name === "strategy") this.suggestStop();
      this.paint();
    });
    this.f.symbol.addEventListener("input", () => this.paint());
    // Enter in a field never starts a bot: only the hold does.
    this.form.addEventListener("submit", (e) => e.preventDefault());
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

  /** Fills the form with the start card's values. */
  setValues(v: FormValues): void {
    const text = [
      "name",
      "symbol",
      "fast",
      "slow",
      "riskPct",
      "maxPositions",
      "stopPct",
      "targetPct",
      "dailyLossPct",
      "pauseDrawdownPct",
    ] as const;
    for (const k of text) this.f[k].value = v[k] ?? "";
    this.f.timeframe.value = v.timeframe;
    this.f.days.value = String(v.days ?? DURATIONS[0]);
    this.pick("level", v.level);
    this.pick("strategy", v.strategy);
    this.problem.textContent = "";
    this.detail.hidden = true;
    this.paint();
  }

  /** A partner sets its own stops: the number is then the farthest one to accept, so it is wider. */
  private suggestStop(): void {
    const [from, to] = this.partner() ? ["0.5", "2"] : ["2", "0.5"];
    if (this.f.stopPct.value === from) this.f.stopPct.value = to;
  }

  private pick(name: string, value: string): void {
    const el = this.form.querySelector<HTMLInputElement>(`input[name=${name}][value="${value}"]`);
    if (el) el.checked = true;
  }

  private choice(name: string): string {
    return this.form.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value ?? "";
  }

  private partner(): boolean {
    return this.choice("strategy") === "partner";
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

  /** Paper first, then the MT5 demo accounts; hidden while there is only paper. */
  private accounts(): void {
    const list = [{ id: "", label: t("auto.form.paper") }, ...this.deps.demoAccounts()];
    const { account } = this.f;
    this.accountField.hidden = list.length < 2;
    const key = list.map((a) => a.id + a.label).join("|");
    if (account.dataset.list === key) return;
    account.dataset.list = key;
    const keep = account.value;
    account.replaceChildren(...list.map((a) => h("option", { value: a.id }, a.label)));
    account.value = list.some((a) => a.id === keep) ? keep : "";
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
    this.accounts();
    const frames: string[] = chosen ? allowedTimeframes(chosen) : [...TIMEFRAMES];
    const onMt5 = frames.filter((x) => (MT5_TIMEFRAMES as readonly string[]).includes(x));
    this.timeframes(this.f.account.value && onMt5.length ? onMt5 : frames);
    this.where.textContent = t(this.f.account.value ? "auto.form.whereDemo" : "auto.form.where");
    this.daysField.hidden = this.choice("level") !== "A3";
    this.submit.setDisabled(this.blocked || this.busy || (partner && !this.picker.ready()));
    this.submit.setLabel(t(this.busy ? "auto.form.starting" : "auto.start.hold"));
    this.submit.button.title = this.blocked ? t("auto.err.stopped") : "";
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
      demoAccount: v(this.f.account),
      dailyLossPct: v(this.f.dailyLossPct),
      pauseDrawdownPct: v(this.f.pauseDrawdownPct),
      days: Number(v(this.f.days)),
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
    this.busy = true;
    this.paint();
    const err = await this.deps.start(r.body);
    this.busy = false;
    this.paint();
    if (!err) return;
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

// The one card that turns a paper bot on: the sample bot is suggested and every number is filled in.
// The person answers one question in dollars (how far may the paper account fall before the bot opens
// no more orders), says whether the bot asks first (A2) or runs by itself for 7 days (A3), and holds
// one button. Running by itself gives the limits together with the start; TradeGlot ID checks them
// against the money rules again. Another bot, or all the numbers, open the session form.
import { t } from "../../i18n";
import type { FormValues, Level } from "../../trader/auto-sessions";
import {
  amounts,
  pickSize,
  SIZES,
  sizeLimits,
  starterForm,
  type Funds,
  type Size,
} from "../../trader/bot-start";
import { RENEW_DAYS, type Caps } from "../../trader/mandates";
import { fmtMoney } from "../../trader/paper-math";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import { paperBadge, usd } from "./parts";

export interface StartCardDeps {
  caps: () => Caps;
  funds: () => Funds;
  start: (values: FormValues) => Promise<string | null>;
  /** Opens the session form with these values. */
  custom: (values: FormValues) => void;
  /** Puts the card away; not offered while there is no bot yet. */
  close: () => void;
}

const choice = (cls: string, onclick: () => void): HTMLButtonElement =>
  h("button", { type: "button", class: `auto-seg-item ${cls}`, "aria-pressed": "false", onclick });

export class StartCard {
  readonly el: HTMLElement;
  private want: Size = "low";
  private level: Level = "A2";
  private blocked = false;
  private busy = false;
  private readonly sizes = new Map<Size, HTMLButtonElement>();
  private readonly levels: Record<Level, HTMLButtonElement>;
  private readonly amountNote = h("p", { class: "auto-start-note muted" });
  private readonly levelNote = h("p", { class: "auto-start-note muted", "aria-live": "polite" });
  private readonly problem = h("p", { class: "alerts-problem", role: "alert" });
  private readonly hold: HoldButton;
  private readonly closeBtn: HTMLButtonElement;

  constructor(private readonly deps: StartCardDeps) {
    this.closeBtn = h(
      "button",
      { type: "button", class: "btn btn-ghost btn-small auto-card-close", onclick: deps.close },
      t("auto.view.close"),
    );
    for (const size of SIZES)
      this.sizes.set(
        size,
        choice("num", () => {
          this.want = size;
          this.paint();
        }),
      );
    const level = (l: Level) =>
      choice("", () => {
        this.level = l;
        this.paint();
      });
    this.levels = { A2: level("A2"), A3: level("A3") };
    this.levels.A2.textContent = t("auto.start.ask");
    this.levels.A3.textContent = t("auto.start.self", { n: RENEW_DAYS });
    this.hold = new HoldButton({
      label: t("auto.start.hold"),
      className: "auto-start",
      onFire: () => void this.send(),
    });
    const c = card("auto-quick", this.name(), paperBadge(), this.closeBtn);
    c.body.append(
      h("p", { class: "auto-start-note muted" }, t("auto.start.about")),
      h("h4", { class: "auto-start-q", id: "auto-start-q" }, t("auto.start.question")),
      h(
        "div",
        { class: "auto-seg", role: "group", "aria-labelledby": "auto-start-q" },
        ...this.sizes.values(),
      ),
      this.amountNote,
      h(
        "div",
        { class: "auto-seg", role: "group", "aria-label": t("auto.start.levelLabel") },
        this.levels.A2,
        this.levels.A3,
      ),
      this.levelNote,
      this.problem,
      this.hold.el,
      h("p", { class: "auto-start-note muted" }, t("auto.start.risk")),
      h(
        "button",
        {
          type: "button",
          class: "auto-link auto-custom",
          onclick: () => deps.custom(this.values()),
        },
        t("auto.start.custom"),
      ),
    );
    this.el = c.el;
    this.paint();
  }

  /** TradeGlot's stop-all switch: starting is refused while it is on. */
  setBlocked(on: boolean): void {
    this.blocked = on;
  }

  setClosable(on: boolean): void {
    this.closeBtn.hidden = !on;
  }

  private name(): string {
    return t("auto.start.name", { symbol: "XAUUSD", tf: "M15" });
  }

  private size(): Size | null {
    return pickSize(amounts(this.deps.caps(), this.deps.funds()), this.want);
  }

  private values(): FormValues {
    return starterForm(this.name(), this.size() ?? this.want, this.level, this.deps.caps());
  }

  paint(): void {
    const caps = this.deps.caps();
    const funds = this.deps.funds();
    const list = amounts(caps, funds);
    const size = this.size();
    const top = Math.max(funds.peak, funds.equity);
    for (const [k, b] of this.sizes) {
      const a = list.find((x) => x.size === k);
      b.hidden = !a;
      if (!a) continue;
      b.textContent = usd(a.usd);
      b.disabled = a.past;
      b.setAttribute("aria-pressed", String(k === size));
    }
    const l = sizeLimits(size ?? this.want, caps);
    const fallen = t("auto.start.fallen", { v: fmtMoney(top - funds.equity) });
    this.amountNote.dataset.state = size ? "ok" : "past";
    this.amountNote.textContent = !size
      ? `${fallen} ${t("auto.start.allPast")}`
      : [
          list.some((a) => a.past) ? `${fallen} ${t("auto.start.somePast")}` : "",
          t("auto.start.amountNote", {
            top: fmtMoney(top),
            risk: fmtMoney((funds.equity * l.riskPct) / 100),
            day: fmtMoney((funds.equity * l.dailyLossPct) / 100),
          }),
        ]
          .filter(Boolean)
          .join(" ");
    for (const k of ["A2", "A3"] as const)
      this.levels[k].setAttribute("aria-pressed", String(k === this.level));
    this.levelNote.textContent =
      this.level === "A3" ? t("auto.start.selfNote", { n: RENEW_DAYS }) : t("auto.start.askNote");
    this.hold.setDisabled(this.blocked || this.busy || !size);
    this.hold.setLabel(t(this.busy ? "auto.form.starting" : "auto.start.hold"));
  }

  private async send(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.problem.textContent = "";
    this.paint();
    const err = await this.deps.start(this.values());
    this.busy = false;
    this.problem.textContent = err ?? "";
    this.paint();
  }
}

// Suggestion detail of the market table: side, score, age, why, the order plan sized by the person's money rules, the
// paper gate's answer, and Open chart, Set alert, Fill ticket. Fill ticket only fills the paper
// ticket; the person still holds the send button. Footer: partner analytics, not advice.
import { unitsPerLot, type Draft } from "@glot-studio/paper";
import { t } from "../../i18n";
import { liveMarket, sourceName } from "../../run/live";
import { fmtLots, fmtPrice } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import type { ScoreStatus } from "../../trader/score-feed";
import {
  ageMinutes,
  orderTypeFor,
  planFor,
  signalState,
  type Plan,
  type Signal,
} from "../../trader/scores";
import { clear, h } from "../dom";
import { firstFailure } from "../ticket/gate-box";
import { hiddenText, sideBadge, stateBadge } from "./badges";

export interface Pick {
  value: string;
  /** Paper symbol, e.g. `BTCUSDT`. */
  symbol: string;
  signal: Signal | null;
  last: number | null;
}

export interface DetailActions {
  openChart: (p: Pick) => void;
  setAlert: (p: Pick) => void;
  fill: (p: Pick, draft: Omit<Draft, "source">) => void;
}

function row(label: string, value: string, dir?: "up" | "down"): HTMLElement {
  return h(
    "div",
    { class: "mk-plan-row" },
    h("dt", {}, label),
    h("dd", { class: "num", ...(dir ? { "data-dir": dir } : {}) }, value),
  );
}

export class SuggestionDetail {
  readonly el = h("aside", { class: "mk-detail", "aria-labelledby": "mk-detail-title" });
  private pick: Pick | null = null;

  constructor(
    private readonly session: PaperSession,
    private readonly actions: DetailActions,
  ) {}

  get current(): Pick | null {
    return this.pick;
  }

  show(pick: Pick | null, status: ScoreStatus): void {
    this.pick = pick;
    const focused = [...this.el.querySelectorAll<HTMLElement>("button")].find(
      (b) => b === document.activeElement,
    )?.className;
    clear(this.el);
    const s = pick?.signal ?? null;
    const title = t("market.detail.title", { symbol: pick?.symbol ?? "–", tf: s?.tf || "M15" });
    this.el.append(h("h2", { id: "mk-detail-title", class: "mk-detail-title" }, title));
    const body = h("div", { class: "mk-detail-body" });
    this.el.append(body);
    const hidden = status === "loading" ? t("market.hidden.loading") : hiddenText(status);
    if (hidden) body.append(h("p", { class: "mk-detail-note muted" }, hidden));
    else if (!pick)
      body.append(h("p", { class: "mk-detail-note muted" }, t("market.detail.empty")));
    else if (!s)
      body.append(
        h("p", { class: "mk-detail-note muted" }, t("market.detail.none", { symbol: pick.symbol })),
      );
    else this.signal(body, pick, s);
    this.el.append(h("p", { class: "mk-detail-foot muted" }, t("market.detail.foot")));
    if (focused) this.el.querySelector<HTMLElement>(`button[class="${focused}"]`)?.focus();
  }

  private signal(body: HTMLElement, pick: Pick, s: Signal): void {
    const scale = this.session.scale(pick.symbol);
    const state = signalState(s, pick.last);
    const age = ageMinutes(s, Date.now());
    const when =
      age !== null
        ? t("market.detail.age", { n: age })
        : t("market.detail.bar", { time: new Date(s.time * 1000).toISOString().slice(11, 16) });
    body.append(
      h(
        "div",
        { class: "mk-detail-score" },
        sideBadge(s),
        h("span", { class: "mk-big num" }, String(s.score)),
        h("span", { class: "muted" }, t("market.detail.range", { age: when })),
        stateBadge(state),
      ),
    );
    if (s.strategy)
      body.append(
        h(
          "p",
          { class: "mk-detail-strategy muted" },
          t("market.detail.strategy", { code: s.strategy }),
        ),
      );
    if (s.reasons.length)
      body.append(
        h("h3", { class: "mk-detail-head" }, t("market.detail.why")),
        h("ul", { class: "mk-why" }, ...s.reasons.map((r) => h("li", {}, r))),
      );
    const units = unitsPerLot(pick.symbol);
    const account = this.session.account;
    const plan = planFor(s, account.rules, units, account.equity());
    const stopDir = s.side === "BUY" ? "down" : "up";
    body.append(
      h("h3", { class: "mk-detail-head" }, t("market.detail.plan")),
      h(
        "dl",
        { class: "mk-plan" },
        ...this.sourceRows(pick.value),
        row(t("market.detail.entry"), fmtPrice(s.entry, scale)),
        row(t("market.detail.stop"), s.sl === null ? "–" : fmtPrice(s.sl, scale), stopDir),
        row(
          t("market.detail.target"),
          s.tp === null ? "–" : fmtPrice(s.tp, scale),
          stopDir === "down" ? "up" : "down",
        ),
        row(t("market.detail.lots"), this.lotsText(plan)),
      ),
    );
    const draft = this.draftOf(pick, s, plan, state);
    if (draft) {
      const gate = account.check({ ...draft, source: "partner" });
      const text = gate.ok ? t("market.detail.gateOk") : (firstFailure(gate, scale) ?? "");
      body.append(h("p", { class: "mk-gate", "data-ok": String(gate.ok), role: "status" }, text));
    }
    body.append(this.buttons(pick, draft));
  }

  /** Whose price the plan and the chart use, and where Fill ticket sends the order. */
  private sourceRows(value: string): HTMLElement[] {
    const m = liveMarket(value);
    if (!m) return [];
    const venue = sourceName(m.source);
    return [
      row(t("market.detail.source"), venue),
      row(t("market.detail.receiver"), t("market.detail.receiverValue", { venue })),
    ];
  }

  private lotsText(plan: Plan): string {
    if (plan.lots === null || plan.riskPct === null) return t("market.detail.noLots");
    return t("market.detail.lotsValue", {
      lots: fmtLots(plan.lots),
      pct: plan.riskPct.toFixed(2),
    });
  }

  private draftOf(
    pick: Pick,
    s: Signal,
    plan: Plan,
    state: ReturnType<typeof signalState>,
  ): Omit<Draft, "source"> | null {
    if (plan.lots === null) return null;
    const type = orderTypeFor(s, state, pick.last);
    return {
      symbol: pick.symbol,
      side: s.side,
      type,
      lots: plan.lots,
      ...(type === "market" ? {} : { price: s.entry }),
      ...(s.sl === null ? {} : { sl: s.sl }),
      ...(s.tp === null ? {} : { tp: s.tp }),
    };
  }

  private buttons(pick: Pick, draft: Omit<Draft, "source"> | null): HTMLElement {
    const btn = (cls: string, label: string, fn: () => void, off = false, hint?: string) =>
      h(
        "button",
        {
          type: "button",
          class: `btn ${cls}`,
          disabled: off,
          ...(hint ? { title: hint } : {}),
          onclick: fn,
        },
        label,
      );
    return h(
      "div",
      { class: "mk-detail-actions" },
      btn("mk-open-chart", t("market.detail.openChart"), () => this.actions.openChart(pick)),
      btn("mk-set-alert", t("market.detail.setAlert"), () => this.actions.setAlert(pick)),
      btn(
        "btn-primary mk-fill",
        t("market.detail.fill"),
        () => draft && this.actions.fill(pick, draft),
        !draft,
        t("market.detail.fillHint"),
      ),
    );
  }
}

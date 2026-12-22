// A2 proposal cards"): one card per pending proposal with the side (buy blue, sell orange), lots, symbol,
// entry, stop, target, risk, who proposed it, the reason, the gate's verdict and a countdown to
// expiry; Reject, and Approve behind a 1 s hold. Shown in Automation and in the Inbox. Approving
// fills on the paper account on TradeGlot's servers; nothing reaches a venue or broker.
import { t, type MessageKey } from "../../i18n";
import type { ProposalFeed } from "../../trader/proposal-feed";
import { fmtDecimal, fmtLotsOf, leftText, type Proposal } from "../../trader/proposals";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import { toast } from "../toast";
import { badge, paperBadge, pct } from "./parts";

const SOURCE: Record<string, MessageKey> = {
  bot: "prop.source.bot",
  partner: "prop.source.partner",
  assistant: "prop.source.assistant",
  tradingview: "prop.source.tradingview",
};

function details(p: Proposal): string {
  const o = p.order;
  const parts = [t("prop.stop", { price: fmtDecimal(o.stop) })];
  if (o.target) parts.push(t("prop.target", { price: fmtDecimal(o.target) }));
  const risk = p.gate.riskPct ?? o.riskPct;
  if (risk !== null) parts.push(t("prop.risk", { pct: pct(risk) }));
  return parts.join(" · ");
}

function gateLine(p: Proposal): HTMLElement {
  const first = p.gate.reasons[0];
  return h(
    "p",
    { class: "prop-gate", "data-ok": String(p.gate.ok) },
    p.gate.ok ? t("prop.gateOk") : t("prop.gateNo", { reason: first?.message ?? "" }),
  );
}

export class ProposalCards {
  readonly el: HTMLElement;
  private readonly list = h("div", { class: "prop-list" });
  private readonly problems = new Map<string, string>();
  private readonly busy = new Set<string>();
  private tick: ReturnType<typeof setInterval> | undefined;

  /** `cls` names the card (unique per place: Automation or Inbox). */
  constructor(
    private readonly feed: ProposalFeed,
    cls: string,
  ) {
    const c = card(`prop-card-box ${cls}`, t("prop.title"));
    c.body.append(this.list);
    this.el = c.el;
    feed.subscribe(() => this.paint());
    this.paint();
  }

  private paint(): void {
    const list = this.feed.pending;
    this.el.hidden = this.feed.available !== true || !this.feed.pending.length;
    if (!list.length) {
      this.list.replaceChildren(h("p", { class: "auto-empty muted" }, t("prop.empty")));
    } else this.list.replaceChildren(...list.map((p) => this.cardOf(p)));
    if (list.length && !this.tick) this.tick = setInterval(() => this.count(), 1000);
    if (!list.length && this.tick) {
      clearInterval(this.tick);
      this.tick = undefined;
    }
    this.count();
  }

  /** Updates every countdown; an expired card's buttons turn off until the next read. */
  private count(): void {
    const now = Date.now();
    for (const el of this.list.querySelectorAll<HTMLElement>(".prop-item")) {
      const at = Number(el.dataset.expires);
      const time = el.querySelector("time")!;
      const left = leftText(at, now);
      if (time.textContent !== left) time.textContent = left;
      if (at <= now && el.dataset.expired !== "true") {
        el.dataset.expired = "true";
        el.querySelector(".prop-left-label")!.textContent = t("prop.expired");
        for (const b of el.querySelectorAll("button")) b.disabled = true;
      }
    }
  }

  private cardOf(p: Proposal): HTMLElement {
    const side = p.side === "BUY" ? "buy" : "sell";
    const busy = this.busy.has(p.id);
    const reject = h(
      "button",
      { type: "button", class: "btn prop-reject", disabled: busy },
      t("prop.reject"),
    );
    reject.addEventListener("click", () => void this.decide(p, "reject"));
    const approve = new HoldButton({
      label: t("prop.approve"),
      ms: 1000,
      className: "prop-approve",
      onFire: () => void this.decide(p, "approve"),
    });
    approve.setDisabled(busy);
    const line = t(side === "buy" ? "prop.lineBuy" : "prop.lineSell", {
      lots: fmtLotsOf(p.order.lots),
      symbol: p.symbol,
      price: fmtDecimal(p.order.entry),
    });
    return h(
      "article",
      {
        class: "prop-item",
        "data-proposal": p.id,
        "data-side": side,
        "data-expires": String(p.expiresAt),
        "aria-label": line,
      },
      h(
        "div",
        { class: "prop-main" },
        h(
          "p",
          { class: "prop-line" },
          h("span", { class: "prop-side", "data-side": side }, line),
          " ",
          badge(
            "decider",
            t(SOURCE[p.clientId === "tradingview" ? p.clientId : p.source] ?? "prop.source.bot"),
          ),
          " ",
          paperBadge(),
        ),
        h("p", { class: "prop-details num" }, details(p)),
        p.reason ? h("p", { class: "prop-reason muted" }, t("prop.why", { reason: p.reason })) : "",
        gateLine(p),
        h(
          "p",
          { class: "prop-left muted" },
          h("span", { class: "prop-left-label" }, t("prop.expiresIn")),
          " ",
          h("time", { class: "num" }),
        ),
        h(
          "p",
          { class: "alerts-problem prop-problem", role: "alert" },
          this.problems.get(p.id) ?? "",
        ),
      ),
      h("div", { class: "prop-buttons" }, reject, approve.el),
    );
  }

  private async decide(p: Proposal, what: "approve" | "reject"): Promise<void> {
    this.busy.add(p.id);
    this.problems.delete(p.id);
    this.paint();
    const r = await this.feed.decide(p.id, what);
    this.busy.delete(p.id);
    if ("ok" in r) {
      toast(
        what === "reject"
          ? t("prop.done.reject")
          : r.price
            ? t("prop.done.approvePrice", { price: fmtDecimal(r.price) })
            : t("prop.done.approve"),
      );
    } else if (r.gone) toast(t(r.key, r.vars));
    else this.problems.set(p.id, t(r.key, r.vars));
    this.paint();
  }
}

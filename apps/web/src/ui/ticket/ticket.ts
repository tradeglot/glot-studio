// Order ticket, paper only: the right
// column of the Market section. Every draft goes through the one gate (`PaperAccount.check`); the
// send button is a 0.5 s hold and stays disabled with the first failing reason while the gate
// fails. Lots and risk are linked through the stop distance. One press sets a stop (in ATRs of the
// chart), a target (times the risk) or a risk (part of the person's own limit); what is being
// written shows on the chart (`trader/draft-lines.ts`). Nothing here can reach a venue or a
// broker: `place` is the paper account's own method.
import {
  marketEntry,
  onLossSide,
  unitsPerLot,
  type Draft,
  type GateResult,
  type Side,
  type Source,
} from "@glot-studio/paper";
import { t } from "../../i18n";
import {
  fmtDistance,
  fmtLots,
  fmtMoney,
  fmtPrice,
  lotsForRisk,
  moneyAt,
  parseNum,
  riskPctFor,
  roundLots,
} from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import {
  DEFAULT_ATR,
  STOP_ATRS,
  TARGET_RS,
  atrOf,
  rewardRatio,
  riskChoices,
  stopAt,
  targetAt,
  type Range,
} from "../../trader/ticket-quick";
import { h } from "../dom";
import { toast } from "../toast";
import { firstFailure } from "./gate-box";
import { buildTicketDom, type TicketDom, type TicketType } from "./ticket-dom";

const DEFAULT_LOTS = "0.01";

/** What a command fills in (`trader/command.ts`). */
export interface TicketFill {
  side: Side;
  type: TicketType;
  lots: number;
  price?: number | null;
  sl?: number | null;
  tp?: number | null;
  /** Who made the draft; the assistant when not given. */
  source?: Source;
}

interface Computed {
  symbol: string;
  draft: Draft;
  gate: GateResult;
  scale: number;
}

export class Ticket {
  readonly dom: TicketDom;
  private side: Side = "BUY";
  private type: TicketType = "market";
  /** The field that leads when lots and risk disagree. */
  private lead: "lots" | "risk" = "lots";
  private now: Computed | null = null;
  /** Who filled the ticket: the assistant until the person edits a field. */
  private source: Source = "me";
  /** Shows the ticket where it is folded away (the tablet sheet, `ticket-sheet.ts`). */
  reveal: () => void = () => {};
  /** A level was set since the last send or clear: the draft shows on the chart. */
  private touched = false;
  private readonly draftSubs: (() => void)[] = [];
  private shownDraft = "";
  private shownRisks = "";

  constructor(
    private readonly session: PaperSession,
    /** Bars of the ticket's symbol on the chart, for stops in ATRs; none while they load. */
    private readonly bars: () => readonly Range[] = () => [],
  ) {
    this.dom = buildTicketDom(() => this.send());
    this.dom.lots.value = DEFAULT_LOTS;
    this.buildQuick();
    this.bind();
    session.subscribe(() => this.update());
    this.update();
  }

  get el(): HTMLElement {
    return this.dom.el;
  }

  setSide(side: Side): void {
    this.side = side;
    this.update();
  }

  /** The order being written, while it has levels to show on the chart; null otherwise. */
  get drafting(): Draft | null {
    return this.touched && this.now ? this.now.draft : null;
  }

  /** Called when the draft shown on the chart changes. */
  onDraft(fn: () => void): void {
    this.draftSubs.push(fn);
  }

  /** Writes a level (a line dragged on the chart), at the symbol's decimals. */
  setLevel(name: "price" | "sl" | "tp", value: number): void {
    if (!this.now) return;
    this.dom.hold.cancel();
    this.dom[name].value = fmtPrice(value, this.now.scale);
    this.touched = true;
    this.source = "me";
    this.update();
  }

  /** Back to an empty market ticket (Esc). */
  clear(): void {
    const d = this.dom;
    d.hold.cancel();
    d.lots.value = DEFAULT_LOTS;
    for (const el of [d.risk, d.sl, d.tp, d.price]) el.value = "";
    this.type = "market";
    this.lead = "lots";
    this.source = "me";
    this.touched = false;
    this.update();
  }

  /** Fills the ticket from a typed or spoken command and focuses it; it never sends. */
  fill(c: TicketFill, scale: number): void {
    const d = this.dom;
    d.hold.cancel();
    this.side = c.side;
    this.type = c.type;
    this.lead = "lots";
    this.source = c.source ?? "assistant";
    d.lots.value = fmtLots(c.lots);
    d.risk.value = "";
    const put = (el: HTMLInputElement, v: number | null | undefined) =>
      (el.value = v === null || v === undefined ? "" : fmtPrice(v, scale));
    put(d.price, c.price);
    put(d.sl, c.sl);
    put(d.tp, c.tp);
    this.touched = true;
    this.update();
    this.reveal();
    d.lots.focus();
  }

  /** Buttons for the one-press stops and targets; the risk ones follow the money rules. */
  private buildQuick(): void {
    const d = this.dom;
    for (const n of STOP_ATRS)
      d.quickStop.append(
        this.quick(`${n} ATR`, t("trader.ticket.stopAtr", { n }), () => this.quickStop(n)),
      );
    for (const n of TARGET_RS)
      d.quickTarget.append(
        this.quick(`${n}R`, t("trader.ticket.targetR", { n }), () => this.quickTarget(n)),
      );
  }

  private quick(text: string, label: string, run: () => void): HTMLButtonElement {
    return h(
      "button",
      {
        type: "button",
        class: "ticket-chip",
        "aria-label": label,
        title: label,
        onclick: () => {
          this.dom.hold.cancel();
          this.source = "me";
          run();
        },
      },
      text,
    );
  }

  private entry(): number | null {
    if (!this.now) return null;
    if (this.type !== "market") return parseNum(this.dom.price.value);
    return marketEntry(this.side, this.session.account.quote(this.now.symbol));
  }

  /** Sets the stop `n` ATRs from the entry; false (with the reason shown) when it cannot. */
  private quickStop(n: number): boolean {
    const entry = this.entry();
    const atr = atrOf(this.bars());
    const stop =
      entry === null || atr === null ? null : stopAt(this.side, entry, atr * n, this.now!.scale);
    if (stop === null) {
      toast(t(entry === null ? "trader.gate.noPrice" : "trader.ticket.noAtr"), "problem");
      return false;
    }
    this.setLevel("sl", stop);
    return true;
  }

  /** A stop on the loss side, setting the default one when there is none or it is wrong. */
  private needStop(): number | null {
    const good = () => {
      const entry = this.entry();
      const sl = parseNum(this.dom.sl.value);
      return entry !== null && sl !== null && onLossSide(this.side, entry, sl) ? sl : null;
    };
    return good() ?? (this.quickStop(DEFAULT_ATR) ? good() : null);
  }

  private quickTarget(r: number): void {
    const sl = this.needStop();
    const entry = this.entry();
    if (sl === null || entry === null) return;
    const target = targetAt(this.side, entry, sl, r, this.now!.scale);
    if (target !== null) this.setLevel("tp", target);
  }

  /** Sizes the order for `pct` of equity, held at the most lots the money rules allow. */
  private quickRisk(pct: number): void {
    if (this.needStop() === null) return;
    this.dom.risk.value = pct.toFixed(2);
    this.lead = "risk";
    this.update();
    const max = this.session.account.rules.maxLots;
    if (!this.now || this.now.draft.lots <= max) return;
    this.dom.lots.value = fmtLots(max);
    this.lead = "lots";
    this.update();
    toast(t("trader.ticket.lotsCapped", { lots: fmtLots(max) }));
  }

  private renderRisks(): void {
    const choices = riskChoices(this.session.account.rules.maxRiskPct);
    const key = choices.join();
    if (key === this.shownRisks) return;
    this.shownRisks = key;
    this.dom.quickRisk.replaceChildren(
      h("span", { class: "ticket-label", "aria-hidden": "true" }, t("trader.ticket.riskRow")),
      ...choices.map((n) =>
        this.quick(`${n}%`, t("trader.ticket.riskPct", { n }), () => this.quickRisk(n)),
      ),
    );
  }

  /** Tells the chart when what it shows of the draft changed. */
  private announce(): void {
    const d = this.drafting;
    const key = d ? [d.symbol, d.side, d.price, d.sl, d.tp].join() : "";
    if (key === this.shownDraft) return;
    this.shownDraft = key;
    for (const fn of this.draftSubs) fn();
  }

  private bind(): void {
    const d = this.dom;
    d.sell.addEventListener("click", () => this.setSide("SELL"));
    d.buy.addEventListener("click", () => this.setSide("BUY"));
    for (const b of d.types)
      b.addEventListener("click", () => {
        this.type = b.dataset.type as TicketType;
        this.update();
      });
    d.lots.addEventListener("input", () => ((this.lead = "lots"), this.update()));
    d.risk.addEventListener("input", () => ((this.lead = "risk"), this.update()));
    for (const el of [d.sl, d.tp, d.price])
      el.addEventListener("input", () => ((this.touched = true), this.update()));
    const stepBy = (dir: number) => {
      const n = parseNum(d.lots.value) ?? 0;
      d.lots.value = fmtLots(roundLots(Math.round((n + dir * 0.01) * 100) / 100));
      this.lead = "lots";
      this.update();
    };
    d.minus.addEventListener("click", () => stepBy(-1));
    d.plus.addEventListener("click", () => stepBy(1));
    d.form.addEventListener("input", () => (this.source = "me"));
    d.form.addEventListener("keydown", (e) => this.formKey(e));
    d.form.addEventListener("keyup", (e) => {
      if (e.key === "Enter" && e.target !== d.hold.button) d.hold.cancel();
    });
  }

  /** Enter held in a field sends like the button; Esc clears. */
  private formKey(e: KeyboardEvent): void {
    const d = this.dom;
    if (e.key === "Escape") {
      e.preventDefault();
      this.clear();
      return;
    }
    if (e.key !== "Enter" || e.target === d.hold.button || e.repeat) return;
    if (!(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (this.now?.gate.ok) d.hold.start();
    // A draft the gate refuses is still offered to it, so the refusal lands in the journal.
    else if (this.now) this.send();
  }

  private send(): void {
    const c = this.now;
    if (!c) return;
    const res = this.session.account.place(c.draft);
    if (!res.ok) {
      toast(firstFailure(res.gate, c.scale) ?? t("trader.ticket.blocked"), "problem");
      return;
    }
    this.touched = false;
    this.announce();
    const pos = this.session.account.state().positions.find((p) => p.id === res.id);
    const vars = {
      side: t(c.draft.side === "BUY" ? "trader.buy" : "trader.sell"),
      lots: fmtLots(c.draft.lots),
      symbol: c.symbol,
      price: fmtPrice(res.gate.entry, c.scale),
    };
    if (c.draft.type === "market") {
      const key = pos?.basis === "reference" ? "trader.ticket.filledRef" : "trader.ticket.filled";
      toast(t(key, vars));
    } else {
      toast(t("trader.ticket.placed", { ...vars, type: t(`trader.ticket.type.${c.draft.type}`) }));
    }
  }

  /** Recomputes the draft, the gate and every shown value. Never rewrites the focused field. */
  update(): void {
    const d = this.dom;
    const symbol = this.session.ticketSymbol;
    const units = symbol ? unitsPerLot(symbol) : null;
    d.viewOnly.hidden = Boolean(symbol && units !== null);
    d.form.hidden = !d.viewOnly.hidden;
    if (!symbol || units === null) {
      d.viewOnly.textContent = t(symbol ? "trader.ticket.viewOnly" : "trader.ticket.pickLive");
      this.now = null;
      d.hold.setDisabled(true);
      this.announce();
      return;
    }
    const account = this.session.account;
    const scale = this.session.scale(symbol);
    const quote = account.quote(symbol);
    const sideNow = (s: Side) => marketEntry(s, quote);
    d.sell.querySelector(".ticket-side-price")!.textContent = fmtPrice(sideNow("SELL"), scale);
    d.buy.querySelector(".ticket-side-price")!.textContent = fmtPrice(sideNow("BUY"), scale);
    d.refNote.hidden = !quote || (quote.bid !== null && quote.ask !== null);
    for (const b of [d.sell, d.buy])
      b.setAttribute("aria-pressed", String(b.dataset.side === this.side));
    for (const b of d.types) b.setAttribute("aria-pressed", String(b.dataset.type === this.type));
    d.priceField.hidden = this.type === "market";

    const entry = this.type === "market" ? sideNow(this.side) : parseNum(d.price.value);
    const sl = parseNum(d.sl.value);
    const tp = parseNum(d.tp.value);
    const equity = account.equity();
    if (this.lead === "risk") {
      const lots = lotsForRisk(parseNum(d.risk.value), entry, sl, units, equity);
      if (lots !== null && document.activeElement !== d.lots) d.lots.value = fmtLots(lots);
    }
    const lots = parseNum(d.lots.value);
    if (this.lead === "lots" || sl === null) {
      const pct = riskPctFor(entry, sl, lots, units, equity);
      if (document.activeElement !== d.risk) d.risk.value = pct === null ? "" : pct.toFixed(2);
    }
    const draft: Draft = {
      symbol,
      side: this.side,
      type: this.type,
      lots: lots ?? 0,
      price: this.type === "market" ? undefined : (parseNum(d.price.value) ?? undefined),
      sl: sl ?? undefined,
      tp: tp ?? undefined,
      source: this.source,
    };
    const gate = account.check(draft);
    this.now = { symbol, draft, gate, scale };
    this.render(entry, sl, tp, units, lots);
    this.renderRisks();
    this.announce();
  }

  private render(
    entry: number | null,
    sl: number | null,
    tp: number | null,
    units: number,
    lots: number | null,
  ): void {
    const d = this.dom;
    const { gate, scale, symbol, draft } = this.now!;
    d.slDist.textContent = sl === null || entry === null ? "" : fmtDistance(sl - entry, scale);
    d.tpDist.textContent = tp === null || entry === null ? "" : fmtDistance(tp - entry, scale);
    d.gate.render(gate, scale);
    const loss = moneyAt(this.side, entry, sl, lots, units);
    const gain = moneyAt(this.side, entry, tp, lots, units);
    d.maxLoss.textContent = t("trader.ticket.maxLoss", { amount: fmtMoney(loss, true) });
    d.gain.textContent = t("trader.ticket.gain", { amount: fmtMoney(gain, true) });
    d.maxLoss.hidden = loss === null;
    d.gain.hidden = gain === null;
    const ratio = rewardRatio(loss, gain);
    d.ratio.textContent = ratio === null ? "" : t("trader.ticket.ratio", { r: ratio.toFixed(1) });
    const failed = firstFailure(gate, scale);
    d.hold.setDisabled(failed !== null);
    const action = t(draft.side === "BUY" ? "trader.buy" : "trader.sell");
    d.hold.setLabel(
      failed ?? t("trader.ticket.hold", { side: action, lots: fmtLots(draft.lots), symbol }),
    );
    d.hold.button.dataset.side = draft.side;
  }
}

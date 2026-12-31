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
  type Side,
  type Source,
} from "@glot-studio/paper";
import { t } from "../../i18n";
import {
  fmtLots,
  fmtPrice,
  lotsForRisk,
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
  pendingAt,
  riskChoices,
  stopAt,
  targetAt,
  type Range,
} from "../../trader/ticket-quick";
import { h } from "../dom";
import { toast } from "../toast";
import { firstFailure } from "./gate-box";
import { buildTicketDom, type TicketDom, type TicketType } from "./ticket-dom";
import { renderTicket, type Computed } from "./ticket-render";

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
  /** Takes a draft for the person's own account while one is in use; true when it did. */
  divert: ((c: TicketFill) => boolean) | null = null;
  /** A level was set since the last send or clear: the draft shows on the chart. */
  private touched = false;
  private readonly draftSubs: (() => void)[] = [];
  /** Levels a button wrote, in ATRs and Rs: they follow the side and the order price. */
  private stopAtr: number | null = null;
  private targetR: number | null = null;
  /** The order price is the suggested one: nobody typed or dragged it. */
  private autoPrice = true;
  /** Symbol the levels were written for; they mean nothing on another one. */
  private levelsOf: string | null = null;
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

  /** The price and the bars a suggested stop needs are there. */
  get ready(): boolean {
    return this.now !== null && this.entry() !== null && atrOf(this.bars()) !== null;
  }

  setSide(side: Side): void {
    this.side = side;
    this.relevel();
    this.update();
  }

  /**
   * Sell or Buy pressed on the ticket: picks the side and, when the money rules ask for a stop and
   * there is none, writes a suggested one, so the press leads to an order that can be sent. The
   * send button lights up to show the next step; sending still needs the hold.
   */
  pickSide(side: Side): void {
    this.dom.hold.cancel();
    this.source = "me";
    this.setSide(side);
    if (!this.now) return;
    const { rules, free } = this.session.account;
    const needsStop = rules.requireStop && !free && !this.dom.sl.value.trim();
    // Without a price yet the send button says so; the next press tries again.
    if (needsStop && this.entry() !== null && !this.quickStop(DEFAULT_ATR)) this.dom.sl.focus();
    const hold = this.dom.hold.el;
    hold.classList.remove("ticket-pulse");
    void hold.offsetWidth; // starts the animation again on every press
    hold.classList.add("ticket-pulse");
  }

  /** Limit and stop orders start from the market price instead of an empty field. */
  private setType(type: TicketType): void {
    this.dom.hold.cancel();
    this.type = type;
    if (type !== "market") this.touched = true;
    this.relevel();
    this.update();
  }

  /** Writes the suggested order price while nobody typed one. */
  private seedPrice(): void {
    const symbol = this.session.ticketSymbol;
    if (this.type === "market" || !this.autoPrice || !symbol) return;
    const now = marketEntry(this.side, this.session.account.quote(symbol));
    if (now === null) return;
    const scale = this.session.scale(symbol);
    const price = pendingAt(this.side, this.type, now, atrOf(this.bars()), scale);
    this.dom.price.value = price === null ? "" : fmtPrice(price, scale);
  }

  /** Levels written by a button move with the side and the order price; typed ones stay. */
  private relevel(): void {
    this.seedPrice();
    if (!this.now || this.entry() === null) return;
    const { stopAtr, targetR } = this;
    if (stopAtr !== null) this.quickStop(stopAtr);
    if (targetR !== null) this.quickTarget(targetR);
  }

  /** Empties the levels; `price` too, back to the suggested one. */
  private dropLevels(): void {
    for (const el of [this.dom.sl, this.dom.tp, this.dom.price]) el.value = "";
    this.stopAtr = this.targetR = null;
    this.autoPrice = true;
    this.touched = false;
  }

  /** The person set a level: it no longer follows the buttons. */
  private own(name: "price" | "sl" | "tp"): void {
    if (name === "sl") this.stopAtr = null;
    else if (name === "tp") this.targetR = null;
    else this.autoPrice = false;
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
    this.own(name);
    this.touched = true;
    this.source = "me";
    this.update();
  }

  /** Back to an empty market ticket (Esc). */
  clear(): void {
    const d = this.dom;
    d.hold.cancel();
    d.lots.value = DEFAULT_LOTS;
    d.risk.value = "";
    this.dropLevels();
    this.type = "market";
    this.lead = "lots";
    this.source = "me";
    this.update();
  }

  /** Fills the ticket from a typed or spoken command and focuses it; it never sends. */
  fill(c: TicketFill, scale: number): void {
    const d = this.dom;
    d.hold.cancel();
    if (this.divert?.(c)) return this.reveal();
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
    this.stopAtr = this.targetR = null;
    this.autoPrice = d.price.value === "";
    this.levelsOf = this.session.ticketSymbol;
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
        this.quick(`${n} ATR`, t("trader.ticket.stopAtr", { n }), () => this.quickStop(n), n),
      );
    for (const n of TARGET_RS)
      d.quickTarget.append(
        this.quick(`${n}R`, t("trader.ticket.targetR", { n }), () => this.quickTarget(n), n),
      );
  }

  private quick(text: string, label: string, run: () => void, n?: number): HTMLButtonElement {
    return h(
      "button",
      {
        type: "button",
        class: "ticket-chip",
        "aria-label": label,
        title: label,
        ...(n === undefined ? {} : { "data-n": String(n), "aria-pressed": "false" }),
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
      const noEntry =
        this.type === "market" ? "trader.gate.noPrice" : "trader.gate.pendingPrice.badPrice";
      toast(t(entry === null ? noEntry : "trader.ticket.noAtr"), "problem");
      return false;
    }
    this.setLevel("sl", stop);
    this.stopAtr = n;
    this.update();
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
    if (target === null) return;
    this.setLevel("tp", target);
    this.targetR = r;
    this.update();
  }

  /** Sizes the order for `pct` of equity, held at the most lots the money rules allow. */
  private quickRisk(pct: number): void {
    if (this.needStop() === null) return;
    this.dom.risk.value = pct.toFixed(2);
    this.lead = "risk";
    this.update();
    const max = this.session.account.rules.maxLots;
    if (!this.now || this.session.account.free || this.now.draft.lots <= max) return;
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
    for (const b of d.mode)
      b.addEventListener("click", () => {
        d.hold.cancel();
        this.session.setFree(b.dataset.free === "true");
      });
    d.sell.addEventListener("click", () => this.pickSide("SELL"));
    d.buy.addEventListener("click", () => this.pickSide("BUY"));
    for (const b of d.types)
      b.addEventListener("click", () => this.setType(b.dataset.type as TicketType));
    d.lots.addEventListener("input", () => ((this.lead = "lots"), this.update()));
    d.risk.addEventListener("input", () => ((this.lead = "risk"), this.update()));
    for (const name of ["sl", "tp", "price"] as const)
      d[name].addEventListener("input", () => {
        this.own(name);
        this.touched = true;
        this.update();
      });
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
    if (this.levelsOf !== symbol) {
      if (this.levelsOf !== null) {
        d.hold.cancel();
        this.dropLevels();
      }
      this.levelsOf = symbol;
    }
    if (!d.price.value) this.seedPrice();
    const account = this.session.account;
    const scale = this.session.scale(symbol);
    const quote = account.quote(symbol);
    const sideNow = (s: Side) => marketEntry(s, quote);
    d.sell.querySelector(".ticket-side-price")!.textContent = fmtPrice(sideNow("SELL"), scale);
    d.buy.querySelector(".ticket-side-price")!.textContent = fmtPrice(sideNow("BUY"), scale);
    d.refNote.hidden = !quote || (quote.bid !== null && quote.ask !== null);
    for (const b of [d.sell, d.buy])
      b.setAttribute("aria-pressed", String(b.dataset.side === this.side));
    const { free } = account;
    for (const b of d.mode) b.setAttribute("aria-pressed", String(b.dataset.free === String(free)));
    d.freeNote.hidden = !free;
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
    const { stopAtr, targetR } = this;
    renderTicket(d, this.now, { entry, sl, tp, units, lots, stopAtr, targetR });
    this.renderRisks();
    this.announce();
  }
}

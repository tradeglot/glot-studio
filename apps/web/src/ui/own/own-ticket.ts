// The order ticket while one of the person's own accounts is in use (`trader/active-account.ts`): it
// takes the place of the paper ticket in the same column. On an MT5 demo account each order needs its own
// hold and is sent once. On a real account the gold buttons only open the page on TradeGlot ID where
// the person reviews this one order and signs it. The price shown is the account's own; when only the
// chart's price is known, it is named as such.
import { formatPrice } from "../../backtest/format";
import { getLang, t, type MessageKey } from "../../i18n";
import type { ActiveAccount } from "../../trader/active-account";
import { levelOf, readMt5Order, type Mt5Order } from "../../trader/mt5-login";
import {
  brokerSymbol,
  lotsByRisk,
  signMt5Url,
  titleOf,
  whyNoOrders,
  type OwnAccount,
  type Side,
} from "../../trader/own-accounts";
import { signOrderUrl } from "../../trader/pass-accounts";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { toast } from "../toast";
import type { TicketFill } from "../ticket/ticket";
import type { TicketType } from "../ticket/ticket-dom";
import { moneyBadge } from "./parts";

const HOLD_MS = 800;
const OLD_MS = 5 * 60_000;
const TYPES: TicketType[] = ["market", "limit", "stop"];

export interface OwnTicketDeps {
  store: ActiveAccount;
  /** Paper symbol of the chart, its last price and the name of where that price comes from. */
  chart: () => { symbol: string | null; last: number | null; source: string };
  /** Origin of TradeGlot ID, and whether real orders are on in the person's country (null: not known). */
  id: () => { origin: string; realOrders: boolean | null };
  /** The most a trade may risk, in percent of the account. */
  maxRiskPct: () => number;
  /** Opens the account picker. */
  pickAccount: () => void;
}

type Name = "symbol" | "price" | "lots" | "stop" | "target";

const input = (name: Name, label: MessageKey, value = "") => {
  const el = h("input", {
    class: "ticket-input",
    name: `own-${name}`,
    value,
    inputmode: name === "symbol" ? "text" : "decimal",
    maxlength: name === "symbol" ? "31" : "20",
    autocomplete: "off",
    spellcheck: "false",
  });
  const box = h(
    "label",
    { class: "ticket-field", "data-own-field": name },
    h("span", { class: "ticket-label" }, t(label)),
    h("span", { class: "ticket-box" }, el),
  );
  return { el, box };
};

export class OwnTicket {
  readonly el = h("div", { class: "own-ticket", hidden: true });
  private readonly f = {
    symbol: input("symbol", "own.symbol"),
    price: input("price", "trader.ticket.price"),
    lots: input("lots", "trader.ticket.lots", "0.01"),
    stop: input("stop", "trader.ticket.stop"),
    target: input("target", "trader.ticket.target"),
  };
  private readonly head = h("div", { class: "own-ticket-head" });
  private readonly priceLine = h("p", { class: "own-ticket-price", role: "status" });
  private readonly note = h("p", { class: "own-ticket-note muted" });
  private readonly said = h("p", { class: "ac-result", role: "status", "aria-live": "polite" });
  private readonly go = h("div", { class: "own-ticket-go" });
  private readonly about = h("p", { class: "ticket-hint muted" });
  private readonly types: HTMLButtonElement[];
  private readonly risk: HTMLButtonElement;
  private readonly typeRow: HTMLElement;
  private readonly form: HTMLElement;
  private type: TicketType = "market";
  private built = "";
  /** The person typed a symbol: the chart no longer changes it. */
  private typed = false;
  private chartSymbol: string | null = null;

  constructor(private readonly deps: OwnTicketDeps) {
    this.types = TYPES.map((id) =>
      h(
        "button",
        {
          type: "button",
          class: "ticket-type",
          "data-type": id,
          onclick: () => this.setType(id),
        },
        t(`trader.ticket.type.${id}`),
      ),
    );
    this.typeRow = h(
      "div",
      { class: "ticket-types", role: "group", "aria-label": t("trader.ticket.typeGroup") },
      ...this.types,
    );
    this.risk = h("button", {
      type: "button",
      class: "ticket-chip own-ticket-risk",
      onclick: () => this.sizeByRisk(),
    });
    const { symbol, price, lots, stop, target } = this.f;
    this.form = h(
      "div",
      { class: "ticket-form" },
      this.typeRow,
      symbol.box,
      this.priceLine,
      price.box,
      h("div", { class: "ticket-grid" }, stop.box, target.box, lots.box, this.risk),
      this.note,
      this.go,
      this.said,
      this.about,
    );
    this.el.append(this.head, this.form);
    symbol.el.addEventListener("change", () => {
      this.typed = symbol.el.value.trim() !== "";
      this.note.textContent = "";
      this.paint();
    });
    this.form.addEventListener("input", () => this.paint());
    deps.store.subscribe(() => this.paint());
    this.paint();
  }

  private say(tone: string, text: string): void {
    this.said.dataset.tone = tone;
    this.said.textContent = text;
  }

  private setType(type: TicketType): void {
    this.type = type;
    const now = this.now("BUY");
    if (type !== "market" && !this.f.price.el.value && now !== null)
      this.f.price.el.value = String(now);
    this.paint();
  }

  private symbol(): string {
    return this.f.symbol.el.value.trim();
  }

  /** The account's own price for `side`, or null. */
  private now(side: Side): number | null {
    const q = this.deps.store.quote;
    const v = q && q.symbol === this.symbol() ? (side === "BUY" ? q.ask : q.bid) : null;
    return v === null ? null : Number(v);
  }

  /** Follows the chart (a symbol was picked there) unless the person typed another one. */
  follow(): void {
    const { symbol } = this.deps.chart();
    if (symbol !== this.chartSymbol) {
      this.chartSymbol = symbol;
      this.typed = false;
      for (const k of ["price", "stop", "target"] as const) this.f[k].el.value = "";
      this.note.textContent = "";
    }
    if (!this.typed && symbol && this.symbol() !== brokerSymbol(symbol))
      this.f.symbol.el.value = brokerSymbol(symbol);
    this.paint();
  }

  /**
   * A draft from an idea, a suggestion or the assistant. Its levels belong to the chart's price: the
   * assistant's are written with a warning, the others are only shown, since this account's price differs.
   */
  /** Ready for one press on this side; nothing is sent. */
  focusSide(side: Side): void {
    this.go.querySelector<HTMLElement>(`[data-side="${side}"]`)?.focus();
  }

  fill(c: TicketFill): void {
    this.follow();
    const a = this.deps.store.current;
    const { source } = this.deps.chart();
    const levels = [c.sl, c.tp, c.price].some((x) => x !== null && x !== undefined);
    const typed = c.source === "assistant" || c.source === undefined;
    const str = (v: number | null | undefined) => (typed && v ? String(v) : "");
    this.f.stop.el.value = str(c.sl);
    this.f.target.el.value = str(c.tp);
    this.f.price.el.value = str(c.price);
    if (typed) this.f.lots.el.value = c.lots.toFixed(2);
    this.type = a?.venue === "mt5" ? c.type : "market";
    const shown = (v: number | null | undefined) => (v ? formatPrice(String(v)) : "–");
    this.note.textContent = !levels
      ? ""
      : t(typed ? "own.levelsTyped" : "own.levelsHint", {
          source,
          price: shown(c.price),
          stop: shown(c.sl),
          target: shown(c.tp),
        });
    this.paint();
    this.focusSide(c.side);
  }

  private sizeByRisk(): void {
    const { store } = this.deps;
    const stop = Number(levelOf(this.f.stop.el.value) ?? 0);
    if (!stop) return this.say("problem", t("own.risk.stop"));
    const bid = this.now("SELL");
    const side: Side = bid !== null && stop > bid ? "SELL" : "BUY";
    const entry =
      this.type === "market" ? this.now(side) : Number(levelOf(this.f.price.el.value) ?? 0);
    const unit = store.quote?.unit;
    const equity = Number(store.live?.equity);
    const pct = this.deps.maxRiskPct();
    const lots =
      entry && unit ? lotsByRisk({ equity, pct, entry, stop, unit, symbol: this.symbol() }) : null;
    if (lots === null) return this.say("problem", t("own.risk.unknown"));
    this.f.lots.el.value = lots.toFixed(2);
    this.say("", "");
    this.paint();
  }

  /** The order from the fields, or the message for what is wrong. */
  private read(side: Side): (Mt5Order & { type?: string; price?: string }) | MessageKey {
    const { symbol, lots, stop, target, price } = this.f;
    const o = readMt5Order(side, {
      symbol: symbol.el.value,
      lots: lots.el.value,
      stop: stop.el.value,
      target: target.el.value,
    });
    if (typeof o === "string" || this.type === "market") return o;
    const at = levelOf(price.el.value);
    return at ? { ...o, type: this.type, price: at } : "own.priceNeeded";
  }

  private async send(side: Side): Promise<void> {
    const o = this.read(side);
    if (typeof o === "string") return this.say("problem", t(o));
    const a = this.deps.store.current;
    this.say("", t("acct.mt5login.sending"));
    const r = await this.deps.store.send(this.type === "market" ? "open" : "place", o);
    if (!r || !a) return this.say("", "");
    const text = t(r.text, { code: r.code ?? "" });
    this.say(r.done ? "ok" : "problem", text);
    if (r.done) toast(`${titleOf(a)}: ${text}`);
  }

  /** The signing page for the order as typed, or null when the fields cannot be one. */
  private url(a: OwnAccount, side: Side): string | null {
    const o = this.read(side);
    if (typeof o === "string") return null;
    const { origin } = this.deps.id();
    const lang = getLang();
    if (a.venue === "mt5")
      return signMt5Url(origin, a.id, this.type === "market" ? "open" : "place", { ...o }, lang);
    const { symbol, stop, target, lots } = o;
    return signOrderUrl(origin, { no: a.no, symbol, side, lang, stop, target, lots });
  }

  private buttons(a: OwnAccount): HTMLElement[] {
    return (["SELL", "BUY"] as const).map((side) => {
      if (a.money === "real")
        return h(
          "a",
          {
            class: "btn ac-real-go own-go",
            target: "_blank",
            rel: "noopener noreferrer",
            "data-side": side,
          },
          t(`own.go.${side}`),
        );
      const b = new HoldButton({
        label: t(`acct.mt5login.${side}`),
        ms: HOLD_MS,
        className: "own-go",
        onFire: () => void this.send(side),
      });
      b.button.dataset.side = side;
      return b.el;
    });
  }

  /** Built again only for another account, so focus and a button being held stay. */
  private build(a: OwnAccount, why: MessageKey | null): void {
    const { handFree } = this.deps.store;
    const key = [a.key, why, handFree].join("|");
    if (key === this.built) return;
    this.built = key;
    this.head.replaceChildren(
      h(
        "div",
        { class: "ticket-head" },
        h("h2", { class: "ticket-title" }, t(`own.ticket.${a.money}`)),
        moneyBadge(a.money),
      ),
      h(
        "div",
        { class: "own-account", "data-money": a.money },
        h(
          "div",
          {},
          h("strong", {}, titleOf(a)),
          a.server ? h("div", { class: "muted" }, a.server) : "",
        ),
        h(
          "button",
          { type: "button", class: "btn btn-ghost own-change", onclick: this.deps.pickAccount },
          t("own.change"),
        ),
      ),
      why ? h("p", { class: "ticket-view-only own-why" }, t(why)) : "",
      !why && a.money === "real" && handFree !== null ? this.freeRow(handFree) : "",
    );
    this.form.hidden = why !== null;
    this.typeRow.hidden = this.f.price.box.hidden = this.risk.hidden = a.venue !== "mt5";
    if (a.venue !== "mt5") this.type = "market";
    this.go.replaceChildren(...this.buttons(a));
    this.say("", "");
  }

  private freeRow(free: boolean): HTMLElement {
    const option = (to: boolean) =>
      h(
        "button",
        {
          type: "button",
          class: "seg-option",
          "aria-pressed": String(free === to),
          onclick: () => {
            if (free === to) return;
            void this.deps.store
              .setHandFree(to)
              .then((ok) =>
                ok
                  ? toast(t(to ? "trader.free.realOn" : "trader.free.realOff"))
                  : toast(t("trader.free.notSaved"), "problem"),
              );
          },
        },
        t(to ? "trader.free.free" : "trader.free.rules"),
      );
    return h(
      "div",
      { class: "seg ticket-mode", role: "group", "aria-label": t("trader.free.group") },
      option(false),
      option(true),
    );
  }

  paint(): void {
    const { store } = this.deps;
    const a = store.current;
    this.el.hidden = !a;
    if (!a) {
      this.built = "";
      return;
    }
    const why = whyNoOrders(a, this.deps.id().realOrders);
    this.build(a, why);
    if (why) return store.watch(null);
    store.watch(this.symbol() || null);
    for (const b of this.types)
      b.setAttribute("aria-pressed", String(b.dataset.type === this.type));
    this.f.price.box.hidden = this.type === "market";
    this.risk.textContent = t("own.risk", { n: this.deps.maxRiskPct() });
    const line = this.priceText(a);
    if (this.priceLine.textContent !== line) this.priceLine.textContent = line;
    this.about.textContent = t(a.money === "real" ? "own.about.real" : "own.about.demo");
    for (const link of this.go.querySelectorAll<HTMLAnchorElement>("a.own-go")) {
      const url = this.url(a, link.dataset.side as Side);
      if (url) link.href = url;
      else link.removeAttribute("href");
      link.setAttribute("aria-disabled", String(!url));
    }
  }

  private priceText(a: OwnAccount): string {
    if (a.venue !== "mt5") {
      const { last, source } = this.deps.chart();
      return last === null
        ? t("own.price.page", { name: a.name })
        : t("own.price.chart", { price: formatPrice(String(last)), source, name: a.name });
    }
    const q = this.deps.store.quote;
    if (!q) return t("own.price.reading");
    if (q.bid === null || q.ask === null) return t("own.price.none");
    const old = q.at !== null && Date.now() - q.at > OLD_MS ? ` · ${t("own.price.old")}` : "";
    return t("own.price.mt5", { bid: formatPrice(q.bid), ask: formatPrice(q.ask) }) + old;
  }
}

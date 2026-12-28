// One MT5 account: balance, open positions, and, on a demo account with a trade password, orders placed by
// hand. A real account only shows here: its orders are signed from the ticket on the trading desk.
// Every order, close and change needs its own press and carries a reference made for that press, so it is
// sent once. While an answer is missing, the person is told to look at the positions, never to try again.
import { AccountError, accountApi } from "../../account/api";
import { formatDecimal, formatPrice } from "../../backtest/format";
import { t, type MessageKey } from "../../i18n";
import {
  levelOf,
  mt5Error,
  outcomeKey,
  parseMt5Live,
  parseMt5Outcome,
  readMt5Order,
  type Mt5Account,
  type Mt5Live,
  type Mt5Position,
} from "../../trader/mt5-login";
import { fmtMoney } from "../../trader/paper-math";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { dirOf } from "../portfolio/parts";

const REFRESH_MS = 15_000;

const field = (id: string, label: MessageKey, value: string, placeholder = "") => {
  const input = h("input", {
    id,
    class: "ac-input",
    value,
    placeholder,
    maxlength: "31",
    autocomplete: "off",
    spellcheck: "false",
  });
  const el = h(
    "div",
    { class: "ac-field" },
    h("label", { for: id, class: "ac-label" }, t(label)),
    input,
  );
  return { el, input };
};

class Mt5Desk {
  readonly dialog: HTMLDialogElement;
  private readonly body = h("div", { class: "ac-mt5-body" });
  private readonly levels = h("div", { class: "ac-mt5-levels" });
  private readonly result = h("p", { class: "ac-result", role: "status", "aria-live": "polite" });
  private live: Mt5Live | null = null;
  private error: MessageKey | null = null;
  private busy = false;
  private drawn = "";
  private timer = 0;
  private reads = 0;
  /** Orders can be placed in this dialog: demo money and a trade password. */
  private readonly trade: boolean;

  constructor(private readonly a: Mt5Account) {
    const real = a.money === "real";
    this.trade = a.kind === "trade" && !real;
    this.dialog = h(
      "dialog",
      { class: "dialog ac-mt5-dialog ac-mt5-desk", "aria-labelledby": "ac-mt5-desk-title" },
      h(
        "div",
        { class: "ac-pass-head" },
        h("h2", { id: "ac-mt5-desk-title" }, t("acct.mt5login.title", { no: a.no })),
        h(
          "span",
          { class: "ac-badge ac-demo", "data-state": real ? "real" : "paper" },
          t(`own.badge.${a.money}`),
        ),
      ),
      h(
        "p",
        { class: "muted" },
        t(real ? "own.mt5real.live" : "acct.mt5login.live", { server: a.server }),
      ),
      this.trade
        ? this.ticket()
        : h(
            "p",
            { class: "pf-note muted" },
            t(a.kind === "trade" ? "own.mt5real.desk" : "acct.mt5login.viewOnly"),
          ),
      this.result,
      this.levels,
      this.body,
      h(
        "form",
        { method: "dialog", class: "dialog-actions" },
        h("button", { class: "btn btn-primary", value: "close" }, t("common.close")),
      ),
    );
    this.dialog.addEventListener("close", () => {
      window.clearTimeout(this.timer);
      this.dialog.remove();
    });
  }

  open(): void {
    document.body.append(this.dialog);
    this.draw();
    this.dialog.showModal();
    void this.turn();
  }

  private say(tone: string, text: string): void {
    this.result.dataset.tone = tone;
    this.result.textContent = text;
  }

  private ticket(): HTMLElement {
    const symbol = field("ac-mt5-symbol", "acct.mt5.col.symbol", "EURUSD");
    const lots = field("ac-mt5-lots", "acct.mt5login.lots", "0.01");
    const stop = field("ac-mt5-stop", "acct.mt5login.stop", "");
    const target = field("ac-mt5-target", "acct.mt5login.target", "");
    const holds = (["BUY", "SELL"] as const).map((side) => {
      const b = new HoldButton({
        label: t(`acct.mt5login.${side}`),
        className: "ac-mt5-go",
        onFire: () => {
          const o = readMt5Order(side, {
            symbol: symbol.input.value,
            lots: lots.input.value,
            stop: stop.input.value,
            target: target.input.value,
          });
          if (typeof o === "string") this.say("problem", t(o));
          else void this.send("open", { ...o });
        },
      });
      b.button.dataset.side = side;
      return b.el;
    });
    return h(
      "section",
      { class: "ac-mt5-ticket", "aria-label": t("acct.mt5login.order") },
      h("h3", {}, t("acct.mt5login.order")),
      h("div", { class: "ac-mt5-fields" }, symbol.el, lots.el, stop.el, target.el),
      h("div", { class: "ac-pass-row" }, ...holds),
      h("p", { class: "pf-note muted" }, t("acct.mt5login.orderNote")),
    );
  }

  /** Sends one request and reads the account again. A second press while one is on its way does nothing. */
  private async send(action: "open" | "close" | "levels", body: object): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.say("", t("acct.mt5login.sending"));
    let done = false;
    try {
      const o = parseMt5Outcome(
        await accountApi(`account/mt5-accounts/${this.a.id}/${action}`, {
          method: "POST",
          body: { ref: crypto.randomUUID(), ...body },
        }),
      );
      done = o.state === "done";
      this.say(done ? "ok" : "problem", t(outcomeKey(o), { code: o.code ?? "" }));
    } catch (e) {
      // Only a refusal TradeGlot ID names is certain; a lost connection may hide an order that went through.
      const named =
        e instanceof AccountError && /^(mt5_|bad_request|vault_off|signed_out)/.test(e.code);
      this.say("problem", t(named ? mt5Error(e.code) : "acct.mt5login.unknown"));
    } finally {
      this.busy = false;
    }
    if (this.dialog.open) await this.read();
    return done;
  }

  private editLevels(p: Mt5Position): void {
    const name = `${p.symbol} ${p.ticket}`;
    const stop = field("ac-mt5-new-stop", "acct.mt5login.stop", p.stop ?? "");
    const target = field("ac-mt5-new-target", "acct.mt5login.target", p.target ?? "");
    const form = h(
      "form",
      { class: "ac-mt5-ticket", "aria-label": t("acct.mt5login.levelsFor", { name }) },
      h("h3", {}, t("acct.mt5login.levelsTitle", { name })),
      h("div", { class: "ac-mt5-fields" }, stop.el, target.el),
      h(
        "div",
        { class: "ac-form-foot" },
        h(
          "button",
          { type: "button", class: "btn", onclick: () => this.levels.replaceChildren() },
          t("acct.mt5login.cancel"),
        ),
        h("button", { type: "submit", class: "btn btn-primary" }, t("acct.mt5login.save")),
      ),
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const next = { stop: levelOf(stop.input.value), target: levelOf(target.input.value) };
      if (next.stop === undefined || next.target === undefined)
        return this.say("problem", t("acct.mt5login.err.bad_request"));
      void this.send("levels", { ticket: p.ticket, ...next }).then((ok) => {
        if (ok) this.levels.replaceChildren();
      });
    });
    this.levels.replaceChildren(form);
    stop.input.focus();
  }

  private actions(p: Mt5Position): HTMLElement {
    const name = `${p.symbol} ${p.ticket}`;
    const close = new HoldButton({
      label: t("acct.mt5login.close"),
      className: "ac-mt5-close",
      onFire: () => void this.send("close", { ticket: p.ticket }),
    });
    return h(
      "span",
      { class: "ac-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn ac-mt5-change",
          "aria-label": t("acct.mt5login.levelsFor", { name }),
          onclick: () => this.editLevels(p),
        },
        t("acct.mt5login.levels"),
      ),
      close.el,
    );
  }

  private position(p: Mt5Position): HTMLElement {
    const num = (v: string) => h("td", { class: "num" }, v);
    const profit = Number(p.profit);
    return h(
      "tr",
      { "data-ticket": p.ticket },
      h("td", {}, p.symbol),
      h(
        "td",
        { "data-dir": p.side === "BUY" ? "up" : "down" },
        t(p.side === "BUY" ? "acct.mt5.buy" : "acct.mt5.sell"),
      ),
      num(formatDecimal(p.lots, 2)),
      num(formatPrice(p.entry)),
      num(formatPrice(p.price)),
      num(formatPrice(p.stop)),
      num(formatPrice(p.target)),
      h("td", { class: "num", "data-dir": dirOf(profit) }, fmtMoney(profit, true)),
      this.trade ? h("td", {}, this.actions(p)) : null,
    );
  }

  private table(l: Mt5Live): HTMLElement {
    if (!l.positions.length) return h("p", { class: "pf-note muted" }, t("acct.mt5.none"));
    const cols = ["symbol", "side", "lots", "open", "price", "stop", "target", "profit"] as const;
    const heads = cols.map((c) => t(`acct.mt5.col.${c}`));
    if (this.trade) heads.push(t("acct.mt5login.col.action"));
    return h(
      "div",
      { class: "ac-mt5-scroll", tabindex: "0", role: "region", "aria-label": t("acct.mt5.open") },
      h(
        "table",
        { class: "ac-table" },
        h("thead", {}, h("tr", {}, ...heads.map((c) => h("th", { scope: "col" }, c)))),
        h("tbody", {}, ...l.positions.map((p) => this.position(p))),
      ),
    );
  }

  /** Redrawn only when something changed, so focus and a button being held stay. */
  private draw(): void {
    const l = this.live;
    const now = JSON.stringify([l, this.error]);
    if (now === this.drawn) return;
    this.drawn = now;
    const line = (key: MessageKey, v: string) =>
      h("div", { class: "ac-dl-row" }, h("dt", {}, t(key)), h("dd", {}, v));
    const money = (v: string) => `${fmtMoney(Number(v))} ${l?.currency ?? ""}`.trim();
    const parts: (HTMLElement | null)[] = [
      this.error ? h("p", { class: "ac-refuse", role: "alert" }, t(this.error)) : null,
      !l && !this.error ? h("p", { class: "pf-note muted" }, t("acct.mt5login.reading")) : null,
      l
        ? h(
            "dl",
            { class: "ac-dl" },
            line("acct.mt5.balance", money(l.balance)),
            line("acct.mt5.equity", money(l.equity)),
          )
        : null,
      l ? this.table(l) : null,
      l?.waiting
        ? h("p", { class: "pf-note muted" }, t("acct.mt5login.waiting", { n: l.waiting }))
        : null,
    ];
    this.body.replaceChildren(...parts.filter((x) => x !== null));
  }

  private async read(): Promise<void> {
    const mine = ++this.reads;
    let live: Mt5Live | null = null;
    let error: MessageKey | null = null;
    try {
      live = parseMt5Live(await accountApi(`account/mt5-accounts/${this.a.id}`));
      if (!live) error = "acct.mt5login.err.mt5_unreachable";
    } catch (e) {
      error = mt5Error(e instanceof AccountError ? e.code : "");
    }
    if (mine !== this.reads) return; // a newer read is on its way
    this.live = live ?? this.live; // the last figures stay
    this.error = error;
    this.draw();
  }

  private async turn(): Promise<void> {
    if (!document.hidden && !this.busy) await this.read();
    if (!this.dialog.open) return;
    // A changed password would only be refused again, and a broker may lock the account for it.
    if (this.error === "acct.mt5login.err.mt5_wrong_password") return;
    this.timer = window.setTimeout(() => void this.turn(), REFRESH_MS);
  }
}

export function openMt5Account(a: Mt5Account): void {
  new Mt5Desk(a).open();
}

// Draft card in the assistant chat (C11): a paper order, a close or a cancel the assistant
// drafted. Nothing happens until the person holds the button (0.5 s to send or cancel, 1 s to
// close); every order goes through the paper account's one gate with source "assistant". The
// assistant and the voice never press it.
import type { Draft } from "@glot-studio/paper";
import type { Timeframe } from "@glot-studio/data-feed";
import { t } from "../../i18n";
import type { Card } from "../../trader/chat-store";
import { withPrices, type OrderCommand } from "../../trader/command";
import { fmtLots, fmtPrice, roundLots } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { firstFailure } from "../ticket/gate-box";
import { toast } from "../toast";
import { priceWatchCard } from "./price-watch-card";

export interface CardDeps {
  session: PaperSession;
  /** Switches to Market with the ticket filled from the order. */
  openTicket: (order: OrderCommand) => void;
  /** The card's state changed (saved with the chat). */
  changed: () => void;
  /** Starts a background watch (`trader/watch.ts`); the outcome in words. */
  startWatch?: (symbol: string, tf: Timeframe) => Promise<{ ok: boolean; text: string }>;
}

const sideWord = (side: "BUY" | "SELL") => t(side === "BUY" ? "trader.buy" : "trader.sell");

/** The order with distances priced from the quote now, as a draft for the gate. */
function draftOf(o: OrderCommand, session: PaperSession): { draft: Draft; scale: number } | null {
  if (!o.symbol) return null;
  const scale = session.scale(o.symbol);
  const p = withPrices(o, session.account.quote(o.symbol)?.last ?? null, scale);
  const draft: Draft = {
    symbol: o.symbol,
    side: o.side,
    type: o.type,
    lots: o.lots,
    price: p.price ?? undefined,
    sl: p.sl ?? undefined,
    tp: p.tp ?? undefined,
    source: "assistant",
  };
  return { draft, scale };
}

function shell(title: string, ...body: (Node | string)[]): HTMLElement {
  return h(
    "div",
    { class: "draft-card", role: "group", "aria-label": title },
    h(
      "div",
      { class: "draft-card-head" },
      h("strong", { class: "draft-card-title" }, title),
      h("span", { class: "paper-badge" }, t("trader.paper")),
    ),
    ...body,
  );
}

/** Builds the card; it keeps its line and button in step with the account until it is used. */
export function draftCard(card: Card, deps: CardDeps): HTMLElement {
  if (card.kind === "order") return orderCard(card, deps);
  if (card.kind === "watch") return watchCard(card, deps);
  if (card.kind === "priceWatch") return priceWatchCard(card, deps.session, deps.changed);
  return closeCard(card, deps);
}

function orderCard(card: Extract<Card, { kind: "order" }>, deps: CardDeps): HTMLElement {
  const o = card.order;
  const { session } = deps;
  const title = t("assistant.card.title", {
    side: sideWord(o.side),
    lots: fmtLots(o.lots),
    symbol: o.symbol ?? "",
  });
  const line = h("p", { class: "draft-card-line" });
  const done = h("p", { class: "draft-card-done", hidden: true }, t("assistant.card.sent"));
  const open = h(
    "button",
    { type: "button", class: "btn btn-ghost draft-open", onclick: () => deps.openTicket(o) },
    t("assistant.card.open"),
  );
  const hold = new HoldButton({
    label: t("assistant.card.hold"),
    className: "draft-send",
    onFire: () => send(),
  });
  hold.button.dataset.side = o.side;
  const actions = h("div", { class: "draft-card-actions" }, open, hold.el);
  const el = shell(title, line, actions, done);

  const update = () => {
    if (card.state === "sent") {
      hold.setDisabled(true);
      hold.el.hidden = true;
      done.hidden = false;
      line.hidden = true;
      return;
    }
    const d = draftOf(o, session);
    if (!d) return;
    const gate = session.account.check(d.draft);
    const parts: string[] = [];
    if (d.draft.type !== "market")
      parts.push(t("assistant.card.at", { price: fmtPrice(d.draft.price, d.scale) }));
    if (d.draft.sl !== undefined)
      parts.push(t("assistant.card.stop", { price: fmtPrice(d.draft.sl, d.scale) }));
    if (d.draft.tp !== undefined)
      parts.push(t("assistant.card.target", { price: fmtPrice(d.draft.tp, d.scale) }));
    if (gate.riskPct !== null)
      parts.push(t("assistant.card.risk", { pct: gate.riskPct.toFixed(2) }));
    const failed = firstFailure(gate, d.scale);
    parts.push(failed ?? t("assistant.card.passes"));
    line.textContent = parts.join(" · ");
    line.dataset.ok = String(failed === null);
    hold.setDisabled(failed !== null);
  };

  const send = () => {
    const d = draftOf(o, session);
    if (!d) return;
    const res = session.account.place(d.draft);
    if (!res.ok) {
      toast(firstFailure(res.gate, d.scale) ?? t("trader.ticket.blocked"), "problem");
      return;
    }
    card.state = "sent";
    deps.changed();
    toast(
      t("assistant.card.sentToast", {
        side: sideWord(o.side),
        lots: fmtLots(o.lots),
        symbol: d.draft.symbol,
        price: fmtPrice(res.gate.entry, d.scale),
      }),
    );
    update();
  };

  if (card.state !== "sent") {
    session.price(o.symbol ?? "");
    const stop = session.subscribe(() => {
      update();
      if (card.state === "sent" || !el.isConnected) stop();
    });
  }
  update();
  return el;
}

/** A background watch: what it does in words, then a 1 s hold to start it on the server. */
function watchCard(card: Extract<Card, { kind: "watch" }>, deps: CardDeps): HTMLElement {
  const line = h("p", { class: "draft-card-line" }, t("assistant.watch.what"));
  const done = h("p", { class: "draft-card-done", hidden: true });
  const hold = new HoldButton({
    label: t("assistant.watch.hold"),
    ms: 1000,
    className: "draft-watch",
    onFire: () => void fire(),
  });
  const el = shell(
    t("assistant.watch.title", { symbol: card.symbol, tf: card.tf }),
    line,
    h("div", { class: "draft-card-actions" }, hold.el),
    done,
  );
  const fire = async () => {
    hold.el.hidden = true;
    const out = deps.startWatch
      ? await deps.startWatch(card.symbol, card.tf)
      : { ok: false, text: t("assistant.watch.signIn") };
    card.note = out.text;
    if (out.ok) card.state = "done";
    deps.changed();
    show();
  };
  const show = () => {
    hold.el.hidden = card.state === "done";
    done.hidden = !card.note;
    done.textContent = card.note ?? "";
  };
  show();
  return el;
}

function closeCard(card: Extract<Card, { kind: "close" | "cancel" }>, deps: CardDeps): HTMLElement {
  const { account } = deps.session;
  const isClose = card.kind === "close";
  const what = isClose
    ? t(
        card.fraction === 0.5
          ? card.symbol
            ? "assistant.card.closeHalf"
            : "assistant.card.closeHalfAll"
          : card.symbol
            ? "assistant.card.closeSymbol"
            : "assistant.card.closeAll",
        { symbol: card.symbol ?? "" },
      )
    : t("assistant.card.cancelAll");
  const done = h("p", { class: "draft-card-done", hidden: true }, t("assistant.card.done"));
  const hold = new HoldButton({
    label: t(isClose ? "assistant.card.holdClose" : "assistant.card.holdCancel"),
    ms: isClose ? 1000 : 500,
    className: isClose ? "draft-close" : "draft-cancel",
    onFire: () => fire(),
  });
  if (isClose) hold.button.dataset.side = "SELL";
  const el = shell(what, h("div", { class: "draft-card-actions" }, hold.el), done);
  const fire = () => {
    let n = 0;
    if (card.kind === "cancel") {
      for (const p of account.state().pending) if (account.cancel(p.id)) n++;
    } else if (card.symbol === null && card.fraction === 1) n = account.closeAll();
    else {
      for (const p of account.state().positions) {
        if (card.symbol !== null && p.symbol !== card.symbol) continue;
        const lots = card.fraction === 1 ? undefined : roundLots(p.lots / 2);
        if (account.close(p.id, lots).ok) n++;
      }
    }
    card.state = "done";
    deps.changed();
    toast(t(card.kind === "cancel" ? "assistant.card.cancelled" : "assistant.card.closed", { n }));
    show();
  };
  const show = () => {
    hold.el.hidden = card.state === "done";
    done.hidden = card.state !== "done";
  };
  show();
  return el;
}

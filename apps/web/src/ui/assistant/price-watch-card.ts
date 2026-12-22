// "When gold reaches 4,080, buy": the chat's price watch card (`trader/price-watch.ts`). It says what
// will be drafted, then a 1 s hold saves the server alert with the draft; when the price is reached
// the draft waits for the person's approval. Nothing is sent on its own.
import { t } from "../../i18n";
import type { Card } from "../../trader/chat-store";
import { fmtLots, fmtPrice } from "../../trader/paper-math";
import type { PaperSession } from "../../trader/paper-session";
import { startPriceWatch } from "../../trader/price-watch";
import { h } from "../dom";
import { HoldButton } from "../hold-button";

export function priceWatchCard(
  card: Extract<Card, { kind: "priceWatch" }>,
  session: PaperSession,
  changed: () => void,
): HTMLElement {
  const p = card.plan;
  const scale = session.scale(p.symbol);
  const price = fmtPrice(p.price, scale);
  const what = t("assistant.pwatch.what", {
    side: t(p.side === "BUY" ? "trader.buy" : "trader.sell"),
    lots: fmtLots(card.lots),
    sl: fmtPrice(p.sl, scale),
    tp: p.tp ? fmtPrice(p.tp, scale) : "—",
  });
  const title = t(
    p.op === "below" ? "assistant.pwatch.titleBelow" : "assistant.pwatch.titleAbove",
    {
      symbol: p.symbol,
      price,
    },
  );
  const done = h("p", { class: "draft-card-done", hidden: true });
  const hold = new HoldButton({
    label: t("assistant.pwatch.hold"),
    ms: 1000,
    className: "draft-watch",
    onFire: () => void fire(),
  });
  const el = h(
    "div",
    { class: "draft-card", role: "group", "aria-label": title },
    h(
      "div",
      { class: "draft-card-head" },
      h("strong", { class: "draft-card-title" }, title),
      h("span", { class: "paper-badge" }, t("trader.paper")),
    ),
    ...(p.reason ? [h("p", { class: "draft-card-line muted" }, p.reason)] : []),
    h("p", { class: `draft-card-line ${p.side === "BUY" ? "is-buy" : "is-sell"}` }, what),
    h("div", { class: "draft-card-actions" }, hold.el),
    done,
  );
  const fire = async () => {
    hold.el.hidden = true;
    const out = await startPriceWatch(p, card.lots);
    card.note = out.ok ? t("assistant.pwatch.started", { symbol: p.symbol, price }) : t(out.key);
    if (out.ok) card.state = "done";
    changed();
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

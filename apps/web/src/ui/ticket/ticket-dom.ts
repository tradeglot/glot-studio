// DOM of the order ticket (C07): built once; `ticket.ts` fills in values on every quote.
import { t, type MessageKey } from "../../i18n";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { GateBox } from "./gate-box";

export type TicketType = "market" | "limit" | "stop";

const input = (name: string, label: string) =>
  h("input", {
    class: "ticket-input",
    name,
    inputmode: "decimal",
    autocomplete: "off",
    spellcheck: "false",
    "aria-label": label,
  });

function field(label: string, el: HTMLInputElement, ...after: HTMLElement[]): HTMLElement {
  return h(
    "label",
    { class: "ticket-field" },
    h("span", { class: "ticket-label" }, label),
    h("span", { class: "ticket-box" }, el, ...after),
  );
}

export function buildTicketDom(onFire: () => void) {
  const sideBtn = (side: "SELL" | "BUY") =>
    h(
      "button",
      { type: "button", class: "ticket-side", "data-side": side, "aria-pressed": "false" },
      h("span", { class: "ticket-side-word" }, t(side === "BUY" ? "trader.buy" : "trader.sell")),
      h("span", { class: "ticket-side-price" }, "–"),
    );
  const sell = sideBtn("SELL");
  const buy = sideBtn("BUY");
  const types = (["market", "limit", "stop"] as TicketType[]).map((ty) =>
    h(
      "button",
      { type: "button", class: "ticket-type", "data-type": ty, "aria-pressed": "false" },
      t(`trader.ticket.type.${ty}` as MessageKey),
    ),
  );
  const lots = input("lots", t("trader.ticket.lots"));
  const risk = input("risk", t("trader.ticket.risk"));
  const sl = input("sl", t("trader.ticket.stop"));
  const tp = input("tp", t("trader.ticket.target"));
  const price = input("price", t("trader.ticket.price"));
  risk.placeholder = "–";
  const step = (dir: -1 | 1) =>
    h(
      "button",
      {
        type: "button",
        class: "ticket-step",
        "data-step": String(dir),
        "aria-label": t(dir < 0 ? "trader.ticket.lotsDown" : "trader.ticket.lotsUp"),
      },
      dir < 0 ? "−" : "+",
    );
  const minus = step(-1);
  const plus = step(1);
  const slDist = h("span", { class: "ticket-dist", "data-for": "sl" });
  const tpDist = h("span", { class: "ticket-dist", "data-for": "tp" });
  const priceField = field(t("trader.ticket.price"), price);
  const gate = new GateBox();
  const maxLoss = h("span", { class: "ticket-loss" });
  const gain = h("span", { class: "ticket-gain" });
  const hold = new HoldButton({ label: "", onFire, className: "ticket-send" });
  const viewOnly = h("p", { class: "ticket-view-only", hidden: true });
  const refNote = h("p", { class: "ticket-ref muted", hidden: true }, t("trader.ticket.refNote"));
  const form = h(
    "div",
    { class: "ticket-form" },
    h("div", { class: "ticket-sides" }, sell, buy),
    h(
      "div",
      { class: "ticket-types", role: "group", "aria-label": t("trader.ticket.typeGroup") },
      ...types,
    ),
    refNote,
    priceField,
    h(
      "div",
      { class: "ticket-grid" },
      field(t("trader.ticket.lots"), lots, minus, plus),
      field(
        t("trader.ticket.risk"),
        risk,
        h("span", { class: "ticket-unit" }, t("trader.ticket.riskUnit")),
      ),
      field(t("trader.ticket.stop"), sl, slDist),
      field(t("trader.ticket.target"), tp, tpDist),
    ),
    gate.el,
    h("div", { class: "ticket-outcome" }, maxLoss, gain),
    hold.el,
    h("p", { class: "ticket-hint muted" }, t("trader.ticket.hint")),
  );
  const el = h(
    "aside",
    { class: "trader-ticket", "aria-label": t("trader.ticket.title") },
    h(
      "div",
      { class: "ticket-head" },
      h("h2", { class: "ticket-title" }, t("trader.ticket.title")),
      h("span", { class: "paper-badge" }, t("trader.paper")),
    ),
    viewOnly,
    form,
  );
  return {
    el,
    form,
    sell,
    buy,
    types,
    lots,
    risk,
    sl,
    tp,
    price,
    priceField,
    minus,
    plus,
    slDist,
    tpDist,
    gate,
    maxLoss,
    gain,
    hold,
    viewOnly,
    refNote,
  };
}

export type TicketDom = ReturnType<typeof buildTicketDom>;

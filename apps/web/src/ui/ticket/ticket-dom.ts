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

/** A row of one-press choices under a field; `ticket.ts` fills it and handles the presses. */
const quickRow = (kind: "stop" | "target" | "risk", label: string) =>
  h("div", { class: "ticket-quick-row", role: "group", "data-quick": kind, "aria-label": label });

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
  const quickRisk = quickRow("risk", t("trader.ticket.quickRisk"));
  const quickStop = quickRow("stop", t("trader.ticket.quickStop"));
  const quickTarget = quickRow("target", t("trader.ticket.quickTarget"));
  const ratio = h("span", { class: "ticket-ratio muted" });
  const gate = new GateBox();
  const maxLoss = h("span", { class: "ticket-loss" });
  const gain = h("span", { class: "ticket-gain" });
  const hold = new HoldButton({ label: "", onFire, className: "ticket-send" });
  const next = h("p", { class: "ticket-next", role: "status" });
  const mode = ([false, true] as const).map((free) =>
    h(
      "button",
      { type: "button", class: "seg-option", "data-free": String(free), "aria-pressed": "false" },
      t(free ? "trader.free.free" : "trader.free.rules"),
    ),
  );
  const freeNote = h("p", { class: "ticket-ref ticket-free", hidden: true }, t("trader.free.note"));
  const viewOnly = h("p", { class: "ticket-view-only", hidden: true });
  const refNote = h("p", { class: "ticket-ref muted", hidden: true }, t("trader.ticket.refNote"));
  const form = h(
    "div",
    { class: "ticket-form" },
    h(
      "div",
      { class: "seg ticket-mode", role: "group", "aria-label": t("trader.free.group") },
      ...mode,
    ),
    freeNote,
    h("div", { class: "ticket-sides" }, sell, buy),
    h(
      "div",
      { class: "ticket-types", role: "group", "aria-label": t("trader.ticket.typeGroup") },
      ...types,
    ),
    priceField,
    h(
      "div",
      { class: "ticket-grid" },
      h("div", { class: "ticket-col" }, field(t("trader.ticket.stop"), sl, slDist), quickStop),
      h("div", { class: "ticket-col" }, field(t("trader.ticket.target"), tp, tpDist), quickTarget),
      field(t("trader.ticket.lots"), lots, minus, plus),
      field(
        t("trader.ticket.risk"),
        risk,
        h("span", { class: "ticket-unit" }, t("trader.ticket.riskUnit")),
      ),
    ),
    quickRisk,
    h("div", { class: "ticket-outcome" }, maxLoss, ratio, gain),
    hold.el,
    next,
    gate.el,
    refNote,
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
    quickRisk,
    quickStop,
    quickTarget,
    maxLoss,
    ratio,
    gain,
    hold,
    next,
    viewOnly,
    refNote,
    mode,
    freeNote,
  };
}

export type TicketDom = ReturnType<typeof buildTicketDom>;

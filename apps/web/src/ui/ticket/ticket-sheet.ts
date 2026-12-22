// Order ticket on tablets: below
// 1024 px the ticket has no column of its own. A quick bar under the chart (Sell, Buy) opens it as
// a sheet from the right; the sheet closes with its close button or Esc. A draft from the command
// box or the assistant opens it too. From 1024 px the ticket is the workbench column and the quick
// bar and close button are hidden (styles/tablet.css). Opening the sheet only shows the ticket;
// sending still needs the hold on the ticket's own button.
import type { Side } from "@glot-studio/paper";
import { t } from "../../i18n";
import { h } from "../dom";
import type { Ticket } from "./ticket";

/** Width below which the ticket is a sheet; the same value as `styles/tablet.css`. */
export const SHEET_QUERY = "(max-width: 1023px)";

export interface TicketSheet {
  /** The quick bar; append it to the chart panel. */
  readonly bar: HTMLElement;
  open(side?: Side): void;
  close(): void;
  isOpen(): boolean;
}

const narrow = (): boolean => window.matchMedia(SHEET_QUERY).matches;

export function mountTicketSheet(
  ticket: Ticket,
  workbench: HTMLElement,
  subscribe: (fn: () => void) => void,
): TicketSheet {
  const quick = (side: Side) =>
    h(
      "button",
      { type: "button", class: "ticket-quick-side", "data-side": side },
      h("span", {}, t(side === "BUY" ? "trader.buy" : "trader.sell")),
      h("span", { class: "ticket-quick-price" }, "–"),
    );
  const sell = quick("SELL");
  const buy = quick("BUY");
  const bar = h(
    "div",
    { class: "ticket-quick", role: "group", "aria-label": t("trader.ticket.quick") },
    sell,
    buy,
  );
  const closeBtn = h(
    "button",
    { type: "button", class: "ticket-close", "aria-label": t("trader.ticket.close") },
    "×",
  );
  ticket.dom.el.querySelector(".ticket-head")?.append(closeBtn);

  let opener: HTMLElement | null = null;
  const isOpen = () => workbench.dataset.ticket === "open";

  const open = (side?: Side) => {
    if (side) ticket.setSide(side);
    if (!narrow()) return;
    if (!isOpen()) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      workbench.dataset.ticket = "open";
    }
  };
  const close = () => {
    if (!isOpen()) return;
    delete workbench.dataset.ticket;
    if (opener?.isConnected) opener.focus();
    opener = null;
  };

  const openFrom = (side: Side) => () => {
    open(side);
    const pressed = side === "BUY" ? ticket.dom.buy : ticket.dom.sell;
    if (!ticket.dom.form.hidden) pressed.focus();
    else closeBtn.focus();
  };
  sell.addEventListener("click", openFrom("SELL"));
  buy.addEventListener("click", openFrom("BUY"));
  closeBtn.addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) close();
  });
  window.matchMedia(SHEET_QUERY).addEventListener("change", (e) => {
    if (!e.matches) delete workbench.dataset.ticket;
  });
  ticket.reveal = () => open();

  // The quick bar shows the ticket's own prices.
  const mirror = () => {
    for (const [btn, src] of [
      [sell, ticket.dom.sell],
      [buy, ticket.dom.buy],
    ] as const) {
      const price = src.querySelector(".ticket-side-price")?.textContent ?? "–";
      const out = btn.querySelector(".ticket-quick-price");
      if (out && out.textContent !== price) out.textContent = price;
    }
  };
  subscribe(mirror);
  mirror();

  return { bar, open, close, isOpen };
}

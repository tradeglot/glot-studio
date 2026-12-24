// What a newcomer sees in the positions area before their first paper order: three steps, each
// with a button to the place where it happens. It gives way to the table with the first order.
import { t } from "../../i18n";
import { h } from "../dom";

const visible = (selector: string): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((e) => e.offsetParent !== null);

/** The ticket's Buy button, or below 1024 px the quick bar that opens the ticket. */
function goToTicket(): void {
  const side = visible(".trader-ticket .ticket-side[data-side=BUY]");
  if (side) side.focus();
  else visible(".ticket-quick-side[data-side=BUY]")?.click();
}

export function firstSteps(): HTMLElement {
  const step = (n: 1 | 2 | 3, action?: () => void) =>
    h(
      "li",
      { class: "first-step" },
      h("span", { class: "first-step-n", "aria-hidden": "true" }, String(n)),
      h("strong", {}, t(`trader.first.${n}.title`)),
      h("p", { class: "muted" }, t(`trader.first.${n}.text`)),
      action
        ? h(
            "button",
            { type: "button", class: "btn btn-small", "data-step-action": n, onclick: action },
            t(`trader.first.${n}.action` as "trader.first.1.action"),
          )
        : null,
    );
  return h(
    "ol",
    { class: "first-steps", "aria-label": t("trader.first.title") },
    step(1, () => visible(".trader-kbd")?.click()),
    step(2, goToTicket),
    step(3),
  );
}

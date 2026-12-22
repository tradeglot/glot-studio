// Bell in the Trader top bar, right of the account chip: the number of unread "Needs you" inbox items; a click opens the
// Assistant section on the Inbox tab (`#trade/assistant/inbox`).
import { t } from "../i18n";
import type { Inbox } from "../trader/inbox";
import { h } from "./dom";
import { icon } from "./layout";

const BELL = "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0";

export function mountBell(host: HTMLElement, inbox: Inbox, open: () => void): HTMLElement {
  const badge = h("span", { class: "trader-bell-count", "aria-hidden": "true" });
  const btn = h(
    "button",
    { type: "button", class: "trader-bell", onclick: () => open() },
    icon(BELL),
    badge,
  );
  const paint = () => {
    const n = inbox.count();
    badge.textContent = n > 99 ? "99+" : String(n);
    badge.hidden = n === 0;
    btn.dataset.count = String(n);
    const label = n ? t("trader.bell.label", { n }) : t("trader.bell.none");
    btn.setAttribute("aria-label", label);
    btn.title = label;
  };
  inbox.subscribe(paint);
  paint();
  host.append(btn);
  return btn;
}

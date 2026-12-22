// The header actions as one menu in the Trader role: library, strategy check, share, git, docs,
// language, settings and theme matter less than the chart and the ticket while trading, so they
// fold behind a "Menu" button (CSS shows the button in that role only; the Developer role keeps
// the row of buttons). The buttons themselves are the same elements in both roles.
import { t } from "../i18n";
import { h } from "./dom";
import { icon } from "./layout";

const DOTS = "M4 7h16M4 12h16M4 17h16";

export function mountHeaderMenu(actions: HTMLElement): HTMLButtonElement {
  const button = h(
    "button",
    {
      type: "button",
      class: "header-menu",
      "aria-label": t("header.menu"),
      "aria-controls": "header-actions",
      "aria-expanded": "false",
      title: t("header.menu"),
      onclick: () => set(!open()),
    },
    icon(DOTS),
  );
  actions.id = "header-actions";
  actions.before(button);
  const open = () => actions.dataset.open === "true";
  function set(on: boolean): void {
    actions.dataset.open = String(on);
    button.setAttribute("aria-expanded", String(on));
    if (on) actions.querySelector<HTMLElement>("button:not([hidden]), a")?.focus();
  }
  actions.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("button, a")) set(false);
  });
  document.addEventListener("pointerdown", (e) => {
    if (!open() || !(e.target instanceof Node)) return;
    if (!actions.contains(e.target) && !button.contains(e.target)) set(false);
  });
  actions.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    set(false);
    button.focus();
  });
  return button;
}

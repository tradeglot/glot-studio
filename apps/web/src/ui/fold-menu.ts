// A row of buttons folded behind one button on computers: the header's Menu and the editor's
// "More". The buttons keep their own elements, so a phone shows the same ones in a row
// (`styles/frame.css` folds them on wider screens only). Esc and a press outside close the menu.
import { isPhone, PHONE_QUERY } from "./phone";
import { h } from "./dom";
import { icon, type Layout } from "./layout";

export const MENU_ICON = "M4 7h16M4 12h16M4 17h16";
export const MORE_ICON = "M5 12h.01M12 12h.01M19 12h.01";

/** Puts a button before `list` that opens and closes it as a menu. */
export function foldMenu(
  list: HTMLElement,
  o: { id: string; label: string; className: string; path: string },
): HTMLButtonElement {
  const button = h(
    "button",
    {
      type: "button",
      class: `fold-button ${o.className}`,
      "aria-label": o.label,
      "aria-controls": o.id,
      "aria-expanded": "false",
      title: o.label,
      onclick: () => set(!open()),
    },
    icon(o.path),
  );
  list.id = o.id;
  list.classList.add("fold-list");
  list.before(button);
  const open = () => list.dataset.open === "true";
  function set(on: boolean): void {
    list.dataset.open = String(on);
    button.setAttribute("aria-expanded", String(on));
    if (!on) return;
    const items = [...list.querySelectorAll<HTMLElement>("button, a")];
    items.find((e) => e.offsetParent !== null)?.focus();
  }
  list.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("button, a")) set(false);
  });
  document.addEventListener("pointerdown", (e) => {
    if (!open() || !(e.target instanceof Node)) return;
    if (!list.contains(e.target) && !button.contains(e.target)) set(false);
  });
  list.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    set(false);
    button.focus();
  });
  return button;
}

/**
 * Computers: `main` stands in the header beside the account and `rail` in the Developer rail.
 * Phones have neither place, so there the header's row has them all, in the order of `row`.
 */
export function placeActions(
  layout: Layout,
  { main, rail, row }: Record<"main" | "rail" | "row", HTMLElement[]>,
): void {
  const place = () => {
    if (isPhone()) layout.headerActions.prepend(...row);
    else {
      layout.headerMain.append(...main);
      layout.activity.append(...rail);
    }
  };
  window.matchMedia(PHONE_QUERY).addEventListener("change", place);
  place();
}

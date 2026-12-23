// Head of a Trader section with tabs: title, tab list (arrow keys move), and the pane shown for
// each tab. The tab is in the address: `#trade/<section>` for the first, `#trade/<section>/<tab>`
// for the others, read when the section is built and on every address change.
import { h } from "./dom";
import { HASH_PREFIX, type SectionId } from "./trader-sections";

export interface SectionTab<T extends string> {
  id: T;
  label: string;
  body: HTMLElement;
}

export interface SectionTabs<T extends string> {
  readonly current: T;
  show(tab: T): void;
}

/** The tab `hash` names in `section`: the first for the bare address, null for another section. */
export function tabOf<T extends string>(
  hash: string,
  section: SectionId,
  tabs: readonly T[],
): T | null {
  const base = HASH_PREFIX + section;
  if (hash === base) return tabs[0] ?? null;
  return tabs.find((id) => hash === `${base}/${id}`) ?? null;
}

export function mountSectionTabs<T extends string>(
  host: HTMLElement,
  section: SectionId,
  title: string,
  tabs: readonly SectionTab<T>[],
  onShow: (tab: T) => void = () => undefined,
): SectionTabs<T> {
  const ids = tabs.map((x) => x.id);
  const base = HASH_PREFIX + section;
  let current = tabOf(location.hash, section, ids) ?? ids[0]!;
  const buttons = tabs.map((x) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `${section}-tab-${x.id}`,
        class: "pf-tab",
        "data-tab": x.id,
        "aria-controls": `${section}-pane-${x.id}`,
        onclick: () => show(x.id),
      },
      x.label,
    ),
  );
  const panes = tabs.map((x) =>
    h(
      "div",
      {
        role: "tabpanel",
        id: `${section}-pane-${x.id}`,
        class: "section-pane",
        "aria-labelledby": `${section}-tab-${x.id}`,
      },
      x.body,
    ),
  );

  function show(id: T): void {
    current = id;
    buttons.forEach((b, i) => {
      const on = ids[i] === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      panes[i]!.hidden = !on;
    });
    // In step with the address, without a new history entry.
    if (location.hash.startsWith(base)) {
      const want = id === ids[0] ? base : `${base}/${id}`;
      if (location.hash !== want) history.replaceState(history.state, "", want);
    }
    onShow(id);
  }

  const list = h("div", { class: "pf-tabs", role: "tablist", "aria-label": title }, ...buttons);
  list.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const step = e.key === "ArrowRight" ? 1 : ids.length - 1;
    const i = (ids.indexOf(current) + step) % ids.length;
    show(ids[i]!);
    buttons[i]!.focus();
  });
  host.classList.add("tabbed-section");
  host.append(
    h("div", { class: "pf-head" }, h("h2", { class: "pf-title" }, title), list),
    ...panes,
  );
  show(current);
  window.addEventListener("hashchange", () => {
    const tab = tabOf(location.hash, section, ids);
    if (tab && tab !== current) show(tab);
  });
  return {
    get current() {
      return current;
    },
    show,
  };
}

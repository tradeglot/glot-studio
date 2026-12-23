// Trader rail: in the Trader role a
// rail of sections (`trader-sections.ts`) replaces the activity bar; the Developer role keeps the activity bar as it
// is. Trade is the workbench; the other sections cover it with their own view. The section is
// in the address (`#trade/<id>`, read at start and on back/forward), remembered in this browser,
// and reachable with Alt+1…7.
import { t } from "../i18n";
import { mountAccountChip, type AccountChip } from "./account-chip";
import { h } from "./dom";
import { icon, type Layout } from "./layout";
import type { Role } from "./roles";
import {
  HASH_PREFIX,
  SECTIONS,
  currentHash,
  isSection,
  sectionFromHash,
  type SectionId,
} from "./trader-sections";

export const SECTION_KEY = "glot.trader.section";

/** What the rail needs from the role switch (`roles.ts`). */
export interface RoleSource {
  role: () => Role;
  onChange: (fn: (role: Role) => void) => void;
}

export interface TraderRail {
  readonly current: SectionId;
  readonly chip: AccountChip;
  show(id: SectionId): void;
  /** Called after a section is shown (also at start and on a role change). */
  onShow(fn: (id: SectionId) => void): void;
  /**
   * Phone layout: shows this section in any role, without changing the saved role or section;
   * null goes back to what the role shows.
   */
  hold(id: SectionId | null): void;
}

function savedSection(): SectionId {
  const fromHash = sectionFromHash(location.hash);
  if (fromHash) return fromHash;
  try {
    const saved = localStorage.getItem(SECTION_KEY);
    if (isSection(saved)) return saved;
  } catch {
    // storage blocked: start on Trade
  }
  return "market";
}

/** Alt+1…7 by physical key, so it works where Alt+digit types a symbol (macOS). */
function sectionKey(e: KeyboardEvent): SectionId | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const m = /^Digit([1-9])$/.exec(e.code);
  return m ? (SECTIONS[Number(m[1]) - 1]?.id ?? null) : null;
}

/** Mounts the rail, the section views and the account chip (after the trader bar in `roles`). */
export function mountTraderRail(layout: Layout, roles: RoleSource): TraderRail {
  const chip = mountAccountChip(layout.roles);
  let current = savedSection();
  let held: SectionId | null = null;
  const views = new Map<SectionId, HTMLElement>();
  const shownSubs: ((id: SectionId) => void)[] = [];
  const view = h("div", { class: "trader-section-view", hidden: true });
  const buttons = SECTIONS.map((s, i) =>
    h(
      "button",
      {
        type: "button",
        class: "trader-rail-item",
        "data-section": s.id,
        "data-group": s.group ?? "",
        title: `${t(s.label)} (${t("trader.shortcut", { n: i + 1 })})`,
        "aria-keyshortcuts": `Alt+${i + 1}`,
        onclick: () => show(s.id),
      },
      icon(s.icon),
      h("span", { class: "trader-rail-label" }, t(s.label)),
    ),
  );
  const rail = h("nav", { class: "trader-rail", "aria-label": t("trader.rail") }, ...buttons);
  layout.workbench.prepend(rail);
  layout.workbench.append(view);

  function viewFor(id: SectionId): HTMLElement | null {
    const section = SECTIONS.find((s) => s.id === id);
    if (!section?.mount) return null;
    let el = views.get(id);
    if (!el) {
      el = h("section", {
        class: "trader-section",
        "data-section": id,
        "aria-label": t(section.label),
      });
      section.mount(el, show);
      views.set(id, el);
      view.append(el);
    }
    return el;
  }

  function apply(): void {
    const at = held ?? (roles.role() === "trader" ? current : null);
    if (at) layout.workbench.dataset.section = at;
    else delete layout.workbench.dataset.section;
    const shown = at ? viewFor(at) : null;
    view.hidden = !shown;
    for (const [, el] of views) el.hidden = el !== shown;
    for (const b of buttons) {
      if (b.dataset.section === current) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    if (at) for (const fn of shownSubs) fn(at);
  }

  function show(id: SectionId): void {
    current = id;
    try {
      localStorage.setItem(SECTION_KEY, id);
    } catch {
      // not remembered this time
    }
    // Only take over the fragment when it is free or already ours (`#share=` links use it too).
    if (roles.role() === "trader" && (!location.hash || location.hash.startsWith(HASH_PREFIX))) {
      if (sectionFromHash(location.hash) !== id) location.hash = HASH_PREFIX + id;
    }
    apply();
  }

  // An address from before a section moved is rewritten, so every view reads today's form.
  const modernize = () => {
    const now = currentHash(location.hash);
    if (now !== location.hash) history.replaceState(history.state, "", now);
  };
  modernize();
  window.addEventListener("hashchange", () => {
    modernize();
    const id = sectionFromHash(location.hash);
    if (id && id !== current) show(id);
  });
  document.addEventListener("keydown", (e) => {
    if (roles.role() !== "trader") return;
    const id = sectionKey(e);
    if (!id) return;
    e.preventDefault();
    show(id);
    rail.querySelector<HTMLElement>(`[data-section="${id}"]`)?.focus();
  });
  roles.onChange(() => apply());
  apply();
  return {
    chip,
    get current() {
      return held ?? current;
    },
    show,
    hold(id) {
      if (id === held) return;
      held = id;
      apply();
    },
    onShow: (fn) => void shownSubs.push(fn),
  };
}

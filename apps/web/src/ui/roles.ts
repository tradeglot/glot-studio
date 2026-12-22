// Role workspaces: one Studio, one
// account, several roles. The role sets the default layout only, never data access, and each
// role remembers its own layout. Phase 1 builds Trader and Developer; Broker and Partner are
// shown as coming later (no real-money or broker operations path in Phase 1).
import { t, type MessageKey } from "../i18n";
import type { Collapse, Region } from "./collapse";
import { h } from "./dom";

export type Role = "trader" | "developer" | "broker" | "partner";

interface RoleInfo {
  id: Role;
  /** Built in this phase; the others show as disabled with a note. */
  ready: boolean;
  /** Areas closed by default, before the person changes anything. */
  closed: readonly Region[];
}

export const ROLES: readonly RoleInfo[] = [
  // Chart first: files, editor and bottom panel tucked away, so the chart takes the screen.
  { id: "trader", ready: true, closed: ["explorer", "editor"] },
  // Code first: files, editor, bottom panel and chart all open (the Studio as before roles).
  { id: "developer", ready: true, closed: [] },
  { id: "broker", ready: false, closed: [] },
  { id: "partner", ready: false, closed: [] },
];

const KEY = "glot-studio.role";

export function loadRole(): Role {
  try {
    const saved = localStorage.getItem(KEY);
    const found = ROLES.find((r) => r.id === saved && r.ready);
    if (found) return found.id;
  } catch {
    // storage blocked: use the default
  }
  return "developer";
}

const label = (r: Role) => t(`role.${r}` as MessageKey);
const note = (r: RoleInfo) => t(`role.${r.id}.${r.ready ? "note" : "later"}` as MessageKey);

/** The role switch for the top bar: buttons on wide screens, a menu on narrow ones. */
export function mountRoleSwitch(
  host: HTMLElement,
  collapse: Collapse,
): { role: () => Role; onChange: (fn: (role: Role) => void) => void } {
  let role = loadRole();
  const listeners: ((role: Role) => void)[] = [];
  const buttons = ROLES.map((r) =>
    h(
      "button",
      {
        type: "button",
        class: "role-option",
        "data-role": r.id,
        disabled: !r.ready,
        title: note(r),
        onclick: () => pick(r.id),
      },
      label(r.id),
    ),
  );
  const group = h(
    "div",
    { class: "role-switch", role: "group", "aria-label": t("role.switch") },
    ...buttons,
  );
  const select = h(
    "select",
    {
      class: "role-select",
      "aria-label": t("role.switch"),
      onchange: (e: Event) => pick((e.target as HTMLSelectElement).value as Role),
    },
    ...ROLES.map((r) =>
      h(
        "option",
        { value: r.id, disabled: !r.ready },
        r.ready ? label(r.id) : `${label(r.id)} · ${t("role.soon")}`,
      ),
    ),
  );
  const mode = h(
    "span",
    { class: "mode-label mode-paper", title: t("mode.paper.note") },
    t("mode.paper"),
  );
  host.append(group, select, mode);

  function pick(next: Role): void {
    const info = ROLES.find((r) => r.id === next);
    if (!info?.ready) return;
    role = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // not remembered this time
    }
    show();
  }

  function show(): void {
    const info = ROLES.find((r) => r.id === role)!;
    collapse.useRole(role, info.closed);
    document.body.dataset.role = role;
    select.value = role;
    for (const b of buttons) {
      const on = b.dataset.role === role;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    }
    for (const fn of listeners) fn(role);
  }

  show();
  return { role: () => role, onChange: (fn) => listeners.push(fn) };
}

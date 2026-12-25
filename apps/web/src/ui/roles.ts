// Role workspaces: one Studio, one
// account, several roles. The role sets the default layout only, never data access, and each
// role remembers its own layout. A first visit starts in Trader, where a newcomer can trade on
// paper at once; links to code and phones (view and run code) start in Developer.
import { t, type MessageKey } from "../i18n";
import { demoAsked, demoOpen } from "./broker/offer";
import type { Collapse, Region } from "./collapse";
import { h } from "./dom";
import { nodeAsked, nodeOffered } from "./node/offer";
import { isPhone } from "./phone";

export type Role = "trader" | "developer" | "node" | "broker";

interface RoleInfo {
  id: Role;
  /** Areas closed by default, before the person changes anything. */
  closed: readonly Region[];
}

export const ROLES: readonly RoleInfo[] = [
  // Chart first: files, editor and bottom panel tucked away, so the chart takes the screen.
  { id: "trader", closed: ["explorer", "editor"] },
  // Code first: files, editor, bottom panel and chart all open (the Studio as before roles).
  { id: "developer", closed: [] },
];

/** Offered only while the Broker demo is open in this browser (`broker/mount.ts`). */
const BROKER: RoleInfo = { id: "broker", closed: [] };

/** Open by invitation: offered after its address was followed in this browser (`node/offer.ts`). */
const NODE: RoleInfo = { id: "node", closed: [] };

const offered = (): readonly RoleInfo[] => [
  ...ROLES,
  ...(nodeOffered() ? [NODE] : []),
  ...(demoOpen() && !isPhone() ? [BROKER] : []),
];

const KEY = "glot-studio.role";

export function loadRole(): Role {
  if (demoAsked() && !isPhone()) return "broker";
  if (nodeAsked()) return "node";
  try {
    const saved = localStorage.getItem(KEY);
    const found = offered().find((r) => r.id === saved);
    if (found) return found.id;
  } catch {
    // storage blocked: use the default
  }
  return isPhone() || location.hash.startsWith("#share=") ? "developer" : "trader";
}

const label = (r: Role) => t(`role.${r}` as MessageKey);
const note = (r: Role) => t(`role.${r}.note` as MessageKey);

export interface RoleSwitch {
  role: () => Role;
  onChange: (fn: (role: Role) => void) => void;
  /** Goes to a role; one that was not offered at the start joins the switch. */
  choose: (role: Role) => void;
}

/** The role switch for the top bar: buttons on wide screens, a menu on narrow ones. */
export function mountRoleSwitch(host: HTMLElement, collapse: Collapse): RoleSwitch {
  let role = loadRole();
  let choices = offered();
  const listeners: ((role: Role) => void)[] = [];
  const button = (r: RoleInfo) =>
    h(
      "button",
      {
        type: "button",
        class: "role-option",
        "data-role": r.id,
        title: note(r.id),
        onclick: () => pick(r.id),
      },
      label(r.id),
    );
  const option = (r: RoleInfo) => h("option", { value: r.id }, label(r.id));
  let buttons = choices.map(button);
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
    ...choices.map(option),
  );
  const mode = h(
    "span",
    { class: "mode-label mode-paper", title: t("mode.paper.note") },
    t("mode.paper"),
  );
  host.append(group, select, mode);

  function choose(next: Role): void {
    if (next === "node" && !choices.includes(NODE)) {
      choices = [...choices.slice(0, ROLES.length), NODE, ...choices.slice(ROLES.length)];
      buttons = choices.map(button);
      group.replaceChildren(...buttons);
      select.replaceChildren(...choices.map(option));
    }
    pick(next);
  }

  function pick(next: Role): void {
    role = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // not remembered this time
    }
    show();
  }

  function show(): void {
    const info = choices.find((r) => r.id === role)!;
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
  return { role: () => role, onChange: (fn) => listeners.push(fn), choose };
}

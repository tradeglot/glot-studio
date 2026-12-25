// Opens the Node workspace when its role is chosen or its address (`#node…`) is followed, on any screen size.
import { h } from "../dom";
import type { Layout } from "../layout";
import { isPhone } from "../phone";
import type { Role } from "../roles";
import { nodeAsked } from "./offer";
import type { Workspace } from "./workspace";

interface RoleSource {
  role: () => Role;
  onChange: (fn: (role: Role) => void) => void;
  choose: (role: Role) => void;
}

export function mountNode(layout: Layout, roles: RoleSource): void {
  const host = h("div", { class: "node-host", hidden: true });
  layout.workbench.append(host);
  let loading: Promise<Workspace> | null = null;

  /** Phones have no role switch, so the way back goes to the Account view, where the link to here is. */
  function leave(): void {
    roles.choose(isPhone() ? "developer" : "trader");
    location.hash = "#trade/account";
  }

  async function show(role: Role): Promise<void> {
    host.hidden = role !== "node";
    if (role !== "node") {
      // The address would open the workspace again on the next visit.
      if (nodeAsked()) history.replaceState(history.state, "", location.pathname + location.search);
      if (loading) (await loading).close();
      return;
    }
    loading ??= import("./workspace").then((m) => {
      const w = m.mountWorkspace(leave);
      host.append(w.root);
      return w;
    });
    const w = await loading;
    if (roles.role() === "node") w.open();
  }

  roles.onChange((r) => void show(r));
  void show(roles.role());
  const follow = () => {
    if (!nodeAsked()) return;
    if (roles.role() === "node") void show("node");
    else roles.choose("node");
  };
  window.addEventListener("hashchange", follow);
  window.addEventListener("popstate", follow);
}

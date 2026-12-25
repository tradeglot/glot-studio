// Opens the Broker workspace demo: a preview for brokers, reached by its address (`#broker`) and
// not offered in the role switch until then. Leaving it takes the role away again.
import { t } from "../../i18n";
import { h } from "../dom";
import type { Layout } from "../layout";
import { isPhone } from "../phone";
import type { Role } from "../roles";
import { toast } from "../toast";
import { closeDemo } from "./offer";
import { BROKER_HASH, brokerSection } from "./sections";
import type { Workspace } from "./workspace";

interface RoleSource {
  role: () => Role;
  onChange: (fn: (role: Role) => void) => void;
}

export function mountBrokerDemo(layout: Layout, roles: RoleSource): void {
  const host = h("div", { class: "broker-host", hidden: true });
  layout.workbench.append(host);
  let loading: Promise<Workspace> | null = null;

  function leave(): void {
    closeDemo();
    history.replaceState(null, "", location.pathname + location.search);
    location.reload();
  }

  async function show(role: Role): Promise<void> {
    host.hidden = role !== "broker";
    if (role !== "broker") {
      // The address would open the demo again on the next visit.
      if (brokerSection(location.hash))
        history.replaceState(history.state, "", location.pathname + location.search);
      return;
    }
    loading ??= import("./workspace").then((m) => {
      const w = m.mountWorkspace(leave);
      host.append(w.root);
      return w;
    });
    const w = await loading;
    if (roles.role() === "broker") w.open();
  }

  roles.onChange((r) => void show(r));
  if (isPhone() && brokerSection(location.hash)) toast(t("broker.demo.phone"), "info", 8000);
  else void show(roles.role());
  // The link followed inside an open Studio: the role switch is built at start, so start again.
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith(BROKER_HASH) && roles.role() !== "broker" && !isPhone())
      location.reload();
  });
}

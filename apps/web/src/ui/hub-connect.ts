// "TradeGlot account" in Settings, offered only in a Studio without TradeGlot's hosting: connect
// (sign in on TradeGlot's page, PKCE), see the state, disconnect. Scores of the signal partner then
// come straight from the MCP hub (hub/direct.ts). Read-only: nothing here can trade.
import { t, type MessageKey } from "../i18n";
import { canConnect, directState, disconnect } from "../hub/direct";
import { finishSignIn, startSignIn } from "../hub/oauth";
import { h } from "./dom";
import { toast } from "./toast";

/** The Settings block, or null when the hosting already provides the partner. */
export function hubSettings(): HTMLElement | null {
  if (!canConnect()) return null;
  const status = h("p", { class: "muted", "data-hub-state": directState() });
  const paint = () => {
    status.dataset.hubState = directState();
    status.textContent = t(`hub.state.${directState()}` as MessageKey);
  };
  paint();
  const connect = h(
    "button",
    {
      type: "button",
      class: "btn btn-small",
      "data-action": "hub-connect",
      onclick: () =>
        void startSignIn().catch((e: unknown) => {
          status.textContent = t("hub.failed", {
            error: e instanceof Error ? e.message : String(e),
          });
        }),
    },
    t("hub.connect"),
  );
  const off = h(
    "button",
    {
      type: "button",
      class: "btn btn-small",
      "data-action": "hub-disconnect",
      onclick: () => (disconnect(), paint(), location.reload()),
    },
    t("hub.disconnect"),
  );
  if (directState() === "off") off.hidden = true;
  return h(
    "fieldset",
    { "data-section": "hub" },
    h("legend", {}, t("hub.title")),
    h("p", { class: "muted" }, t("hub.note")),
    status,
    connect,
    off,
  );
}

/** At start: finishes a sign-in that just came back and says how it went. */
export async function finishHubSignIn(): Promise<void> {
  const r = await finishSignIn();
  if (r === "connected") toast(t("hub.back.connected"));
  else if (r) toast(t("hub.back.failed"), "problem");
}

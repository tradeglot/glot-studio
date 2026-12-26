// The way from the Account section to the Node workspace, also for people who still have to type
// their invitation code. Not drawn where the server does not have it.
import { t } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { ownAiState } from "../../trader/own-ai";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { nodeOffered } from "./offer";
import { NODE_HASH } from "./sections";

export function nodeCard(d: AccountData | null): HTMLElement | null {
  if (!d || !nodeOffered() || (d.signedIn && !d.ownAi && !d.early)) return null;
  const own = d.ownAi;
  const joined = own || (d.early && d.early.state !== "none");
  const c = card(
    "ac-node",
    t("mach.title"),
    h("a", { class: "btn", href: NODE_HASH }, t("node.open")),
  );
  c.body.append(
    h(
      "p",
      {},
      own
        ? t(`acct.own.${own.on ? "on" : "off"}.${ownAiState(own)}`)
        : t(joined ? "mach.empty" : "mach.invite.text"),
    ),
  );
  return c.el;
}

// The way from the Account section to the Node workspace, for people with a trial or a license.
import { t } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { ownAiState } from "../../trader/own-ai";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { NODE_HASH } from "./sections";

export function nodeCard(d: AccountData | null): HTMLElement | null {
  if (!d?.signedIn || (!d.ownAi && (!d.early || d.early.state === "none"))) return null;
  const own = d.ownAi;
  const c = card(
    "ac-node",
    t("mach.title"),
    h("a", { class: "btn", href: NODE_HASH }, t("node.open")),
  );
  c.body.append(
    h("p", {}, own ? t(`acct.own.${own.on ? "on" : "off"}.${ownAiState(own)}`) : t("mach.empty")),
  );
  return c.el;
}

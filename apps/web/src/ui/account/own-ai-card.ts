// "AI on my machine" card of the Account tab, shown to people with a Glot Local license. One switch; it
// says plainly that a machine that is off means no answer, never another server's answer.
import { t } from "../../i18n";
import { accountApi } from "../../account/api";
import { ownAiState, parseOwnAi, type OwnAi } from "../../trader/own-ai";
import { h } from "../dom";
import { card } from "../portfolio/parts";

const MANAGE = "https://tradeglot.com/local/license/";

export function ownAiCard(first: OwnAi): HTMLElement {
  const c = card(
    "ac-own-ai",
    t("acct.own.title"),
    h(
      "a",
      { class: "btn btn-ghost", href: MANAGE, target: "_blank", rel: "noopener" },
      t("acct.own.manage"),
    ),
  );
  const input = h("input", {
    type: "checkbox",
    role: "switch",
    class: "ac-switch",
    id: "ac-own-ai-switch",
    "aria-describedby": "ac-own-ai-note",
  });
  const machines = h("ul", { class: "ac-own-machines" });
  const state = h("p", { class: "pf-note" });
  const failed = h("p", { class: "ac-share-status", role: "status" });
  let now = first;

  function draw(): void {
    const s = ownAiState(now);
    input.checked = now.on;
    input.disabled = !now.on && (s === "ended" || s === "noMachine" || s === "unknown");
    machines.replaceChildren(
      ...now.machines.map((m) =>
        h("li", {}, `${m.name}: ${t(m.online ? "acct.own.online" : "acct.own.offline")}`),
      ),
    );
    state.textContent = t(now.on ? `acct.own.on.${s}` : `acct.own.off.${s}`);
  }

  input.addEventListener("change", () => {
    const on = input.checked;
    input.disabled = true;
    failed.textContent = "";
    accountApi("account/own-ai", { method: "PUT", body: { on } })
      .then(
        // Turned off with no license left, there is nothing more to show than "off".
        (r) => (now = parseOwnAi(r) ?? { ...now, on: false }),
        () => (failed.textContent = t(on ? "acct.own.failedOn" : "acct.own.failedOff")),
      )
      .finally(draw);
  });
  c.body.append(
    h(
      "div",
      { class: "ac-share-row" },
      input,
      h(
        "div",
        {},
        h("label", { for: input.id, class: "ac-share-name" }, t("acct.own.switch")),
        h("div", { id: "ac-own-ai-note", class: "ac-share-note muted" }, t("acct.own.note")),
      ),
    ),
    machines,
    state,
    failed,
  );
  draw();
  return c.el;
}

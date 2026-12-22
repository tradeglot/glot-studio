// Right column of the Automation overview (C15): the level of each account, the four checks every
// order passes in order, and the signed A3 limits with "Sign again with passkey" (the mandate
// dialog, C17) and Revoke per mandate.
import { t, type MessageKey } from "../../i18n";
import type { Mandate } from "../../trader/auto-sessions";
import { deciderName } from "../../trader/mandates";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { dateOf, pct } from "./parts";

function levelRow(name: string, note: string, level: string): HTMLElement {
  return h(
    "li",
    { class: "auto-level", "data-level": level },
    h("div", {}, h("div", { class: "auto-level-name" }, name), h("div", { class: "muted" }, note)),
    h("span", { class: "auto-level-badge" }, level),
  );
}

export function levelsCard(mandates: Mandate[], venues: string[]): HTMLElement {
  const c = card("auto-levels", t("auto.levels.title"));
  const paper = mandates.length ? "A3" : "A2";
  c.body.append(
    h(
      "ul",
      { class: "auto-level-list" },
      levelRow(t("auto.levels.paper"), t(`auto.levels.paperNote.${paper}`), paper),
      ...venues.map((v) => levelRow(v, t("auto.levels.readOnly"), "A0")),
    ),
    h("p", { class: "pf-note muted" }, t("auto.levels.foot")),
  );
  return c.el;
}

export function checksCard(): HTMLElement {
  const c = card("auto-checks", t("auto.checks.title"));
  c.body.append(
    h(
      "ol",
      { class: "auto-checks-list" },
      ...[1, 2, 3, 4].map((n) =>
        h(
          "li",
          {},
          h("span", { class: "auto-check-n", "aria-hidden": "true" }, String(n)),
          h(
            "div",
            {},
            h("div", { class: "auto-level-name" }, t(`auto.checks.${n}.title` as MessageKey)),
            h("div", { class: "muted" }, t(`auto.checks.${n}.text` as MessageKey)),
          ),
        ),
      ),
    ),
  );
  return c.el;
}

export interface LimitActions {
  again: (m: Mandate) => void;
  revoke: (m: Mandate) => void;
  newA3: () => void;
}

export function limitsCard(mandates: Mandate[], act: LimitActions): HTMLElement {
  const c = card("auto-limits", t("auto.limits.title"));
  if (!mandates.length) {
    c.body.append(
      h("p", { class: "muted" }, t("auto.limits.none")),
      h(
        "button",
        { type: "button", class: "btn btn-ghost auto-sign", onclick: () => act.newA3() },
        t("auto.limits.newA3"),
      ),
    );
  }
  for (const m of mandates) {
    const who = deciderName(m.decider);
    c.body.append(
      h(
        "div",
        { class: "auto-limit", "data-mandate": m.id },
        h(
          "p",
          {},
          h("strong", {}, who),
          " · ",
          t("auto.limits.line", {
            symbols: m.symbols.join(", "),
            risk: pct(m.maxRiskPct),
            daily: pct(m.dailyLossPct),
            dd: pct(m.pauseDrawdownPct),
            open: m.maxOpen,
            ends: dateOf(m.endsAt),
          }),
        ),
        h(
          "div",
          { class: "auto-limit-buttons" },
          h(
            "button",
            {
              type: "button",
              class: "btn btn-ghost auto-sign",
              "aria-label": t("auto.limits.againFor", { name: who }),
              onclick: () => act.again(m),
            },
            t("auto.limits.again"),
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-ghost auto-revoke",
              "aria-label": t("auto.limits.revokeFor", { name: who }),
              onclick: () => act.revoke(m),
            },
            t("auto.limits.revoke"),
          ),
        ),
      ),
    );
  }
  return c.el;
}

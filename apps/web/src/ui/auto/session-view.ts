// One server-run session (C16 running view, without the mini chart): its P/L from the journal,
// what it may still do, what it runs, the last error, "Change", "Hold to delete" once stopped, "Hold to stop for good" (final on the server)
// and its newest 50 journal lines.
import { t } from "../../i18n";
import {
  pnlOf,
  type JournalRow,
  type Mandate,
  type ServerSession,
} from "../../trader/auto-sessions";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import { mayDo, type SessionAction } from "./ai-list";
import { badge, deciderOf, eventsTable, moneyOf, pct, pnlCell } from "./parts";

function strategyText(s: ServerSession): string {
  if (s.kind === "partner")
    return t("auto.view.partner", { id: String(s.config.strategyId ?? "–") });
  if (typeof s.config.source === "string") return t("auto.view.glot");
  const r = (s.config.rule ?? {}) as { fast?: number; slow?: number };
  return t("auto.view.rule", { fast: r.fast ?? "–", slow: r.slow ?? "–" });
}

/** Change and delete: a real bot was signed as it is, so only its owner's signature changes it. */
export interface ViewDeps {
  act: (id: string, action: SessionAction) => void;
  edit: (s: ServerSession) => void;
  remove: (s: ServerSession) => void;
}

function deleteRow(s: ServerSession, remove: ViewDeps["remove"]): HTMLElement {
  const b = new HoldButton({
    label: t("auto.delete"),
    ms: 1000,
    className: "auto-stop",
    onFire: () => remove(s),
  });
  b.button.dataset.action = "delete";
  b.button.setAttribute("aria-label", t("auto.deleteOne", { name: s.name }));
  return h(
    "div",
    { class: "auto-row-actions" },
    b.el,
    h("p", { class: "pf-note muted" }, t("auto.deleteNote")),
  );
}

function stopRow(s: ServerSession, { act, edit }: ViewDeps): HTMLElement {
  const stop = new HoldButton({
    label: t("auto.stop"),
    ms: 1000,
    className: "auto-stop",
    onFire: () => act(s.id, "stop"),
  });
  stop.button.dataset.action = "stop";
  stop.button.setAttribute("aria-label", t("auto.stopOne", { name: s.name }));
  const change = h(
    "button",
    { type: "button", class: "btn", "data-action": "edit", onclick: () => edit(s) },
    t("auto.edit"),
  );
  const signed = s.money === "real" && !s.unsigned;
  return h("div", { class: "auto-row-actions" }, signed ? "" : change, stop.el);
}

export function sessionView(
  s: ServerSession,
  journal: JournalRow[],
  mandates: Mandate[],
  deps: ViewDeps,
  close: () => void,
): HTMLElement {
  const c = card(
    "auto-view",
    t("auto.view.title", { name: s.name }),
    h(
      "button",
      { type: "button", class: "btn btn-ghost btn-small", onclick: close },
      t("auto.view.close"),
    ),
  );
  const facts: [string, string][] = [
    ...(s.state === "stopped"
      ? []
      : ([[t("auto.view.may"), mayDo(s, mandates, Date.now())]] as [string, string][])),
    [t("auto.view.runs"), strategyText(s)],
    [t("auto.form.symbol"), `${s.symbol} · ${s.timeframe}`],
    [t("auto.form.risk"), pct(s.config.riskPct)],
    [t("auto.form.stop"), pct(s.config.stopPct)],
    [t("auto.form.target"), pct(s.config.targetPct)],
    [t("auto.form.maxOpen"), String(s.config.maxPositions ?? "–")],
  ];
  c.body.append(
    h(
      "div",
      { class: "auto-view-head" },
      h("div", {}, h("div", { class: "muted" }, t("auto.view.pnl")), pnlCell(pnlOf(journal))),
      h(
        "div",
        { class: "auto-view-badges" },
        badge("decider", t(deciderOf(s))),
        moneyOf(s),
        badge(s.state, t(s.unsigned ? "auto.unsigned" : `auto.state.${s.state}`)),
      ),
    ),
    h(
      "dl",
      { class: "auto-facts" },
      ...facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", { class: "num" }, v)]),
    ),
    s.lastError
      ? h(
          "p",
          { class: "auto-last-error", role: "note" },
          t("auto.view.lastError", { text: s.lastError }),
        )
      : "",
    s.state === "stopped" || s.unsigned ? deleteRow(s, deps.remove) : "",
    s.state === "stopped" ? "" : stopRow(s, deps),
    eventsTable(journal),
  );
  return c.el;
}

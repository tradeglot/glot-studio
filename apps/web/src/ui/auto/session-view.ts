// One server-run session (C16 running view, without the mini chart): its P/L from the journal,
// badges, what it runs, the last error and its newest 50 journal lines.
import { t } from "../../i18n";
import { pnlOf, type JournalRow, type ServerSession } from "../../trader/auto-sessions";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { badge, eventsTable, paperBadge, pct, pnlCell } from "./parts";
import { deciderOf } from "./sessions-table";

function strategyText(s: ServerSession): string {
  if (s.kind === "partner")
    return t("auto.view.partner", { id: String(s.config.strategyId ?? "–") });
  if (typeof s.config.source === "string") return t("auto.view.glot");
  const r = (s.config.rule ?? {}) as { fast?: number; slow?: number };
  return t("auto.view.rule", { fast: r.fast ?? "–", slow: r.slow ?? "–" });
}

export function sessionView(
  s: ServerSession,
  journal: JournalRow[],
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
        badge("decider", `${t(deciderOf(s))} · ${s.level}`),
        paperBadge(),
        badge(s.state, t(`auto.state.${s.state}`)),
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
    eventsTable(journal),
  );
  return c.el;
}

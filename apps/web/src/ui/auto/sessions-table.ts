// "Sessions" table of the Automation overview (C15): name, decider, account (Paper), level,
// symbol, state, session P/L from its journal, last error, Pause or Resume, and Stop behind a 1 s
// hold (stop is final on the server). Resume is off while TradeGlot's stop-all switch is on.
import { t, type MessageKey } from "../../i18n";
import { pnlOf, type JournalRow, type ServerSession } from "../../trader/auto-sessions";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { badge, paperBadge, pnlCell } from "./parts";

export type SessionAction = "pause" | "resume" | "stop";

export interface TableDeps {
  act: (id: string, action: SessionAction) => void;
  open: (id: string) => void;
}

const COLS = [
  "name",
  "decider",
  "account",
  "level",
  "symbol",
  "state",
  "pnl",
  "error",
  "actions",
] as const;

export const deciderOf = (s: ServerSession): MessageKey =>
  s.kind === "partner"
    ? "auto.decider.partner"
    : typeof s.config.source === "string"
      ? "auto.decider.glot"
      : "auto.decider.rule";

function actions(s: ServerSession, stopped: boolean, deps: TableDeps): HTMLElement {
  const cell = h("div", { class: "auto-row-actions" });
  if (s.state === "stopped") return cell;
  const resume = s.state === "paused";
  cell.append(
    h(
      "button",
      {
        type: "button",
        class: "btn btn-small",
        "data-action": resume ? "resume" : "pause",
        disabled: resume && stopped,
        "aria-label": t(resume ? "auto.resumeOne" : "auto.pauseOne", { name: s.name }),
        onclick: () => deps.act(s.id, resume ? "resume" : "pause"),
      },
      t(resume ? "auto.resume" : "auto.pause"),
    ),
  );
  const stop = new HoldButton({
    label: t("auto.stop"),
    ms: 1000,
    className: "auto-stop",
    onFire: () => deps.act(s.id, "stop"),
  });
  stop.button.dataset.action = "stop";
  stop.button.setAttribute("aria-label", t("auto.stopOne", { name: s.name }));
  cell.append(stop.el);
  return cell;
}

function row(
  s: ServerSession,
  journal: JournalRow[] | undefined,
  stopped: boolean,
  deps: TableDeps,
) {
  return h(
    "tr",
    { "data-session": s.id, "data-state": s.state },
    h(
      "td",
      {},
      h("button", { type: "button", class: "auto-link", onclick: () => deps.open(s.id) }, s.name),
    ),
    h("td", {}, badge("decider", t(deciderOf(s)))),
    h("td", {}, paperBadge()),
    h("td", {}, s.level),
    h("td", {}, `${s.symbol} · ${s.timeframe}`),
    h("td", {}, badge(s.state, t(`auto.state.${s.state}`))),
    h("td", { class: "num" }, pnlCell(journal ? pnlOf(journal) : null)),
    h("td", { class: "auto-error" }, s.lastError ?? ""),
    h("td", {}, actions(s, stopped, deps)),
  );
}

export function sessionsTable(
  sessions: ServerSession[],
  journals: Map<string, JournalRow[]>,
  stopped: boolean,
  deps: TableDeps,
): HTMLElement {
  if (!sessions.length) return h("p", { class: "auto-empty muted" }, t("auto.sessions.empty"));
  return h(
    "table",
    { class: "positions-table auto-sessions" },
    h("thead", {}, h("tr", {}, ...COLS.map((c) => h("th", { scope: "col" }, t(`auto.col.${c}`))))),
    h("tbody", {}, ...sessions.map((s) => row(s, journals.get(s.id), stopped, deps))),
  );
}

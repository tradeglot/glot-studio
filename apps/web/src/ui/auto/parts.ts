// Small builders shared by the Automation views: badges, event rows and number formats.
import { t, type MessageKey } from "../../i18n";
import { eventKind, type JournalRow, type ServerSession } from "../../trader/auto-sessions";
import { fmtMoney } from "../../trader/paper-math";
import { h } from "../dom";

export const timeOf = (at: number): string =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

/** A small outlined badge; `kind` picks the color in `styles/auto.css`. */
export const badge = (kind: string, text: string): HTMLElement =>
  h("span", { class: "auto-badge", "data-kind": kind }, text);

/** Whose money: teal for paper and demo, gold for real. */
export const moneyOf = (s: Pick<ServerSession, "money" | "accountNo">): HTMLElement => {
  if (s.money === "paper") return paperBadge();
  const no = s.accountNo ?? "";
  return badge(
    s.money === "real" ? "real" : "paper",
    t(s.money === "real" ? "auto.on.real" : "auto.on.demo", { no }),
  );
};

export const paperBadge = (): HTMLElement => badge("paper", t("trader.paper"));

/** P/L with its sign and direction (blue up, orange down), or a dash. */
export function pnlCell(pnl: number | null): HTMLElement {
  const dir = pnl === null || pnl === 0 ? "flat" : pnl > 0 ? "up" : "down";
  return h(
    "span",
    { class: "auto-pnl num", "data-dir": dir },
    pnl === null ? "–" : fmtMoney(pnl, true),
  );
}

/** Percent with up to two decimals: 0.5 → "0.50%". */
export const pct = (x: unknown): string =>
  typeof x === "number" && Number.isFinite(x)
    ? `${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
    : "–";

/** The events table: time, kind badge, text (newest first). */
export function eventsTable(rows: JournalRow[], names?: Map<string, string>): HTMLElement {
  if (!rows.length) return h("p", { class: "auto-empty muted" }, t("auto.events.empty"));
  return h(
    "table",
    { class: "positions-table auto-events" },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, t("auto.events.col.time")),
        h("th", { scope: "col" }, t("auto.events.col.kind")),
        h("th", { scope: "col" }, t("auto.events.col.text")),
      ),
    ),
    h(
      "tbody",
      {},
      ...rows.map((r) => {
        const k = eventKind(r.kind);
        const who = r.ref && names?.get(r.ref);
        return h(
          "tr",
          { "data-kind": k },
          h("td", { class: "num" }, timeOf(r.at)),
          h("td", {}, badge(k, t(`auto.event.${k}` as MessageKey))),
          h("td", { class: "journal-text" }, who ? `${who} · ${r.text}` : r.text),
        );
      }),
    ),
  );
}

/** Who decides in a session. */
export const deciderOf = (s: ServerSession): MessageKey =>
  s.kind === "partner"
    ? "auto.decider.partner"
    : typeof s.config.source === "string"
      ? "auto.decider.glot"
      : "auto.decider.rule";

/** A round amount in dollars: 300 USD, 287.50 USD. */
export const usd = (x: number): string => `${fmtMoney(x).replace(/\.00$/, "")} USD`;

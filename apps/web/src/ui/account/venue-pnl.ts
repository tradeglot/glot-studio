// P/L of one read-only venue (opened from the connections table): its value now, the change over
// 7 and 30 days, and the P/L calendar built from TradeGlot ID's daily values
// (`/account/venues/:venue/days`). A day's number is the change of the account's USD value, so
// deposits and withdrawals count too; the dialog says so. Read only: no order or transfer here.
import { accountApi } from "../../account/api";
import { t } from "../../i18n";
import { fmtMoney } from "../../trader/paper-math";
import { venueChange, venueDayResults, type EquityPoint } from "../../trader/pnl-calendar";
import { h } from "../dom";
import { PnlCalendar } from "../portfolio/calendar";
import { dirOf, signedPct, tile } from "../portfolio/parts";

export interface VenueDays {
  days: (EquityPoint & { unpriced?: string[] })[];
  live: { equity: string; unpriced?: string[]; at: number } | null;
}

/** The dialog body for loaded days (exported for tests through the DOM). */
export function venuePnlBody(data: VenueDays, now: number): HTMLElement {
  const live = data.live?.equity ?? null;
  const tiles = {
    now: tile("now", "acct.pnl.now"),
    week: tile("week", "acct.pnl.week"),
    month: tile("month", "acct.pnl.month"),
  };
  tiles.now.set(live === null ? "\u2013" : fmtMoney(Number(live)), t("acct.pnl.usd"));
  for (const [k, span] of [
    ["week", 7],
    ["month", 30],
  ] as const) {
    const c = venueChange(data.days, live, now, span);
    if (c) tiles[k].set(fmtMoney(c.amount, true), signedPct(c.pct), dirOf(c.amount));
    else tiles[k].set("\u2013", t("acct.pnl.notYet"));
  }
  const results = venueDayResults(data.days, live, now);
  const calendar = new PnlCalendar(
    () => results,
    () => now,
    { note: "acct.pnl.note", trades: false },
  );
  calendar.render();
  const unpriced = [
    ...new Set([...(data.live?.unpriced ?? []), ...data.days.flatMap((d) => d.unpriced ?? [])]),
  ];
  return h(
    "div",
    { class: "ac-pnl" },
    h("div", { class: "pf-tiles" }, tiles.now.el, tiles.week.el, tiles.month.el),
    data.days.length ? "" : h("p", { class: "pf-note muted" }, t("acct.pnl.first")),
    calendar.el,
    unpriced.length
      ? h("p", { class: "pf-note muted" }, t("acct.pnl.unpriced", { list: unpriced.join(", ") }))
      : "",
  );
}

export function openVenuePnl(venue: string, name: string, now = Date.now()): HTMLDialogElement {
  const body = h("div", { class: "ac-pnl-slot", role: "status" }, t("acct.pnl.loading"));
  const dialog = h(
    "dialog",
    { class: "dialog ac-pnl-dialog", "aria-labelledby": "ac-pnl-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "ac-pnl-title" }, t("acct.pnl.title", { name })),
      h("p", { class: "muted" }, t("acct.pnl.readOnly")),
      body,
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn btn-primary", value: "close" }, t("common.close")),
      ),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  accountApi<VenueDays>(`account/venues/${encodeURIComponent(venue)}/days`).then(
    (data) => {
      body.removeAttribute("role");
      body.replaceChildren(venuePnlBody(data, now));
    },
    () => body.replaceChildren(h("p", { class: "pf-note" }, t("acct.pnl.failed"))),
  );
  return dialog;
}

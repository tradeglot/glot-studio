// The live view of one account opened with a pass: its figures, open orders and newest closed ones, read
// again every few seconds while the dialog is open. With a trade pass it also links to the page on
// TradeGlot ID where one real order is reviewed and signed with a passkey; the Studio sends no order.
import { AccountError, accountApi } from "../../account/api";
import { formatDecimal, formatPrice } from "../../backtest/format";
import { getLang, t, type MessageKey } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { fmtMoney } from "../../trader/paper-math";
import {
  parsePassHistory,
  passError,
  signOrderUrl,
  type PassAccount,
  type PassHistory,
  type PassOrder,
} from "../../trader/pass-accounts";
import { h } from "../dom";
import { dirOf } from "../portfolio/parts";

const REFRESH_MS = 3000;
const CLOSED_SHOWN = 20;

const usd = (v: string | null) => (v === null ? "–" : `${fmtMoney(Number(v))} USD`);
const when = (at: number | null) => (at === null ? "–" : new Date(at).toLocaleString());

export const passBadge = (a: PassAccount): HTMLElement =>
  h(
    "span",
    { class: "ac-badge", "data-state": a.kind === "trade" ? "real" : "muted" },
    t(`acct.pass.kind.${a.kind}`),
  );

function orderRow(o: PassOrder, closed: boolean): HTMLElement {
  const num = (v: string) => h("td", { class: "num" }, v);
  const pnl = o.pnl === null ? null : Number(o.pnl);
  return h(
    "tr",
    { "data-order": o.id },
    h("td", {}, o.symbol),
    h("td", { "data-dir": o.side === "BUY" ? "up" : "down" }, t(`acct.pass.${o.side}`)),
    num(o.lots === null ? "–" : formatDecimal(o.lots, 2)),
    num(formatPrice(o.entry)),
    ...(closed
      ? [num(formatPrice(o.exit))]
      : [num(formatPrice(o.stop)), num(formatPrice(o.target))]),
    num(when(closed ? o.closedAt : o.openedAt)),
    h("td", { class: "num", "data-dir": dirOf(pnl) }, fmtMoney(pnl, true)),
  );
}

function orderTable(title: string, none: MessageKey, rows: PassOrder[], closed: boolean): Node[] {
  const cols = closed
    ? (["symbol", "side", "lots", "entry", "exit", "closed", "pnl"] as const)
    : (["symbol", "side", "lots", "entry", "stop", "target", "opened", "pnl"] as const);
  const head = h("h3", { class: "ac-pass-list" }, title);
  if (!rows.length) return [head, h("p", { class: "pf-note muted" }, t(none))];
  return [
    head,
    h(
      "div",
      { class: "ac-mt5-scroll", tabindex: "0", role: "region", "aria-label": title },
      h(
        "table",
        { class: "ac-table" },
        h(
          "thead",
          {},
          h("tr", {}, ...cols.map((c) => h("th", { scope: "col" }, t(`acct.pass.col.${c}`)))),
        ),
        h("tbody", {}, ...rows.map((o) => orderRow(o, closed))),
      ),
    ),
  ];
}

function liveBody(a: PassAccount, d: PassHistory | null, error: MessageKey | null): Node[] {
  const n = d?.account ?? a;
  const line = (key: MessageKey, value: string, dir?: string) =>
    h(
      "div",
      { class: "ac-dl-row" },
      h("dt", {}, t(key)),
      h("dd", dir ? { "data-dir": dir } : {}, value),
    );
  const floating = n.floating === null ? null : Number(n.floating);
  return [
    ...(error ? [h("p", { class: "ac-refuse", role: "alert" }, t(error))] : []),
    h(
      "dl",
      { class: "ac-dl" },
      line("acct.pass.equity", usd(n.equity)),
      line("acct.pass.balance", usd(n.balance)),
      line(
        "acct.pass.floating",
        floating === null ? "–" : `${fmtMoney(floating, true)} USD`,
        dirOf(floating),
      ),
      line("acct.pass.marginFree", usd(n.marginFree)),
    ),
    ...(d
      ? [
          ...orderTable(
            t("acct.pass.open", { n: d.open.length }),
            "acct.pass.openNone",
            d.open,
            false,
          ),
          ...orderTable(
            t("acct.pass.closed"),
            "acct.pass.closedNone",
            d.closed.slice(0, CLOSED_SHOWN),
            true,
          ),
        ]
      : error
        ? []
        : [h("p", { class: "pf-note muted" }, t("acct.pass.reading"))]),
  ];
}

/** The two links to the signing page, or why there are none. */
function tradeBox(a: PassAccount, data: AccountData): HTMLElement {
  if (a.kind !== "trade") return h("p", { class: "pf-note muted" }, t("acct.pass.viewOnly"));
  if (data.realOrders === false)
    return h("p", { class: "pf-note muted ac-pass-off" }, t("acct.pass.realOff"));
  const symbol = h("input", {
    id: "ac-pass-symbol",
    class: "ac-input",
    value: "XAUUSD",
    maxlength: "20",
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
  });
  const links = (["BUY", "SELL"] as const).map((side) => {
    const a = h(
      "a",
      { class: "btn ac-real-go", target: "_blank", rel: "noopener noreferrer", "data-side": side },
      t(`acct.pass.go.${side}`),
    );
    return { side, a };
  });
  const aim = () => {
    for (const l of links) {
      const url = signOrderUrl(data.idOrigin, {
        no: a.no,
        symbol: symbol.value,
        side: l.side,
        lang: getLang(),
      });
      if (url) l.a.href = url;
      else l.a.removeAttribute("href");
      l.a.setAttribute("aria-disabled", String(!url));
    }
  };
  symbol.addEventListener("input", aim);
  aim();
  return h(
    "section",
    { class: "ac-pass-trade", "aria-label": t("acct.pass.trade") },
    h("div", { class: "ac-real-label" }, t("acct.pass.real")),
    h(
      "div",
      { class: "ac-pass-row" },
      h("label", { for: symbol.id, class: "ac-label" }, t("acct.pass.symbol")),
      symbol,
      ...links.map((l) => l.a),
    ),
    h("p", { class: "pf-note muted" }, t("acct.pass.goNote")),
  );
}

/** Opens the live view of `a`; it reads until it is closed. */
export function openPassAccount(a: PassAccount, data: AccountData): HTMLDialogElement {
  let last: PassHistory | null = null;
  let error: MessageKey | null = a.error ? passError(a.error) : null;
  const body = h("div", { class: "ac-mt5-body" }, ...liveBody(a, last, error));
  const dialog = h(
    "dialog",
    { class: "dialog ac-mt5-dialog ac-pass-dialog", "aria-labelledby": "ac-pass-title" },
    h(
      "div",
      { class: "ac-pass-head" },
      h("h2", { id: "ac-pass-title" }, t("acct.pass.title", { no: a.no })),
      passBadge(a),
    ),
    h("p", { class: "muted" }, t("acct.pass.live")),
    tradeBox(a, data),
    body,
    h(
      "form",
      { method: "dialog", class: "dialog-actions" },
      h("button", { class: "btn btn-primary", value: "close" }, t("common.close")),
    ),
  );
  let timer = 0;
  const turn = async () => {
    if (!document.hidden) {
      try {
        const path = `account/real/fxbookcopy/history?account=${encodeURIComponent(a.no)}`;
        const d = parsePassHistory(await accountApi(path));
        error = d ? null : "acct.pass.err.venue_unreachable";
        last = d ?? last;
      } catch (e) {
        error = passError(e instanceof AccountError ? e.code : ""); // the last figures stay
      }
      if (!dialog.open) return;
      // Redrawn only when something changed, so focus and a text selection stay.
      const next = h("div", {}, ...liveBody(a, last, error));
      if (next.innerHTML !== body.innerHTML) body.replaceChildren(...next.childNodes);
    }
    timer = window.setTimeout(() => void turn(), REFRESH_MS);
  };
  dialog.addEventListener("close", () => {
    window.clearTimeout(timer);
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
  void turn();
  return dialog;
}

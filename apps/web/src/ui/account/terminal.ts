// MT5 · GlotLink in the Account section: the panel that makes a terminal key
// (shown once, with the preset to load in MT5), one table row per linked terminal, and the read-only
// dialog with its balance and open positions. No order button and no password field exist here.
import { AccountError, accountApi } from "../../account/api";
import { formatDecimal, formatPrice } from "../../backtest/format";
import { t, type MessageKey } from "../../i18n";
import { fmtMoney } from "../../trader/paper-math";
import {
  parseTerminals,
  presetFile,
  signalPresetFile,
  type Terminal,
  type TerminalPosition,
} from "../../trader/terminals";
import { h } from "../dom";
import { dirOf } from "../portfolio/parts";

/** The EA's source, served by the Studio itself (`public/glotlink/`); the user compiles it in MetaEditor. */
export const EA_SOURCE = `${import.meta.env.BASE_URL}glotlink/GlotLink.mq5`;
/** The EA that only shows bot signals; same key, no account figures, no order function. */
export const SIGNAL_SOURCE = `${import.meta.env.BASE_URL}glotlink/GlotSignal.mq5`;
const REFRESH_MS = 10_000;

const when = (at: number | null) => (at ? new Date(at).toLocaleString() : "–");
const money = (v: string | null, currency: string) =>
  v === null ? "–" : `${fmtMoney(Number(v))} ${currency}`.trim();

/** One line about a terminal for the connections table. */
export function terminalNote(x: Terminal): string {
  if (!x.signals) return figuresNote(x);
  const rest = x.status === "waiting" ? "" : figuresNote(x);
  return [t("acct.mt5.signalsOn"), rest].filter(Boolean).join(" · ");
}

function figuresNote(x: Terminal): string {
  if (x.status === "waiting") return t("acct.mt5.waitingNote");
  if (x.status === "demo_only") return t("acct.mt5.demoOnlyNote");
  if (!x.account) return "";
  const figures = t("acct.mt5.note", {
    mode: t(`acct.mt5.mode.${x.account.mode}`),
    equity: money(x.account.equity, x.account.currency),
    n: x.positionsTotal,
  });
  return x.status === "offline"
    ? `${figures} · ${t("acct.mt5.lastSeen", { time: when(x.lastSeenAt) })}`
    : figures;
}

function savePreset(name: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const steps = () =>
  h(
    "ol",
    { class: "ac-steps" },
    h(
      "li",
      {},
      `${t("acct.mt5.step1")} `,
      h("a", { href: EA_SOURCE, download: "GlotLink.mq5" }, "GlotLink.mq5"),
    ),
    ...[2, 3, 4].map((n) => h("li", {}, t(`acct.mt5.step${n}` as MessageKey))),
  );

/** Signals only: what it does, then the EA, the phone and how to see that it works. */
const signalSteps = () =>
  h(
    "section",
    { class: "ac-mt5-signals", "aria-labelledby": "ac-signals-title" },
    h("h3", { id: "ac-signals-title" }, t("acct.signal.title")),
    h("p", {}, t("acct.signal.text")),
    h(
      "ol",
      { class: "ac-steps" },
      h(
        "li",
        {},
        `${t("acct.signal.step1")} `,
        h("a", { href: SIGNAL_SOURCE, download: "GlotSignal.mq5" }, "GlotSignal.mq5"),
      ),
      ...[2, 3, 4].map((n) => h("li", {}, t(`acct.signal.step${n}` as MessageKey))),
    ),
    h("p", { class: "pf-note muted" }, t("acct.signal.note")),
  );

/** The Add connection panel's body: name the terminal, make its key, load it in MT5. */
export function terminalPanel(deps: { saved: () => void }): HTMLElement {
  const name = h("input", {
    id: "ac-terminal-name",
    class: "ac-input",
    maxlength: "40",
    autocomplete: "off",
    placeholder: t("acct.mt5.namePlaceholder"),
  });
  const result = h("p", { class: "ac-result", role: "status", "aria-live": "polite" });
  const make = h(
    "button",
    { type: "button", class: "btn btn-primary ac-mt5-make" },
    t("acct.mt5.make"),
  );
  const made = h("div", { class: "ac-mt5-key", hidden: true });
  make.addEventListener("click", () => {
    make.disabled = true;
    accountApi<{ key: string; serverUrl: string }>("account/terminals", {
      method: "POST",
      body: { name: name.value.trim() },
    })
      .then(
        (r) => {
          result.dataset.tone = "ok";
          result.textContent = t("acct.mt5.made");
          made.hidden = false;
          made.replaceChildren(
            h("code", { "data-terminal-key": "", tabindex: "0" }, r.key),
            h(
              "button",
              {
                type: "button",
                class: "btn",
                onclick: () => savePreset("GlotLink.set", presetFile(r.serverUrl, r.key)),
              },
              t("acct.mt5.preset"),
            ),
            h(
              "button",
              {
                type: "button",
                class: "btn",
                onclick: () => savePreset("GlotSignal.set", signalPresetFile(r.serverUrl, r.key)),
              },
              t("acct.signal.preset"),
            ),
          );
          name.value = "";
          deps.saved();
        },
        (e: unknown) => {
          const full = e instanceof AccountError && e.code === "too_many_terminals";
          result.dataset.tone = "problem";
          result.textContent = t(full ? "acct.mt5.tooMany" : "acct.result.failed");
        },
      )
      .finally(() => (make.disabled = false));
  });
  return h(
    "div",
    { class: "pf-card-body ac-venue-body" },
    h("p", {}, t("acct.mt5.text")),
    h("p", { class: "ac-refuse" }, t("acct.mt5.demoOnly")),
    h(
      "div",
      { class: "ac-field" },
      h("label", { for: "ac-terminal-name", class: "ac-label" }, t("acct.mt5.name")),
      name,
    ),
    h("div", { class: "ac-test-row" }, make, result),
    made,
    steps(),
    h("p", { class: "pf-note muted" }, t("acct.mt5.sleep")),
    signalSteps(),
  );
}

function positionRow(p: TerminalPosition): HTMLElement {
  const profit = p.profit === null ? null : Number(p.profit);
  const num = (v: string) => h("td", { class: "num" }, v);
  return h(
    "tr",
    {},
    h("td", {}, p.symbol),
    h("td", { "data-dir": p.side === "buy" ? "up" : "down" }, t(`acct.mt5.${p.side}`)),
    num(formatDecimal(p.volume, 2)),
    num(formatPrice(p.openPrice)),
    num(formatPrice(p.price)),
    num(formatPrice(p.stop)),
    num(formatPrice(p.target)),
    h("td", { class: "num", "data-dir": dirOf(profit) }, fmtMoney(profit, true)),
  );
}

function terminalBody(x: Terminal): Node[] {
  const a = x.account;
  if (!a) return [h("p", {}, terminalNote(x) || t("acct.result.failed"))];
  const line = (key: MessageKey, value: string) =>
    h("div", { class: "ac-dl-row" }, h("dt", {}, t(key)), h("dd", {}, value));
  const cols = ["symbol", "side", "lots", "open", "price", "stop", "target", "profit"] as const;
  const more = x.positionsTotal - x.positions.length;
  return [
    h(
      "p",
      { class: "muted" },
      [t(`acct.mt5.mode.${a.mode}`), a.company, a.server, a.loginTail && `…${a.loginTail}`]
        .filter(Boolean)
        .join(" · "),
    ),
    x.status === "online"
      ? ""
      : h("p", { class: "ac-refuse" }, t("acct.mt5.old", { time: when(x.lastSeenAt) })),
    h(
      "dl",
      { class: "ac-dl" },
      line("acct.mt5.balance", money(a.balance, a.currency)),
      line("acct.mt5.equity", money(a.equity, a.currency)),
      line("acct.mt5.margin", money(a.margin, a.currency)),
      line("acct.mt5.freeMargin", money(a.freeMargin, a.currency)),
    ),
    x.positions.length
      ? h(
          "div",
          {
            class: "ac-mt5-scroll",
            tabindex: "0",
            role: "region",
            "aria-label": t("acct.mt5.open"),
          },
          h(
            "table",
            { class: "ac-table" },
            h(
              "thead",
              {},
              h("tr", {}, ...cols.map((c) => h("th", { scope: "col" }, t(`acct.mt5.col.${c}`)))),
            ),
            h("tbody", {}, ...x.positions.map(positionRow)),
          ),
        )
      : h("p", { class: "pf-note muted" }, t("acct.mt5.none")),
    more > 0 ? h("p", { class: "pf-note muted" }, t("acct.mt5.more", { n: more })) : "",
  ].map((n) => (typeof n === "string" ? document.createTextNode(n) : n));
}

/** Balance and open positions of one terminal, refreshed while the dialog is open. */
export function openTerminal(first: Terminal): HTMLDialogElement {
  const body = h("div", { class: "ac-mt5-body" }, ...terminalBody(first));
  const dialog = h(
    "dialog",
    { class: "dialog ac-mt5-dialog", "aria-labelledby": "ac-mt5-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "ac-mt5-title" }, t("acct.mt5.title", { name: first.name })),
      h("p", { class: "muted" }, t("acct.mt5.readOnly")),
      body,
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn btn-primary", value: "close" }, t("common.close")),
      ),
    ),
  );
  const refresh = async () => {
    if (document.hidden) return;
    try {
      const x = parseTerminals(await accountApi("account/terminals")).find(
        (y) => y.id === first.id,
      );
      if (x) body.replaceChildren(...terminalBody(x));
    } catch {
      // Keep the last figures; the next refresh tries again.
    }
  };
  const timer = window.setInterval(() => void refresh(), REFRESH_MS);
  dialog.addEventListener("close", () => {
    window.clearInterval(timer);
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

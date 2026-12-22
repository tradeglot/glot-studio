// Trader settings (C24, DT14): display, notifications, voice, shortcuts and security links. Theme,
// language and candle colors are the same stored choices as the Developer settings dialog; the
// rest is `trader/trader-prefs.ts`. Voice only ever drafts; nothing here can confirm an order.
import { getLang, t, type Lang, type MessageKey } from "../../i18n";
import { chooseLang } from "../../i18n/sync";
import { applyTheme } from "../../settings/prefs";
import {
  loadTraderPrefs,
  saveTraderPrefs,
  zoneChoices,
  type TraderPrefs,
} from "../../trader/trader-prefs";
import { h } from "../dom";
import { CANDLE_PRESETS, chooseCandles, currentCandles } from "../candles";
import { notifyButton } from "../notify";
import { card } from "../portfolio/parts";

let seq = 0;

function line(label: MessageKey, control: HTMLElement, note?: MessageKey): HTMLElement {
  const id = control.id || `ac-set-${++seq}`;
  control.id = id;
  return h(
    "div",
    { class: "ac-set-row" },
    h(
      "div",
      {},
      h("label", { for: id, class: "ac-set-name" }, t(label)),
      note ? h("div", { class: "ac-set-note muted" }, t(note)) : null,
    ),
    control,
  );
}

function select(
  name: string,
  options: [string, string][],
  value: string,
  change: (v: string) => void,
): HTMLSelectElement {
  const el = h(
    "select",
    { class: "ac-select", name },
    ...options.map(([v, label]) => h("option", { value: v, selected: v === value }, label)),
  );
  el.addEventListener("change", () => change(el.value));
  return el;
}

function toggle(
  name: string,
  on: boolean,
  change: (v: boolean) => void,
  locked = false,
): HTMLInputElement {
  const el = h("input", {
    type: "checkbox",
    role: "switch",
    class: "ac-switch",
    name,
    disabled: locked,
  });
  el.checked = on;
  el.addEventListener("change", () => change(el.checked));
  return el;
}

function display(prefs: TraderPrefs): HTMLElement {
  const c = card("ac-set-display", t("acct.set.display"));
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const zones: [string, string][] = [
    ["browser", t("acct.set.browserZone", { zone })],
    ...zoneChoices(zone).map((z): [string, string] => [z, z]),
  ];
  c.body.append(
    line(
      "acct.set.language",
      select(
        "lang",
        [
          ["en", "English"],
          ["vi", "Tiếng Việt"],
        ],
        getLang(),
        (v) => {
          void chooseLang(v as Lang).then(() => location.reload());
        },
      ),
      "acct.set.languageNote",
    ),
    line(
      "acct.set.theme",
      select(
        "theme",
        [
          ["dark", t("settings.theme.dark")],
          ["light", t("settings.theme.light")],
        ],
        theme,
        (v) => applyTheme(v as "dark" | "light"),
      ),
    ),
    line(
      "acct.set.candles",
      select(
        "candles",
        CANDLE_PRESETS.map(([id, key]) => [id, t(key)]),
        currentCandles(),
        chooseCandles,
      ),
      "acct.set.candlesNote",
    ),
    line(
      "acct.set.timeZone",
      select("timeZone", zones, prefs.timeZone, (v) =>
        saveTraderPrefs({ ...loadTraderPrefs(), timeZone: v }),
      ),
      "acct.set.timeZoneNote",
    ),
  );
  return c.el;
}

function notifications(): HTMLElement {
  const c = card("ac-set-notify", t("acct.set.notifications"), notifyButton());
  const keys = ["proposals", "blocked", "alerts", "report", "news"] as const;
  const p = loadTraderPrefs();
  c.body.append(
    ...keys.map((k) =>
      line(
        `acct.set.n.${k}`,
        toggle(
          `notify-${k}`,
          p.notify[k],
          (v) => {
            const next = loadTraderPrefs();
            next.notify[k] = v;
            saveTraderPrefs(next);
          },
          k === "proposals",
        ),
        k === "proposals" ? "acct.set.n.proposalsNote" : undefined,
      ),
    ),
  );
  return c.el;
}

function voice(): HTMLElement {
  const c = card("ac-set-voice", t("acct.set.voice"));
  const p = loadTraderPrefs();
  const set = (k: "draft" | "read") => (v: boolean) => {
    const next = loadTraderPrefs();
    next.voice[k] = v;
    saveTraderPrefs(next);
  };
  c.body.append(
    line(
      "acct.set.v.draft",
      toggle("voice-draft", p.voice.draft, set("draft")),
      "acct.set.v.draftNote",
    ),
    line("acct.set.v.read", toggle("voice-read", p.voice.read, set("read"))),
  );
  return c.el;
}

function shortcuts(): HTMLElement {
  const c = card("ac-set-keys", t("acct.set.shortcuts"));
  const rows = ["bs", "enter", "search", "esc"].map((k) =>
    h(
      "tr",
      {},
      h("td", {}, h("kbd", {}, t(`acct.set.k.${k}` as MessageKey))),
      h("td", {}, t(`acct.set.k.${k}Does` as MessageKey)),
    ),
  );
  c.body.append(
    h(
      "table",
      { class: "ac-table" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col" }, t("acct.set.key")),
          h("th", { scope: "col" }, t("acct.set.does")),
        ),
      ),
      h("tbody", {}, ...rows),
    ),
  );
  return c.el;
}

function security(signedIn: boolean): HTMLElement {
  const c = card("ac-set-security", t("acct.set.security"));
  if (!signedIn) {
    c.body.append(h("p", { class: "pf-note muted" }, t("acct.set.s.signedOut")));
    return c.el;
  }
  const open = (label: MessageKey) =>
    h(
      "button",
      {
        type: "button",
        class: "btn",
        onclick: () => document.querySelector<HTMLElement>('[data-action="account"]')?.click(),
      },
      t(label),
    );
  const item = (name: MessageKey, note: MessageKey, button: HTMLElement) =>
    h(
      "div",
      { class: "ac-set-row" },
      h(
        "div",
        {},
        h("div", { class: "ac-set-name" }, t(name)),
        h("div", { class: "ac-set-note muted" }, t(note)),
      ),
      button,
    );
  c.body.append(
    item("acct.set.s.passkeys", "acct.set.s.passkeysNote", open("acct.set.s.openId")),
    item("acct.set.s.data", "acct.set.s.dataNote", open("acct.set.s.open")),
  );
  return c.el;
}

/** The Settings tab of the Account section. */
export function settingsView(signedIn: boolean): HTMLElement {
  const prefs = loadTraderPrefs();
  return h(
    "div",
    { class: "ac-settings" },
    h("div", { class: "ac-col" }, display(prefs), notifications()),
    h("div", { class: "ac-col" }, voice(), shortcuts(), security(signedIn)),
  );
}

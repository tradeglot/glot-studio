// TradeGlot ID card (C21, DT05 top) and the two side cards of the Account tab: the money rules
// (read here, edited in Portfolio › Journal and rules) and the assistant dictionary (opened in the
// Assistant section). Signed out, the card says what works without an account.
import type { Rules } from "@glot-studio/paper";
import { signOut } from "../../account/account";
import { getLang, t, type MessageKey } from "../../i18n";
import { countryName, providerName, type AccountData } from "../../trader/account-data";
import { h } from "../dom";
import { card } from "../portfolio/parts";

const click = (selector: string) => document.querySelector<HTMLElement>(selector)?.click();

function methodsLine(d: AccountData): string {
  const parts = d.methods.map(providerName);
  if (d.passkeys > 0)
    parts.push(
      d.passkeys === 1 ? t("acct.id.passkeyOne") : t("acct.id.passkeys", { n: d.passkeys }),
    );
  return parts.length ? t("acct.id.signedInWith", { methods: parts.join(" · ") }) : "";
}

function name(d: AccountData): string {
  const u = d.state.user!;
  return u.displayName?.trim() || u.email || "";
}

export function idCard(d: AccountData | null): HTMLElement {
  const c = card("ac-id", t("acct.id.title"));
  if (!d) {
    c.body.append(h("p", { class: "muted" }, t("acct.loading")));
    return c.el;
  }
  if (!d.signedIn) {
    const on = d.state.providers.length > 0;
    c.body.append(h("p", { class: "ac-id-line" }, t(on ? "acct.id.signedOut" : "acct.id.off")));
    if (on)
      c.head.append(
        h(
          "button",
          {
            type: "button",
            class: "btn btn-primary ac-sign-in",
            onclick: () => click('[data-action="sign-in"]'),
          },
          t("acct.id.signIn"),
        ),
      );
    return c.el;
  }
  const country = d.country
    ? t("acct.id.country", { country: countryName(d.country, getLang()) })
    : t("acct.id.countryNone");
  const real = t(d.realOn ? "acct.id.realLater" : "acct.id.realOff");
  c.head.append(
    h(
      "div",
      { class: "ac-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-ghost ac-manage",
          onclick: () => click('[data-action="account"]'),
        },
        t("acct.id.manage"),
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn ac-sign-out",
          onclick: () => void signOut().then(() => location.reload()),
        },
        t("acct.id.signOut"),
      ),
    ),
  );
  c.body.append(
    h("p", { class: "ac-id-line" }, [name(d), methodsLine(d)].filter(Boolean).join(" · ")),
    h("p", { class: "ac-id-country muted" }, `${country} · ${real}`),
  );
  return c.el;
}

const pct = (x: number, d = 2) =>
  `${x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

export function rulesCard(rules: Rules): HTMLElement {
  const edit = h(
    "a",
    { class: "btn btn-ghost ac-rules-edit", href: "#trade/portfolio/journal" },
    t("acct.rules.edit"),
  );
  const c = card("ac-rules", t("acct.rules.title"), edit);
  const rows: [MessageKey, string][] = [
    ["acct.rules.risk", pct(rules.maxRiskPct)],
    ["acct.rules.daily", pct(rules.dailyLossPct, 1)],
    ["acct.rules.pause", pct(rules.pauseDrawdownPct, 1)],
    ["acct.rules.lots", `${rules.maxLots.toFixed(2)} lot`],
    ["acct.rules.open", String(rules.maxOpen)],
    ["acct.rules.stop", t(rules.requireStop ? "acct.rules.yes" : "acct.rules.no")],
  ];
  c.body.append(
    h(
      "dl",
      { class: "ac-dl" },
      ...rows.map(([k, v]) =>
        h("div", { class: "ac-dl-row" }, h("dt", {}, t(k)), h("dd", { class: "num" }, v)),
      ),
    ),
  );
  return c.el;
}

export function dictionaryCard(): HTMLElement {
  const open = h(
    "a",
    { class: "btn btn-ghost", href: "#trade/assistant/dictionary" },
    t("acct.dict.open"),
  );
  const c = card("ac-dict", t("acct.dict.title"), open);
  c.body.append(h("p", { class: "pf-note muted" }, t("acct.dict.note")));
  return c.el;
}

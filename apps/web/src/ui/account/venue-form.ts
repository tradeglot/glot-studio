// The right side of Add connection (C23, DT12): the selected venue or partner. API-key venues get
// the key form: Test (`POST /api/account/venue-keys/:venue/test`, nothing stored) and Save
// (`PUT /api/account/venue-keys/:venue`). The key and secret live only in the two fields: never
// stored in the browser, never put into a message, and cleared after a save; the same goes
// for the passphrase of a venue that has one (OKX). Keys that can withdraw or transfer are refused
// by TradeGlot ID; the form says so before anything is sent.
import { AccountError, accountApi } from "../../account/api";
import { t, type MessageKey } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import {
  keyLooksValid,
  keyOutcome,
  permissionWords,
  type CatalogEntry,
  type IdVenue,
  type KeyOutcome,
} from "../../trader/venues";
import { h } from "../dom";
import { partnerId } from "../../partner";
import { AlertPanel } from "./alert-panel";
import { mt5LoginPanel } from "./mt5-login";
import { passPanel } from "./pass-form";
import { terminalPanel } from "./terminal";

export interface PanelDeps {
  data: AccountData;
  cancel: () => void;
  /** After a key is saved: read the account again. */
  saved: () => void;
}

/** POST or PUT a key body; the answer's status and body, also for refusals. */
async function send(path: string, method: string, body: unknown): Promise<[number, unknown]> {
  try {
    return [200, await accountApi(path, { method, body })];
  } catch (e) {
    if (e instanceof AccountError) return [e.status, e.body];
    return [0, {}];
  }
}

function heading(text: string): HTMLElement {
  return h(
    "div",
    { class: "pf-card-head" },
    h("h3", { class: "pf-card-title", id: "ac-venue-title" }, text),
  );
}

/** A key itself only reads, whatever the person's country allows, so only A0 can be picked. A bot gets its own limits when it is signed (`bots`). */
function levels(bots: boolean): HTMLElement {
  const opt = (id: string, title: MessageKey, note: MessageKey, on: boolean) =>
    h(
      "label",
      { class: "ac-level", "data-level": id },
      h("input", { type: "radio", name: "ac-level", value: id, checked: on, disabled: !on }),
      h("span", { class: "ac-level-title" }, t(title)),
      h("span", { class: "ac-level-note muted" }, t(note)),
    );
  return h(
    "fieldset",
    { class: "ac-levels" },
    h("legend", { class: "ac-label" }, t("acct.key.level")),
    opt("A0", "acct.key.a0", "acct.key.a0Note", true),
    opt("A1", "acct.key.a1", "acct.key.a1Note", false),
    opt("A2", "acct.key.a2", "acct.key.a2Note", false),
    opt("A3", "acct.key.a3", bots ? "acct.key.a3Bot" : "acct.key.a3Note", false),
  );
}

function field(
  name: string,
  label: MessageKey,
  type: string,
  placeholder = "",
): [HTMLElement, HTMLInputElement] {
  const input = h("input", {
    id: `ac-${name}`,
    name,
    type,
    class: "ac-input",
    autocomplete: type === "password" ? "new-password" : "off",
    spellcheck: "false",
    placeholder,
  });
  return [
    h(
      "div",
      { class: "ac-field" },
      h("label", { for: input.id, class: "ac-label" }, t(label)),
      input,
    ),
    input,
  ];
}

interface KeyParts {
  entry: CatalogEntry;
  apiKey: HTMLInputElement;
  apiSecret: HTMLInputElement;
  /** Only for a venue whose keys have a passphrase. */
  passphrase: HTMLInputElement | null;
  test: HTMLButtonElement;
  save: HTMLButtonElement;
  share: HTMLInputElement;
  linked: boolean;
  /** A signed bot can trade with this venue's key. */
  bots: boolean;
  show: (o: KeyOutcome) => void;
  deps: PanelDeps;
}

const clearKey = (p: KeyParts) => {
  p.apiKey.value = "";
  p.apiSecret.value = "";
  if (p.passphrase) p.passphrase.value = "";
};

/** Test or Save: the key and secret go only in the request body, never into a message. */
async function runKey(p: KeyParts, mode: "test" | "save"): Promise<void> {
  const btn = mode === "test" ? p.test : p.save;
  const passphrase = p.passphrase?.value.trim();
  const c = {
    apiKey: p.apiKey.value.trim(),
    apiSecret: p.apiSecret.value.trim(),
    ...(p.passphrase ? { passphrase } : {}),
  };
  if (!keyLooksValid(p.entry.id, c.apiKey, c.apiSecret) || passphrase === "")
    return p.show(keyOutcome({ error: "invalid_key" }, 400, mode));
  btn.disabled = true;
  btn.textContent = t(mode === "test" ? "acct.key.testing" : "acct.key.saving");
  const path = `account/venue-keys/${p.entry.id}${mode === "test" ? "/test" : ""}`;
  const [status, body] = await send(path, mode === "test" ? "POST" : "PUT", c);
  btn.disabled = false;
  btn.textContent = t(mode === "test" ? "acct.key.test" : "acct.key.save");
  const o = keyOutcome(body, status, mode);
  p.show(o);
  if (mode !== "save" || o.key !== "saved") return;
  clearKey(p);
  if (p.share.checked && p.linked)
    await send(`account/partners/${partnerId()}/shares`, "PUT", { balance: true });
  p.deps.saved();
}

function keyParts(
  entry: CatalogEntry,
  deps: PanelDeps,
  result: HTMLElement,
  bots: boolean,
): KeyParts {
  const linked = deps.data.partners.includes(partnerId());
  const p: KeyParts = {
    entry,
    deps,
    linked,
    bots,
    apiKey: h("input"),
    apiSecret: h("input"),
    passphrase: null,
    test: h("button", { type: "button", class: "btn ac-test" }, t("acct.key.test")),
    save: h("button", { type: "button", class: "btn btn-primary ac-save" }, t("acct.key.save")),
    share: h("input", {
      type: "checkbox",
      role: "switch",
      class: "ac-switch",
      id: "ac-share-key",
      disabled: !linked,
    }),
    show: (o) => {
      result.dataset.tone = o.tone;
      const key = o.key === "worksTrade" && p.bots ? "worksBot" : o.key;
      result.textContent = t(`acct.result.${key}` as MessageKey, {
        perms: permissionWords(o.refused),
      });
    },
  };
  p.test.addEventListener("click", () => void runKey(p, "test"));
  p.save.addEventListener("click", () => void runKey(p, "save"));
  return p;
}

/** Steps 1 and 2 of a key a bot may use, by venue: what to turn on, in the venue's own words. Others use the general ones. */
const BOT_STEPS: Record<string, MessageKey> = {
  okx: "acct.key.bot.okx",
  bybit: "acct.key.bot.bybit",
  kraken: "acct.key.bot.kraken",
  mexc: "acct.key.bot.mexc",
  htx: "acct.key.bot.htx",
};

function keyForm(entry: CatalogEntry, venue: IdVenue | undefined, deps: PanelDeps): HTMLElement[] {
  const ip = venue?.tradeIp ?? null;
  const vars = { name: entry.name, ip: ip ?? "" };
  const result = h("p", { class: "ac-result", role: "status", "aria-live": "polite" });
  const p = keyParts(entry, deps, result, ip !== null);
  // A venue that takes a token or a report number has its own words for the same two fields.
  const word = (k: string) =>
    (entry.words ? `acct.key.${entry.words}.${k}` : `acct.key.${k}`) as MessageKey;
  const [keyBox, apiKey] = field("apiKey", word("apiKey"), "text", t(word("apiKeyPlaceholder")));
  const [secretBox, apiSecret] = field("apiSecret", word("secret"), "password");
  p.apiKey = apiKey;
  p.apiSecret = apiSecret;
  const phrase =
    (venue?.passphrase ?? entry.passphrase)
      ? field("passphrase", "acct.key.passphrase", "password")
      : null;
  p.passphrase = phrase?.[1] ?? null;
  const own = BOT_STEPS[entry.id];
  const steps = ip
    ? [
        t(own ?? "acct.key.bot1", vars),
        t(own ? "acct.key.botIp" : "acct.key.bot2", vars),
        t("acct.key.step3"),
        t("acct.key.bot4"),
      ]
    : [1, 2, 3, 4].map((n) => t(word(`step${n}`), vars));
  const cancel = () => {
    clearKey(p);
    deps.cancel();
  };
  return [
    heading(t(word("title"), vars)),
    h(
      "div",
      { class: "pf-card-body ac-venue-body" },
      h("ol", { class: "ac-steps" }, ...steps.map((s) => h("li", {}, s))),
      h("p", { class: "ac-refuse" }, t(word("refuse"), vars)),
      venue && !venue.on ? h("p", { class: "ac-vault-off" }, t("acct.key.vaultOffNote")) : null,
      venue?.connected ? h("p", { class: "pf-note muted" }, t("acct.key.connected", vars)) : null,
      h("div", { class: "ac-fields" }, keyBox, secretBox, phrase?.[0] ?? null),
      h("div", { class: "ac-test-row" }, p.test, result),
      levels(ip !== null),
      h(
        "div",
        { class: "ac-share-row" },
        p.share,
        h("label", { for: "ac-share-key", class: "ac-share-name" }, t("acct.key.shareBalance")),
        p.linked ? null : h("span", { class: "muted ac-share-note" }, t("acct.key.shareNeedsLink")),
      ),
      h(
        "div",
        { class: "ac-form-foot" },
        h(
          "button",
          { type: "button", class: "btn ac-cancel", onclick: cancel },
          t("acct.key.cancel"),
        ),
        p.save,
      ),
    ),
  ];
}

function textPanel(title: string, text: string, ...extra: (Node | null)[]): HTMLElement[] {
  return [
    heading(title),
    h("div", { class: "pf-card-body ac-venue-body" }, h("p", {}, text), ...extra),
  ];
}

function oauthPanel(
  entry: CatalogEntry,
  venue: IdVenue | undefined,
  d: AccountData,
): HTMLElement[] {
  const vars = { name: entry.name };
  let action: HTMLElement;
  if (venue?.connected)
    action = h("p", { class: "ac-result", "data-tone": "ok" }, t("acct.oauth.connected", vars));
  else if (!venue?.on)
    action = h("p", { class: "ac-badge", "data-state": "muted" }, t("acct.state.notAvailable"));
  else {
    const url = new URL(`/connect/venue/${entry.id}`, d.idOrigin);
    url.searchParams.set("return", location.href);
    action = h(
      "a",
      { class: "btn btn-primary ac-oauth", href: url.toString() },
      t("acct.oauth.connect", vars),
    );
  }
  return textPanel(t("acct.oauth.title", vars), t("acct.oauth.text", vars), action);
}

/** The panel for one catalog entry (heading plus body). */
export function venuePanel(entry: CatalogEntry, deps: PanelDeps): HTMLElement[] {
  const d = deps.data;
  const venue = d.venues.find((v) => v.id === entry.id);
  if (entry.how === "key") return keyForm(entry, venue, deps);
  if (entry.how === "webhook") return [heading(entry.name), new AlertPanel(deps.saved).el];
  if (entry.how === "login") return [heading(t("acct.mt5login.heading")), mt5LoginPanel(deps)];
  if (entry.how === "oauth") return oauthPanel(entry, venue, d);
  if (entry.how === "partner") {
    const linked = d.partners.includes(entry.id);
    const link = linked
      ? h("p", { class: "ac-result", "data-tone": "ok" }, t("acct.add.linked"))
      : h(
          "a",
          {
            class: "btn btn-primary",
            href: new URL(`/connect/${entry.id}`, d.idOrigin).toString(),
          },
          t("acct.partner.link"),
        );
    return textPanel(t("acct.partner.title"), t("acct.partner.text"), link);
  }
  if (entry.how === "link")
    return textPanel(
      entry.name,
      t("acct.link.text"),
      h(
        "a",
        { class: "btn", href: entry.url!, target: "_blank", rel: "noopener noreferrer" },
        t("acct.conn.open"),
      ),
    );
  if (entry.how === "pass")
    return [
      heading(t("acct.pass.heading", { name: entry.name })),
      passPanel({ data: d, url: entry.url!, cancel: deps.cancel, saved: deps.saved }),
    ];
  if (entry.how === "ea") return [heading(entry.name), terminalPanel({ saved: deps.saved })];
  return textPanel(entry.name, t("acct.state.notAvailable"));
}

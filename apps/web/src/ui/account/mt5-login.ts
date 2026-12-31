// MT5 demo accounts signed in to with number and password: the panel of Add connection and the table row.
// The password lives only in its field, hidden while typed, and is cleared once the account is added or on Cancel.
import { AccountError, accountApi } from "../../account/api";
import { t } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import { loginInputError, mt5Error, parseMt5Login, type Mt5Account } from "../../trader/mt5-login";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { toast } from "../toast";
import { badge, row, useButton, type ConnectionsDeps } from "./connections";
import { openMt5Account } from "./mt5-desk";

const box = (id: string, label: string, ...input: HTMLElement[]) =>
  h("div", { class: "ac-field" }, h("label", { for: id, class: "ac-label" }, label), ...input);

export const mt5Badge = (a: Mt5Account) =>
  a.money === "real"
    ? badge("real", a.kind === "trade" ? "own.badge.realTrade" : "own.badge.realView")
    : badge(a.kind === "trade" ? "paper" : "muted", `acct.mt5login.kind.${a.kind}`);

function passField() {
  const pass = h("input", {
    id: "ac-mt5-pass",
    class: "ac-input",
    type: "password",
    maxlength: "32",
    autocomplete: "new-password",
    autocapitalize: "off",
    spellcheck: "false",
  });
  const eye = h(
    "button",
    {
      type: "button",
      class: "btn ac-pass-eye",
      "aria-controls": pass.id,
      "aria-pressed": "false",
    },
    t("acct.mt5login.show"),
  );
  const setShown = (on: boolean) => {
    pass.type = on ? "text" : "password";
    eye.textContent = t(on ? "acct.mt5login.hide" : "acct.mt5login.show");
    eye.setAttribute("aria-pressed", String(on));
  };
  eye.addEventListener("click", () => setShown(pass.type === "password"));
  const clear = () => {
    pass.value = "";
    setShown(false);
  };
  return { pass, eye, clear };
}

export function mt5LoginPanel(deps: {
  data: AccountData;
  cancel: () => void;
  saved: () => void;
}): HTMLElement {
  const server = h(
    "select",
    { id: "ac-mt5-server", class: "ac-input" },
    ...deps.data.mt5.servers.map((s) => h("option", { value: s }, s)),
    ...deps.data.mt5.real.map((s) =>
      h("option", { value: s }, `${s} · ${t("own.badge.real").toLowerCase()}`),
    ),
  );
  const no = h("input", {
    id: "ac-mt5-no",
    class: "ac-input",
    inputmode: "numeric",
    maxlength: "12",
    autocomplete: "off",
  });
  const { pass, eye, clear } = passField();
  const result = h("p", { class: "ac-result", role: "status", "aria-live": "polite" });
  const say = (tone: string, text: string) => {
    result.dataset.tone = tone;
    result.textContent = text;
  };
  const add = h("button", { type: "submit", class: "btn btn-primary" }, t("acct.mt5login.connect"));

  async function send(): Promise<void> {
    const wrong = loginInputError(no.value, pass.value);
    if (wrong) return say("problem", t(wrong));
    add.disabled = true;
    say("", t("acct.mt5login.connecting"));
    try {
      const r = await accountApi<{ account?: unknown }>("account/mt5-accounts", {
        method: "POST",
        body: { server: server.value, no: no.value.trim(), pass: pass.value },
      });
      const [account] = parseMt5Login({ accounts: [r.account] }).accounts;
      clear();
      no.value = "";
      say("ok", t("acct.mt5login.added"));
      deps.saved();
      if (account && form.isConnected) openMt5Account(account);
    } catch (e) {
      say("problem", t(mt5Error(e instanceof AccountError ? e.code : "")));
    } finally {
      add.disabled = false;
    }
  }
  const cancel = () => {
    clear();
    deps.cancel();
  };
  const form = h(
    "form",
    { class: "pf-card-body ac-venue-body ac-mt5-form" },
    h("p", {}, t("acct.mt5login.text")),
    box(server.id, t("acct.mt5login.server"), server),
    box(no.id, t("acct.mt5login.no"), no),
    box(pass.id, t("acct.mt5login.pass"), h("div", { class: "ac-pass-row" }, pass, eye)),
    h("p", { class: "ac-refuse" }, t("acct.mt5login.note")),
    result,
    h(
      "div",
      { class: "ac-form-foot" },
      h(
        "button",
        { type: "button", class: "btn ac-cancel", onclick: cancel },
        t("acct.key.cancel"),
      ),
      add,
    ),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void send();
  });
  return form;
}

export function mt5LoginRow(
  a: Mt5Account,
  on: boolean,
  deps: Pick<ConnectionsDeps, "reload" | "use">,
): HTMLElement {
  const name = `MT5 · ${a.no}`;
  const remove = new HoldButton({
    label: t("acct.conn.remove"),
    ms: 1000,
    className: "btn ac-remove",
    onFire: () => {
      accountApi(`account/mt5-accounts/${a.id}`, { method: "DELETE" }).then(
        () => {
          toast(t("acct.mt5login.removed", { name }));
          deps.reload();
        },
        () => toast(t("acct.conn.removeFailed", { name }), "problem"),
      );
    },
  });
  const open = h(
    "button",
    {
      type: "button",
      class: "btn ac-mt5-open",
      "aria-label": t("acct.mt5login.openFor", { name }),
      onclick: () => openMt5Account(a),
    },
    t("acct.mt5login.open"),
  );
  return row(
    a.id,
    name,
    `${a.money === "real" ? t("own.kind.mt5real") : t("acct.kind.mt5demo")} · ${a.server}`,
    mt5Badge(a),
    // The person's own orders by hand; no AI level applies.
    "–",
    t(!on ? "acct.mt5login.off" : a.money === "real" ? "own.mt5realNote" : "acct.mt5login.rowNote"),
    h(
      "span",
      { class: "ac-actions" },
      on ? useButton(`mt5:${a.id}`, name, deps.use) : null,
      on ? open : null,
      remove.el,
    ),
  );
}

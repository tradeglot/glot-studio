// Add a FxBookCopy account with its ID and a view or trade pass (the panel of Add connection). The pass
// lives only in its field, hidden while typed, and is cleared once the account is added or on Cancel.
import { AccountError, accountApi } from "../../account/api";
import { t } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import {
  PASS_VENUE,
  parsePassAccounts,
  passError,
  passInputError,
} from "../../trader/pass-accounts";
import { h } from "../dom";
import { openPassAccount } from "./pass-live";

const box = (id: string, label: string, ...input: HTMLElement[]) =>
  h("div", { class: "ac-field" }, h("label", { for: id, class: "ac-label" }, label), ...input);

export function passPanel(deps: {
  data: AccountData;
  url: string;
  cancel: () => void;
  saved: () => void;
}): HTMLElement {
  const no = h("input", {
    id: "ac-pass-no",
    class: "ac-input",
    inputmode: "numeric",
    maxlength: "20",
    autocomplete: "off",
    placeholder: "1234567",
  });
  const pass = h("input", {
    id: "ac-pass",
    class: "ac-input",
    type: "password",
    maxlength: "60",
    autocomplete: "new-password",
    autocapitalize: "characters",
    spellcheck: "false",
    placeholder: "V-… / T-…",
  });
  const eye = h(
    "button",
    {
      type: "button",
      class: "btn ac-pass-eye",
      "aria-controls": "ac-pass",
      "aria-pressed": "false",
    },
    t("acct.pass.show"),
  );
  const setShown = (on: boolean) => {
    pass.type = on ? "text" : "password";
    eye.textContent = t(on ? "acct.pass.hide" : "acct.pass.show");
    eye.setAttribute("aria-pressed", String(on));
  };
  eye.addEventListener("click", () => setShown(pass.type === "password"));
  const clear = () => {
    pass.value = "";
    setShown(false);
  };
  const result = h("p", { class: "ac-result", role: "status", "aria-live": "polite" });
  const say = (tone: string, text: string) => {
    result.dataset.tone = tone;
    result.textContent = text;
  };
  const add = h("button", { type: "submit", class: "btn btn-primary" }, t("acct.pass.connect"));

  async function send(): Promise<void> {
    const wrong = passInputError(no.value, pass.value);
    if (wrong) return say("problem", t(wrong));
    add.disabled = true;
    say("", t("acct.pass.connecting"));
    try {
      const r = await accountApi("account/pass-accounts", {
        method: "POST",
        body: { venue: PASS_VENUE, no: no.value.trim(), pass: pass.value.trim() },
      });
      const [account] = parsePassAccounts({ accounts: [r.account] });
      clear();
      no.value = "";
      say("ok", t("acct.pass.added"));
      deps.saved();
      if (account && form.isConnected) openPassAccount(account, deps.data);
    } catch (e) {
      say("problem", t(passError(e instanceof AccountError ? e.code : "")));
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
    { class: "pf-card-body ac-venue-body ac-pass-form" },
    h("p", {}, t("acct.pass.text")),
    box("ac-pass-no", t("acct.pass.no"), no),
    box("ac-pass", t("acct.pass.pass"), h("div", { class: "ac-pass-row" }, pass, eye)),
    h("p", { class: "ac-refuse" }, t("acct.pass.note")),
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
    h(
      "p",
      { class: "pf-note muted" },
      `${t("acct.link.text")} `,
      h("a", { href: deps.url, target: "_blank", rel: "noopener noreferrer" }, t("acct.conn.open")),
    ),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void send();
  });
  return form;
}

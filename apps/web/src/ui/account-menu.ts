// Header account control. Signed out: "Sign in" opens a dialog with the providers,
// passkeys and (when enabled) an email link, and what signing in changes. Signed in: the
// person's name opens the Account dialog (account-page.ts). Hidden when accounts are off.
import {
  loadAccount,
  returnUrl,
  signInUrl,
  takeSignInResult,
  userLabel,
  type AccountState,
} from "../account/account";
import { emailSignIn, passkeysSupported, signInWithPasskey } from "../account/passkey";
import { desktop, desktopSignIn, type Desktop } from "../desktop/bridge";
import { loadFreeQuota } from "../ai/free";
import type { Workspace } from "../workspace/workspace";
import { openAccountPage } from "./account-page";
import { getLang, t, type MessageKey } from "../i18n";
import { h } from "./dom";

const PROVIDER_LABEL: Record<string, MessageKey> = {
  github: "account.github",
  google: "account.google",
};

function dialog(title: string, ...body: (Node | string)[]): HTMLDialogElement {
  const d = h(
    "dialog",
    { class: "dialog account-dialog", "aria-labelledby": "account-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "account-title" }, title),
      ...body,
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn", value: "close" }, t("common.close")),
      ),
    ),
  );
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

function extraMethods(state: AccountState, done: () => void): HTMLElement[] {
  const out: HTMLElement[] = [];
  const status = h("p", { class: "muted", role: "status" });
  if (passkeysSupported()) {
    out.push(
      h(
        "button",
        {
          class: "btn account-provider",
          type: "button",
          "data-provider": "passkey",
          onclick: () =>
            void signInWithPasskey().then(
              done,
              () => (status.textContent = t("account.passkeyFailed")),
            ),
        },
        t("account.passkeySignIn"),
      ),
    );
  }
  if (state.methods.includes("email")) {
    const email = h("input", {
      type: "email",
      required: true,
      autocomplete: "email",
      placeholder: t("account.email.placeholder"),
      "aria-label": t("account.email.placeholder"),
    });
    out.push(
      h(
        "div",
        { class: "account-email" },
        email,
        h(
          "button",
          {
            class: "btn",
            type: "button",
            "data-provider": "email",
            onclick: () =>
              void emailSignIn(email.value, returnUrl(location.href)).then(
                () => (status.textContent = t("account.email.sent", { email: email.value })),
                () => (status.textContent = t("account.email.failed")),
              ),
          },
          t("account.email.send"),
        ),
      ),
    );
  }
  out.push(status);
  return out;
}

/** The desktop app signs in through the person's own browser: Google refuses web views. */
function desktopMethod(app: Desktop, done: () => void): HTMLElement[] {
  const status = h("p", { class: "muted", role: "status" });
  const start = async () => {
    status.textContent = t("desktop.signIn.waiting");
    const result = await desktopSignIn(app, getLang());
    if (result === "ok") done();
    else if (status.isConnected) status.textContent = t(RESULT[result]!);
  };
  return [
    h(
      "button",
      {
        class: "btn btn-primary account-provider",
        type: "button",
        "data-provider": "browser",
        onclick: () => void start(),
      },
      t("desktop.signIn"),
    ),
    h("p", { class: "muted" }, t("desktop.signIn.note")),
    status,
  ];
}

function openSignIn(state: AccountState, done: () => void): void {
  const app = desktop();
  const finish = () => {
    document.querySelector<HTMLDialogElement>("dialog.account-dialog")?.close();
    done();
  };
  const buttons = state.providers.map((p) => {
    const href = signInUrl(state, p, location.href);
    return href
      ? h(
          "a",
          { class: "btn btn-primary account-provider", href, "data-provider": p },
          t(PROVIDER_LABEL[p] ?? "account.signIn", { provider: p }),
        )
      : "";
  });
  dialog(
    t("account.signIn.title"),
    h(
      "p",
      {},
      t("account.signIn.why", {
        anon: String(state.aiLimits.anon),
      }),
    ),
    ...(app
      ? desktopMethod(app, finish)
      : [h("div", { class: "account-providers" }, ...buttons), ...extraMethods(state, finish)]),
    h("p", { class: "muted" }, t("account.signIn.privacy")),
  );
}

const RESULT: Record<string, MessageKey> = {
  ok: "account.result.ok",
  cancelled: "account.result.cancelled",
  failed: "account.result.failed",
  email_in_use: "account.result.emailInUse",
  expired: "account.result.expired",
  linked: "account.result.linked",
  already: "account.result.already",
  taken: "account.result.taken",
};

/** Mounts the control into `host` (the header actions) and reports a sign-in result once. */
export function mountAccount(
  host: HTMLElement,
  notify: (message: string, error: boolean) => void,
  ws: Workspace | null = null,
): void {
  const slot = h("span", { class: "account-slot", "data-account": "loading" });
  host.prepend(slot);
  const result = takeSignInResult();
  const render = (state: AccountState) => {
    slot.replaceChildren();
    if (!state.providers.length && !state.user) {
      slot.dataset.account = "off";
      return;
    }
    slot.dataset.account = state.user ? "signed-in" : "signed-out";
    const refresh = () => void loadAccount().then((s) => (render(s), void loadFreeQuota()));
    if (state.user) {
      const u = state.user;
      slot.append(
        h(
          "button",
          {
            class: "btn btn-ghost account-button",
            "data-action": "account",
            onclick: () => openAccountPage(state, ws, refresh),
          },
          u.avatarUrl
            ? h("img", {
                class: "account-avatar",
                src: u.avatarUrl,
                alt: "",
                referrerpolicy: "no-referrer",
              })
            : "",
          userLabel(u),
        ),
      );
    } else {
      slot.append(
        h(
          "button",
          {
            class: "btn btn-ghost",
            "data-action": "sign-in",
            onclick: () => openSignIn(state, refresh),
          },
          t("account.signIn"),
        ),
      );
    }
  };
  void loadAccount().then((state) => {
    render(state);
    if (result && RESULT[result])
      notify(t(RESULT[result]), !["ok", "cancelled", "linked", "already"].includes(result));
  });
}

// Signed-out state of the Trader role: a banner over the Market section that says what works without an account (real prices,
// paper orders) and offers Sign in, and a watchlist footer that partner scores need sign-in.
// Nothing shows when accounts are off on this deployment or the person is signed in. The banner
// can be dismissed for the browser session.
import { loadAccount, type AccountState } from "../account/account";
import { t } from "../i18n";
import { h } from "./dom";

export const DISMISS_KEY = "glot.trader.signedOutBanner";

/** "signed-out" only when accounts are on and nobody is signed in. */
export function accountMode(state: AccountState): "off" | "signed-in" | "signed-out" {
  if (state.user) return "signed-in";
  return state.providers.length ? "signed-out" : "off";
}

function dismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function banner(): HTMLElement {
  const el = h(
    "section",
    { class: "trader-signed-out", "aria-label": t("trader.signedOut.label") },
    h("p", { class: "trader-signed-out-text" }, t("trader.signedOut.text")),
  );
  const signIn = h(
    "button",
    {
      class: "btn btn-primary",
      type: "button",
      "data-action": "banner-sign-in",
      onclick: () => document.querySelector<HTMLElement>('[data-action="sign-in"]')?.click(),
    },
    t("trader.signedOut.signIn"),
  );
  const close = h(
    "button",
    {
      class: "btn btn-ghost trader-signed-out-close",
      type: "button",
      "aria-label": t("trader.signedOut.dismiss"),
      title: t("trader.signedOut.dismiss"),
      onclick: () => {
        try {
          sessionStorage.setItem(DISMISS_KEY, "1");
        } catch {
          // storage blocked: hidden until the page reloads
        }
        el.remove();
      },
    },
    "\u00d7",
  );
  el.append(h("div", { class: "trader-signed-out-actions" }, signIn, close));
  return el;
}

/** Shows the signed-out banner above `workbench` and the watchlist footer once the account loads. */
export async function mountSignedOut(
  workbench: HTMLElement,
  load: () => Promise<AccountState> = loadAccount,
): Promise<void> {
  const mode = accountMode(await load());
  document.body.dataset.traderAccount = mode;
  if (mode !== "signed-out") return;
  if (!dismissed()) workbench.before(banner());
  const watch = document.querySelector(".watchlist");
  if (watch && !watch.querySelector(".watch-score-note"))
    watch.append(h("p", { class: "watch-score-note muted" }, t("trader.signedOut.score")));
}

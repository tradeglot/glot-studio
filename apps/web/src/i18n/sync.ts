// Keeps the Studio language equal to the person's TradeGlot ID language, so a choice made on one
// device follows them (phone app, other browsers). Signed out it only notes the network's country hint.
import type { AccountState } from "../account/account";
import { getLang, noteCountryHint, savedLang, setLang, type Lang } from "./index";
import { accountStep } from "./pick";

/** Saves the person's language to the account (null = follow the device). Never throws. */
export async function saveAccountLang(
  lang: Lang | null,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  try {
    await fetcher("/api/account/profile", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lang }),
    });
  } catch {
    // tried again at the next start
  }
}

// Set by syncLanguage from /api/me, so a Settings choice knows whether to save to the account.
let signedIn = false;

/** Applies the rule with what /api/me said; true when the page must reload to show the new language. */
export async function syncLanguage(
  state: AccountState,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const hintChanged = noteCountryHint(state.countryHint);
  signedIn = state.user !== null;
  if (!state.user) return hintChanged;
  const step = accountStep(state.user.lang, getLang(), savedLang() !== null);
  if (step.push) await saveAccountLang(step.push, fetcher);
  if (step.apply) {
    setLang(step.apply);
    return true;
  }
  return hintChanged;
}

/** A choice from Settings: saved here, on tradeglot.com and, signed in, on the account. */
export async function chooseLang(next: Lang, fetcher: typeof fetch = fetch): Promise<void> {
  setLang(next);
  if (signedIn) await saveAccountLang(next, fetcher);
}

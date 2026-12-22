// The way back to the TradeGlot phone app. The app opens Studio pages (connections, account) in the
// phone's browser and marks them with `?from=app`; the browser itself has no way back. A strip at the
// top opens the app again, and closing it hides it for this tab. The mark is kept for the tab, since
// signing in and changing the language load the page again without it.
import { t } from "../i18n";
import { h } from "./dom";

export const FROM_APP_KEY = "glot.fromApp";

/** Opens the app (its manifest takes glottrader://back). Without the app, Chrome stays on `page`. */
export const appLink = (page: string): string =>
  `intent://back#Intent;scheme=glottrader;package=com.tradeglot.app;S.browser_fallback_url=${encodeURIComponent(page)};end`;

/** True when the strip shows: an Android browser, opened from the app now or earlier in this tab. */
export function openedFromApp(search: string, userAgent: string, kept: string | null): boolean {
  if (!/\bAndroid\b/i.test(userAgent)) return false;
  return new URLSearchParams(search).get("from") === "app" || kept === "1";
}

function keep(value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(FROM_APP_KEY);
    else sessionStorage.setItem(FROM_APP_KEY, value);
  } catch {
    // storage blocked: the strip lasts until the page reloads
  }
}

function kept(): string | null {
  try {
    return sessionStorage.getItem(FROM_APP_KEY);
  } catch {
    return null;
  }
}

/** Puts the strip before `anchor` (the top bar) when the app opened this page. */
export function mountAppBack(anchor: HTMLElement): void {
  if (!openedFromApp(location.search, navigator.userAgent, kept())) return;
  keep("1");
  // Off the address, so a reload or a copied link after closing the strip does not bring it back.
  const url = new URL(location.href);
  url.searchParams.delete("from");
  history.replaceState(history.state, "", url);
  const strip = h(
    "nav",
    { class: "app-back", "aria-label": t("appBack.label") },
    h("a", { class: "btn", href: appLink(location.origin + "/") }, t("appBack.open")),
    h(
      "button",
      {
        type: "button",
        class: "btn btn-ghost",
        "data-action": "app-back-close",
        "aria-label": t("appBack.close"),
        onclick: () => {
          keep(null);
          strip.remove();
        },
      },
      "×",
    ),
  );
  anchor.before(strip);
}

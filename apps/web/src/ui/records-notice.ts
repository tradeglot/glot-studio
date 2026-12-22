// Notice to signed-in people that TradeGlot ID keeps more account records from RECORDS_FROM (the
// privacy policy promises word in the Studio before new kinds of data are collected). A strip under
// the top bar with a link to the policy; closing it is remembered in this browser per account.
// Never shown signed out (nothing changes for them) and gone by itself after SHOW_UNTIL.
import { loadAccount, type AccountState } from "../account/account";
import { t } from "../i18n";
import { h } from "./dom";

export const RECORDS_SEEN_KEY = "glot.recordsNotice.2026-12-29";
export const SHOW_UNTIL = Date.UTC(2027, 1, 28);
const POLICY = "https://tradeglot.com/privacy/#new-from-december-29-2026";

/** True for a signed-in person who has not closed the notice, until SHOW_UNTIL. */
export function noticeDue(state: AccountState, seen: string | null, now: number): boolean {
  return state.user !== null && seen !== state.user.id && now < SHOW_UNTIL;
}

function seenBy(): string | null {
  try {
    return localStorage.getItem(RECORDS_SEEN_KEY);
  } catch {
    return null;
  }
}

function strip(userId: string): HTMLElement {
  const el = h(
    "section",
    { class: "shared-banner records-notice", "aria-label": t("records.label") },
    h("span", { class: "records-notice-text" }, t("records.text")),
    h("a", { class: "btn", href: POLICY, target: "_blank", rel: "noopener" }, t("records.more")),
    h(
      "button",
      {
        class: "btn btn-primary",
        type: "button",
        "data-action": "records-notice-close",
        onclick: () => {
          try {
            localStorage.setItem(RECORDS_SEEN_KEY, userId);
          } catch {
            // storage blocked: hidden until the page reloads
          }
          el.remove();
        },
      },
      t("records.ok"),
    ),
  );
  return el;
}

/** Puts the notice after `anchor` (the error banner under the top bar) once the account loads. */
export async function mountRecordsNotice(
  anchor: HTMLElement,
  load: () => Promise<AccountState> = loadAccount,
  now = Date.now(),
): Promise<void> {
  const state = await load();
  if (state.user && noticeDue(state, seenBy(), now)) anchor.after(strip(state.user.id));
}

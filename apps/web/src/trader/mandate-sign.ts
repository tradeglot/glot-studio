// Signing and revoking A3 mandates with TradeGlot ID (K4, `mandates.mjs`): first
// `POST /account/mandates/challenge { terms }` answers a ticket and WebAuthn options bound to the
// terms' hash (and the terms as ID will store them), then the person's passkey signs that
// challenge in the browser, then `POST /account/mandates { terms, assertion: { ticket, response } }`
// stores the mandate. `DELETE /account/mandates/:id` revokes at once. Paper only; nothing here
// places or sends an order, and no level can withdraw or move money.
import { loadAccount } from "../account/account";
import { accountApi } from "../account/api";
import { passkeyAssertion, passkeysSupported, type BoundOptions } from "../account/passkey";
import { capsOf, DEFAULT_CAPS, type Caps, type Terms } from "./mandates";

export interface SignContext {
  /** "off": accounts are off on this Studio; false: signed out. */
  signedIn: boolean | "off";
  caps: Caps;
  /** Passkeys on the account, null when unknown. */
  passkeys: number | null;
  /** This browser can use passkeys at all. */
  supported: boolean;
  /** TradeGlot ID's origin, for the "add a passkey there" link. */
  idOrigin: string | null;
}

/** What the dialog needs before it opens: sign-in, money rules and whether a passkey exists. */
export async function loadSignContext(): Promise<SignContext> {
  const me = await loadAccount().catch(() => null);
  const base: SignContext = {
    signedIn: me?.user ? true : me && me.providers.length ? false : "off",
    caps: DEFAULT_CAPS,
    passkeys: null,
    supported: passkeysSupported(),
    idOrigin: me?.signInOrigin ?? null,
  };
  if (base.signedIn !== true) return base;
  const [rules, ids] = await Promise.allSettled([
    accountApi("account/money-rules"),
    accountApi<{ passkeys?: unknown }>("account/identities"),
  ]);
  return {
    ...base,
    caps: rules.status === "fulfilled" ? capsOf(rules.value) : DEFAULT_CAPS,
    passkeys:
      ids.status === "fulfilled" && typeof ids.value.passkeys === "number"
        ? ids.value.passkeys
        : null,
  };
}

interface Challenge {
  ticket: string;
  publicKey: BoundOptions;
  terms: Terms;
}

/** Signs `terms` with the person's passkey; resolves to ID's `{ mandate }` answer. */
export async function signMandate(terms: Terms): Promise<Record<string, unknown>> {
  const c = await accountApi<Challenge>("account/mandates/challenge", {
    method: "POST",
    body: { terms },
  });
  const response = await passkeyAssertion(c.publicKey);
  return accountApi("account/mandates", {
    method: "POST",
    body: { terms: c.terms ?? terms, assertion: { ticket: c.ticket, response } },
  });
}

export const revokeMandate = (id: string) =>
  accountApi(`account/mandates/${encodeURIComponent(id)}`, { method: "DELETE" });

// Signing in to TradeGlot from the background worker: OAuth 2.1 with PKCE in Chrome's own sign-in
// window, as an app registered on the fly (RFC 7591). The scope is read only: with it nothing can
// trade, and no account, balance or order can be read. Only this file touches the tokens; the panel
// never sees them.
import { save } from "../storage";

export const ID = "https://id.tradeglot.com";
const SCOPE = "market:read";
const CLIENT = "hubClient";
const TOKENS = "hubTokens";
/** Renew this long before the access token runs out. */
const EARLY_MS = 60_000;

export interface Tokens {
  access: string;
  refresh: string | null;
  /** When the access token stops working (ms UTC). */
  expires: number;
}

/** The sign-in is gone (ended by the person, or unused for too long): only signing in again helps. */
export class SignedOut extends Error {}

const b64url = (b: Uint8Array): string =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const random = (n: number): string => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function challenge(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(hash));
}

async function stored<T>(key: string): Promise<T | null> {
  return ((await chrome.storage.local.get(key))[key] as T | undefined) ?? null;
}

async function clientId(): Promise<string> {
  const uri = chrome.identity.getRedirectURL();
  const known = await stored<{ id: string; uri: string }>(CLIENT);
  if (known?.uri === uri) return known.id;
  const r = await fetch(`${ID}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "TradeGlot Lens",
      redirect_uris: [uri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: SCOPE,
    }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const { client_id } = (await r.json()) as { client_id: string };
  await chrome.storage.local.set({ [CLIENT]: { id: client_id, uri } });
  return client_id;
}

/** Asks for tokens; a refusal of the code or refresh token itself is `SignedOut`. */
async function tokenRequest(body: Record<string, string>): Promise<Tokens> {
  const r = await fetch(`${ID}/oauth/token`, { method: "POST", body: new URLSearchParams(body) });
  if (r.status === 400 || r.status === 401) throw new SignedOut("sign in again");
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  const tokens: Tokens = {
    access: j.access_token,
    refresh: j.refresh_token ?? body.refresh_token ?? null,
    expires: Date.now() + (j.expires_in ?? 3600) * 1000,
  };
  await chrome.storage.local.set({ [TOKENS]: tokens });
  return tokens;
}

/** Opens the sign-in window. False when the person closed it or said no. */
export async function signIn(): Promise<boolean> {
  const id = await clientId();
  const verifier = random(48);
  const state = random(16);
  const redirect = chrome.identity.getRedirectURL();
  const query = new URLSearchParams({
    response_type: "code",
    client_id: id,
    redirect_uri: redirect,
    scope: SCOPE,
    state,
    code_challenge: await challenge(verifier),
    code_challenge_method: "S256",
  });
  let back: string | undefined;
  try {
    back = await chrome.identity.launchWebAuthFlow({
      url: `${ID}/oauth/authorize?${query}`,
      interactive: true,
    });
  } catch {
    return false;
  }
  const answer = back ? new URL(back).searchParams : null;
  const code = answer?.get("code");
  if (!answer || !code || answer.get("state") !== state) return false;
  await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirect,
    client_id: id,
    code_verifier: verifier,
  });
  await save({ account: "in" });
  return true;
}

/** Forgets the sign-in here and ends it at TradeGlot. */
export async function signOut(): Promise<void> {
  const tokens = await stored<Tokens>(TOKENS);
  await chrome.storage.local.remove(TOKENS);
  await save({ account: "out" });
  const token = tokens?.refresh ?? tokens?.access;
  if (token)
    await fetch(`${ID}/oauth/revoke`, {
      method: "POST",
      body: new URLSearchParams({ token }),
    }).catch(() => undefined);
}

// TradeGlot ends a sign-in whose refresh token is used twice, so all callers share one renewal.
let renewing: Promise<Tokens> | null = null;

async function renew(refresh: string): Promise<Tokens> {
  const client = await stored<{ id: string }>(CLIENT);
  return tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refresh,
    client_id: client?.id ?? "",
  });
}

/** A working access token. `refused`: the token the hub just turned down. */
export async function accessToken(refused?: string): Promise<string> {
  if (renewing) return (await renewing).access;
  const tokens = await stored<Tokens>(TOKENS);
  if (!tokens) throw new SignedOut("signed out");
  if (tokens.access !== refused && tokens.expires - EARLY_MS > Date.now()) return tokens.access;
  if (!tokens.refresh) throw new SignedOut("signed out");
  renewing ??= renew(tokens.refresh).finally(() => (renewing = null));
  return (await renewing).access;
}

// "Connect TradeGlot" for a Studio that runs without TradeGlot's hosting (self-hosted, a local
// build): OAuth 2.1 with PKCE straight from the browser to TradeGlot ID, found through the MCP
// hub's protected-resource metadata, with a client registered on the fly (RFC 7591). The tokens
// are encrypted in this browser like the AI keys. Read-only scope: nothing here can trade.
import { forgetKey, loadKey, saveKey } from "../ai/keystore";

export const HUB_URL: string =
  (import.meta.env?.VITE_HUB_URL as string | undefined) ?? "https://mcp.tradeglot.com/mcp";
const SCOPE = "market:read";
const TOKENS = "tradeglot-hub";
const CLIENT = "glot-studio.hub-client";
const PENDING = "glot-studio.hub-pending";

export interface Tokens {
  access: string;
  refresh?: string;
  /** Milliseconds since 1970 when the access token stops working. */
  expires: number;
}

interface AuthServer {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
}

type Fetch = typeof fetch;

async function json<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

export async function authServer(f: Fetch = fetch): Promise<AuthServer> {
  const hub = new URL(HUB_URL);
  const meta = await json<{ authorization_servers?: string[] }>(
    await f(`${hub.origin}/.well-known/oauth-protected-resource${hub.pathname}`),
  );
  const issuer = meta.authorization_servers?.[0];
  if (!issuer) throw new Error("the hub names no sign-in server");
  return json<AuthServer>(
    await f(`${issuer.replace(/\/$/, "")}/.well-known/oauth-authorization-server`),
  );
}

/** The page the sign-in comes back to: this Studio's own address, without query or hash. */
export function redirectUri(): string {
  return location.origin + location.pathname;
}

async function clientId(as: AuthServer, f: Fetch): Promise<string> {
  const saved = JSON.parse(localStorage.getItem(CLIENT) ?? "null") as {
    id: string;
    uri: string;
  } | null;
  if (saved?.uri === redirectUri()) return saved.id;
  if (!as.registration_endpoint) throw new Error("the sign-in server does not register apps");
  const r = await json<{ client_id: string }>(
    await f(as.registration_endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Glot Studio (self-hosted)",
        redirect_uris: [redirectUri()],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        scope: SCOPE,
      }),
    }),
  );
  localStorage.setItem(CLIENT, JSON.stringify({ id: r.client_id, uri: redirectUri() }));
  return r.client_id;
}

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

function random(n = 32): string {
  return b64url(crypto.getRandomValues(new Uint8Array(n)));
}

async function challenge(verifier: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(d));
}

/** Sends the browser to TradeGlot ID to sign in; it comes back to this page with a code. */
export async function startSignIn(f: Fetch = fetch, go = (u: string) => location.assign(u)) {
  const as = await authServer(f);
  const id = await clientId(as, f);
  const verifier = random(48);
  const state = random(16);
  sessionStorage.setItem(
    PENDING,
    JSON.stringify({ state, verifier, id, token: as.token_endpoint, back: location.href }),
  );
  const u = new URL(as.authorization_endpoint);
  for (const [k, v] of Object.entries({
    response_type: "code",
    client_id: id,
    redirect_uri: redirectUri(),
    scope: SCOPE,
    state,
    code_challenge: await challenge(verifier),
    code_challenge_method: "S256",
    resource: HUB_URL,
  }))
    u.searchParams.set(k, v);
  go(u.toString());
}

function toTokens(r: {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}): Tokens {
  return {
    access: r.access_token,
    refresh: r.refresh_token,
    expires: Date.now() + Math.max(60, r.expires_in ?? 3600) * 1000 - 30_000,
  };
}

async function tokenRequest(endpoint: string, body: Record<string, string>, f: Fetch) {
  return toTokens(
    await json(
      await f(endpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(body).toString(),
      }),
    ),
  );
}

/**
 * On a page load that returns from sign-in (`?code=&state=`), trades the code for tokens and
 * removes them from the address. Returns "connected", "failed" or null when it was not a return.
 */
export async function finishSignIn(f: Fetch = fetch): Promise<"connected" | "failed" | null> {
  const q = new URLSearchParams(location.search);
  const raw = sessionStorage.getItem(PENDING);
  if (!raw || !(q.has("code") || q.has("error")) || !q.has("state")) return null;
  sessionStorage.removeItem(PENDING);
  const pending = JSON.parse(raw) as {
    state: string;
    verifier: string;
    id: string;
    token: string;
    back?: string;
  };
  const clean = new URL(location.href);
  for (const k of ["code", "state", "error", "error_description", "iss"])
    clean.searchParams.delete(k);
  // Back to the address the person left (its query, such as `?engine=`, is not in the redirect).
  const back =
    pending.back && new URL(pending.back).origin === location.origin ? pending.back : null;
  history.replaceState(history.state, "", back ?? clean.toString());
  if (q.get("state") !== pending.state || !q.get("code")) return "failed";
  try {
    const tokens = await tokenRequest(
      pending.token,
      {
        grant_type: "authorization_code",
        code: q.get("code")!,
        redirect_uri: redirectUri(),
        client_id: pending.id,
        code_verifier: pending.verifier,
        resource: HUB_URL,
      },
      f,
    );
    await saveTokens(tokens);
    return "connected";
  } catch {
    return "failed";
  }
}

export async function saveTokens(t: Tokens): Promise<void> {
  await saveKey(TOKENS, JSON.stringify(t));
}

export async function loadTokens(): Promise<Tokens | null> {
  const raw = await loadKey(TOKENS);
  return raw ? (JSON.parse(raw) as Tokens) : null;
}

export function signOut(): void {
  forgetKey(TOKENS);
}

/** A working access token, refreshed when it has run out; null when not connected. */
export async function accessToken(f: Fetch = fetch, force = false): Promise<string | null> {
  const t = await loadTokens();
  if (!t) return null;
  if (!force && t.expires > Date.now()) return t.access;
  if (!t.refresh) return null;
  try {
    const as = await authServer(f);
    const saved = JSON.parse(localStorage.getItem(CLIENT) ?? "null") as { id: string } | null;
    if (!saved) return null;
    const next = await tokenRequest(
      as.token_endpoint,
      {
        grant_type: "refresh_token",
        refresh_token: t.refresh,
        client_id: saved.id,
        resource: HUB_URL,
      },
      f,
    );
    await saveTokens({ ...next, refresh: next.refresh ?? t.refresh });
    return next.access;
  } catch {
    return null;
  }
}

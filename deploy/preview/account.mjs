// TradeGlot ID for the Studio: /api/me, /api/auth/sign-out, passkey, email and desktop app sign-in,
// the Web Push public key (/api/push/public-key)
// and the account API (/api/account/*, including /api/account/inbox-hint, which the service worker
// reads after an empty push) and the script library (/api/scripts*) are passed to the tradeglot-id Worker over the optional
// TRADEGLOT_ID service binding, on the Studio's own origin, so the page needs no cross-origin
// calls. Only the cookie, origin and content-type headers and the body go along. Without
// the binding the answer says accounts are off and the Studio shows no sign-in. `/api/me` also
// carries `aiLimits`, the free AI requests a day per tier, and `countryHint` (Cloudflare country).
import { LIMITS } from "./free-quota.mjs";

const ID_ORIGIN = "https://id.tradeglot.com";
const OFF = { user: null, providers: [], signInOrigin: null, aiLimits: LIMITS };
const noStore = { "cache-control": "no-store" };

/** Paths passed through to TradeGlot ID: Studio path → ID path, with the methods allowed. */
function route(pathname, method) {
  if (pathname === "/api/me") return method === "GET" ? "/me" : null;
  if (pathname === "/api/auth/sign-out") return method === "POST" ? "/auth/sign-out" : null;
  // ID's Web Push public key for price alert notifications (public; 404 push_off until created).
  if (pathname === "/api/push/public-key") return method === "GET" ? "/push/public-key" : null;
  if (
    /^\/api\/auth\/(passkey\/(options|verify)|desktop\/finish)$/.test(pathname) ||
    pathname === "/api/auth/email/start"
  ) {
    return method === "POST" ? pathname.slice(4) : null;
  }
  if (/^\/api\/account\/[\w./-]{1,120}$/.test(pathname) && !pathname.includes("..")) {
    return ["GET", "POST", "PUT", "DELETE"].includes(method) ? pathname.slice(4) : null;
  }
  // The script library: public listing and pages, the author's own scripts, hosted runs.
  if (/^\/api\/scripts(\/[\w/-]{1,120})?$/.test(pathname)) {
    return ["GET", "POST", "PUT", "DELETE"].includes(method) ? pathname.slice(4) : null;
  }
  return undefined;
}

/** Calls whose query goes along, such as `/account/hub/assistant_chat?stream=1` or a search. */
const takesQuery = (target) => /^\/(account\/|scripts(\/|$))/.test(target);

/**
 * Two-letter country of the visitor's network from Cloudflare, a language hint only (used when no
 * browser language is one the Studio has); null when unknown. Never stored.
 */
export function countryHint(request) {
  const cc = String(request.cf?.country ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(cc) && cc !== "XX" && cc !== "T1" ? cc : null;
}

/** True for the paths this module answers. */
export const isAccountPath = (pathname) => route(pathname, "GET") !== undefined;

export async function account(request, env) {
  const { pathname, search } = new URL(request.url);
  const target = route(pathname, request.method);
  if (target === undefined) return new Response("not found", { status: 404 });
  if (target === null) return new Response("method not allowed", { status: 405 });
  if (!env.TRADEGLOT_ID) {
    if (target === "/me")
      return Response.json({ ...OFF, countryHint: countryHint(request) }, { headers: noStore });
    if (target === "/auth/sign-out") return Response.json({ ok: true });
    return Response.json({ error: "accounts_off" }, { status: 503 });
  }
  const headers = new Headers();
  for (const name of ["cookie", "origin", "user-agent", "CF-Connecting-IP", "content-type"]) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  const hasBody = request.method !== "GET";
  try {
    const res = await env.TRADEGLOT_ID.fetch(
      new Request(`${ID_ORIGIN}${target}${takesQuery(target) ? search : ""}`, {
        method: request.method,
        headers,
        body: hasBody ? await request.arrayBuffer() : undefined,
      }),
    );
    if (target !== "/me" || !res.ok) return res;
    // The free AI limits per tier come from this Worker, so the sign-in prompt states them right.
    // The country hint too: the service binding call carries no Cloudflare country of its own.
    return Response.json(
      { ...(await res.json()), aiLimits: LIMITS, countryHint: countryHint(request) },
      { headers: noStore },
    );
  } catch {
    if (target === "/me")
      return Response.json({ ...OFF, countryHint: countryHint(request) }, { headers: noStore });
    return new Response("account service unavailable", { status: 503 });
  }
}

/** MCP callers with a TradeGlot API token (`Authorization: Bearer tgk_…`) are limited per account. */
export async function apiTokenKey(request, env) {
  const auth = request.headers.get("authorization") ?? "";
  const m = auth.match(/^Bearer (tgk_[\w-]{20,90})$/);
  if (!m || !env.TRADEGLOT_ID?.apiToken) return null;
  try {
    const t = await env.TRADEGLOT_ID.apiToken(m[1]);
    return t?.scopes?.includes("code") ? `acct:${t.userId}` : null;
  } catch {
    return null;
  }
}

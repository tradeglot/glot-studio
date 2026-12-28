// Glot Studio (public beta at studio-preview.tradeglot.com): the built Studio as static assets; the
// conversion service (/api/engine), error reports filed as GitHub issues (/api/report) and the
// engine WebAssembly (/engine/) come from the private glot-studio-service Worker over a service
// binding, so this repository holds neither. /api/mcp is the public
// glot-mcp endpoint of that service (code tools only). /api/ai/free is the free AI tier, the
// TradeGlot assistant's model over the binding HUB (free-ai.mjs); other /api/ai/ paths relay AI requests the browser may not send directly
// (ai-relay.mjs). /api/feed/ is the TradeGlot reference price
// over the optional service binding FEED; without it the Studio offers no reference-price markets.
// The relay also serves its admin screen (/api/feed/v1/admin) and takes MT5 EA pushes there.
// /api/me and /api/auth/sign-out reach TradeGlot ID (account.mjs) over the optional binding
// TRADEGLOT_ID; without it the Studio hides sign-in. /api/check/evaluate asks the AI analytics
// Partner for a second opinion on a strategy check (evaluate.mjs), for signed-in people only.
// /api/config names that the partner (config.mjs) from the Worker's settings.
import { aiTarget, relayAi } from "./ai-relay.mjs";
import { account, apiTokenKey, isAccountPath } from "./account.mjs";
import { convertsUsedUp } from "./account-allowance.mjs";
import { config } from "./config.mjs";
import { evaluate } from "./evaluate.mjs";
import { freeAi, freeQuota } from "./free-ai.mjs";

export { FreeQuota } from "./free-quota.mjs";

const visitor = (request) => request.headers.get("CF-Connecting-IP") ?? "unknown";

async function limited(limit, request, key = null) {
  return Boolean(limit) && !(await limit.limit({ key: key ?? visitor(request) })).success;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/engine" && env.CONVERT_LIMIT) {
      // Conversions a minute: what the account's plan allows, else CONVERT_LIMIT per visitor address.
      const used = await convertsUsedUp(env, request);
      if (used ?? (await limited(env.CONVERT_LIMIT, request))) {
        return new Response("too many conversions, try again in a minute", {
          status: 429,
          headers: { "Retry-After": "60" },
        });
      }
    }
    if (pathname === "/api/report" && env.REPORT_LIMIT) {
      // Error reports filed as issues: at most REPORT_LIMIT a minute per visitor address.
      const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
      if (!(await env.REPORT_LIMIT.limit({ key })).success) {
        return new Response("too many reports, try again in a minute", { status: 429 });
      }
    }
    if (
      pathname === "/api/mcp" &&
      (await limited(env.MCP_LIMIT, request, await apiTokenKey(request, env)))
    ) {
      return new Response("too many MCP requests, try again in a minute", {
        status: 429,
        headers: { "Retry-After": "60", "access-control-allow-origin": "*" },
      });
    }
    if (pathname === "/api/config") return config(env);
    if (isAccountPath(pathname)) return account(request, env);
    if (pathname === "/api/check/evaluate") {
      if (await limited(env.AI_LIMIT, request))
        return new Response("too many requests", { status: 429 });
      return evaluate(request, env);
    }
    if (pathname === "/api/ai/free/quota") return freeQuota(request, env);
    if (pathname === "/api/ai/free") {
      if (await limited(env.FREE_AI_LIMIT, request)) {
        return new Response(
          JSON.stringify({
            error: { message: "free AI: too many requests, try again in a minute" },
          }),
          { status: 429, headers: { "Retry-After": "60", "content-type": "application/json" } },
        );
      }
      return freeAi(request, env);
    }
    if (pathname.startsWith("/api/ai/")) {
      const target = aiTarget(pathname);
      if (!target) return new Response("not found", { status: 404 });
      if (env.AI_LIMIT) {
        // At most AI_LIMIT relayed AI requests a minute per visitor address.
        const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
        if (!(await env.AI_LIMIT.limit({ key })).success) {
          return new Response("too many AI requests, try again in a minute", { status: 429 });
        }
      }
      return relayAi(request, target);
    }
    if (pathname.startsWith("/api/feed/")) {
      if (!env.FEED) return new Response(JSON.stringify({ symbols: [] }), { status: 503 });
      // History requests per visitor address; a live stream is one long request. MT5 Feed EA
      // pushes (/api/feed/push, about one a second per pair) and the admin screen carry their own
      // keys, checked by the relay, so they skip the visitor limit.
      const tokened = /^\/api\/feed\/(push$|v1\/admin(\/|$))/.test(pathname);
      if (
        !tokened &&
        request.headers.get("upgrade") !== "websocket" &&
        (await limited(env.FEED_LIMIT, request))
      ) {
        return new Response("too many requests, try again in a minute", { status: 429 });
      }
      return env.FEED.fetch(request);
    }
    if (
      pathname === "/api/engine" ||
      pathname === "/api/report" ||
      pathname === "/api/mcp" ||
      pathname.startsWith("/engine/")
    ) {
      return env.GLOT_SERVICE.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

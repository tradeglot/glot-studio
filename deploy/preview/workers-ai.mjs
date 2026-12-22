// The free AI tier (/api/ai/free): Chat Completions requests from the Studio's AI drawer run on
// Cloudflare Workers AI through the AI binding, so no provider key is involved. One fixed model,
// low reasoning effort and a capped answer length keep each request inside the free daily
// allowance as long as possible. Hard daily caps (per visitor address and site-wide) live in the
// FREE_QUOTA Durable Object (free-quota.mjs); the preview Worker adds a per-minute limit
// (FREE_AI_LIMIT). Every answer carries `quota` (left, limit, resetsAt) so the Studio can show it.
// Only messages and tools are taken from the request; nothing is stored or logged.
import { neurons, quotaClient, quotaSubject } from "./free-quota.mjs";
export const FREE_MODEL = "@cf/qwen/qwen3.8-27b";
export const FREE_MAX_TOKENS = 2048;
const MAX_BODY = 512 * 1024;
const MAX_MESSAGES = 80;
const MAX_TOOLS = 32;

/** JSON answer; with a quota, also X-Quota-Remaining, X-Quota-Limit and X-Quota-Reset. */
const json = (status, body) => {
  const headers = { "content-type": "application/json", "cache-control": "no-store" };
  const q = body.quota;
  if (q) {
    headers["x-quota-remaining"] = String(q.left);
    headers["x-quota-limit"] = String(q.limit);
    headers["x-quota-reset"] = q.resetsAt;
  }
  return new Response(JSON.stringify(body), { status, headers });
};

const fail = (status, message, quota) => json(status, { error: { message }, quota });

const publicQuota = (q) =>
  q ? { left: q.left, limit: q.limit, resetsAt: q.resetsAt, siteOpen: q.siteOpen } : undefined;

/** The Workers AI input for a Studio request body, or a string saying what is wrong with it. */
export function freeInput(body) {
  if (!body || typeof body !== "object") return "the request is not a JSON object";
  const { messages, tools } = body;
  if (!Array.isArray(messages) || messages.length === 0) return "messages missing";
  if (messages.length > MAX_MESSAGES) return "conversation too long, start a new chat";
  if (tools !== undefined && (!Array.isArray(tools) || tools.length > MAX_TOOLS))
    return "too many tools";
  return {
    messages,
    ...(tools?.length ? { tools, tool_choice: "auto" } : {}),
    reasoning_effort: "low",
    max_completion_tokens: FREE_MAX_TOKENS,
  };
}

/** GET /api/ai/free/quota: what is left today for this visitor. */
export async function freeQuota(request, env) {
  const q = quotaClient(env);
  if (!q) return json(200, { quota: null });
  return json(200, {
    quota: publicQuota(await q.peek(await quotaSubject(request, Date.now(), env))),
  });
}

const REFUSED = {
  visitor: "free AI: your free requests for today are used up",
  site: "free AI: today's shared allowance is used up",
};

export async function freeAi(request, env) {
  if (request.method !== "POST") return fail(405, "method not allowed");
  if (!env.AI) return fail(503, "the free AI tier is not enabled on this deployment");
  const text = await request.text();
  if (text.length > MAX_BODY) return fail(413, "request too large, start a new chat");
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, "the request is not JSON");
  }
  const input = freeInput(body);
  if (typeof input === "string") return fail(400, input);
  const q = quotaClient(env);
  const took = q ? await q.take(await quotaSubject(request, Date.now(), env)) : null;
  if (took && !took.ok) return fail(429, REFUSED[took.reason], publicQuota(took));
  try {
    const out = await env.AI.run(FREE_MODEL, input);
    if (q) await q.settle(neurons(out?.usage));
    return json(200, { ...out, model: out?.model ?? FREE_MODEL, quota: publicQuota(took) });
  } catch (e) {
    if (q) await q.settle(0);
    // Account allowance used up, or the model is busy: tell the user to come back or use a key.
    const message = e instanceof Error ? e.message : String(e);
    const used = /neuron|quota|limit|capacity|4006|3036/i.test(message);
    return fail(used ? 429 : 502, used ? REFUSED.site : message, publicQuota(took));
  }
}

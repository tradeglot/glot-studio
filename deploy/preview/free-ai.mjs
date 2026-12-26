// The free AI tier (/api/ai/free): Chat Completions requests from the Studio's AI drawer, answered by
// the same model as the TradeGlot assistant in the phone app and the Trader role, through TradeGlot's
// hub (service binding HUB, `StudioBridge.studioAi`), so no provider key is involved. A signed-in
// person spends the one assistant allowance of their account (rolling 5-hour and 7-day windows), checked
// and counted by the hub. A visitor without an account gets LIMITS.anon requests a day, inside a daily
// budget all visitors share (free-quota.mjs). FREE_AI_LIMIT adds a per-minute limit. Every answer
// carries `quota` so the Studio can show it. Only messages, tools and the language are taken from
// the request; nothing is stored or logged.
import { allowanceView, readAllowance } from "./account-allowance.mjs";
import { neurons, quotaClient, quotaSubject } from "./free-quota.mjs";
/** About the whole 5-hour allowance of the free plan in one request. */
const MAX_BODY = 160_000;
const MAX_MESSAGES = 80;
const MAX_TOOLS = 32;

/** JSON answer; with a quota, also X-Quota-Remaining, X-Quota-Limit and X-Quota-Reset. */
const json = (status, body) => {
  const headers = { "content-type": "application/json", "cache-control": "no-store" };
  const q = body.quota;
  if (q) {
    if (q.unit) headers["x-quota-unit"] = q.unit;
    if (q.limit !== null) {
      headers["x-quota-remaining"] = String(q.left);
      headers["x-quota-limit"] = String(q.limit);
    }
    if (q.resetsAt) headers["x-quota-reset"] = q.resetsAt;
  }
  return new Response(JSON.stringify(body), { status, headers });
};

const fail = (status, message, quota) => json(status, { error: { message }, quota });

/** A visitor's requests today; when the shared budget is used up, resetsAt is when it opens again. */
const visitorQuota = (q) =>
  q
    ? { left: q.left ?? 0, limit: q.limit ?? 0, resetsAt: q.resetsAt, siteOpen: q.siteOpen }
    : undefined;

/**
 * The counting subject and, for an account, its allowance. When the allowance cannot be read the
 * request counts as a visitor's, so a TradeGlot ID outage never opens an unlimited path.
 */
async function whoPays(request, env) {
  const subject = await quotaSubject(request, Date.now(), env);
  const own = await readAllowance(env, subject);
  if (own || !subject.id.startsWith("acct:")) return { subject, own };
  return { subject: await quotaSubject(request, Date.now(), {}), own: null };
}

/** What the hub gets from a Studio request body, or a string saying what is wrong with it. */
export function freeInput(body) {
  if (!body || typeof body !== "object") return "the request is not a JSON object";
  const { messages, tools, locale } = body;
  if (!Array.isArray(messages) || messages.length === 0) return "messages missing";
  if (messages.length > MAX_MESSAGES) return "conversation too long, start a new chat";
  if (tools !== undefined && (!Array.isArray(tools) || tools.length > MAX_TOOLS))
    return "too many tools";
  return { messages, tools: tools ?? [], locale: locale === "vi" ? "vi" : "en" };
}

/** GET /api/ai/free/quota: what is left for this person or visitor. */
export async function freeQuota(request, env) {
  const q = quotaClient(env);
  if (!q) return json(200, { quota: null });
  const { subject, own } = await whoPays(request, env);
  return json(200, { quota: own ?? visitorQuota(await q.peek(subject)) });
}

const REFUSED = {
  visitor: "free AI: your free requests for today are used up",
  site: "free AI: today's shared allowance is used up",
};

export async function freeAi(request, env) {
  if (request.method !== "POST") return fail(405, "method not allowed");
  const q = quotaClient(env);
  if (!env.HUB || !q) return fail(503, "the free AI tier is not enabled on this deployment");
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
  const { subject, own } = await whoPays(request, env);
  const took = await q.take(subject);
  if (!took.ok) return fail(429, REFUSED[took.reason], visitorQuota(took));
  const visitor = own === null;
  let out;
  try {
    out = await env.HUB.studioAi(visitor ? null : subject.id.slice(5), input);
  } catch {
    out = {
      ok: false,
      status: 502,
      error: "the free AI could not be reached, try again in a minute",
    };
  }
  if (visitor) await q.settle(out.ok ? neurons(out.answer.usage) : 0);
  const quota = visitor ? visitorQuota(took) : out.usage ? allowanceView(out.usage) : own;
  if (!out.ok) return fail(out.status, out.error, quota);
  return json(200, { ...out.answer, quota });
}

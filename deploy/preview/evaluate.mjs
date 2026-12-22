// /api/check/evaluate: the strategy check's second opinion from the AI analytics partner this
// Studio is set up with. The browser sends the glot-report of its own backtest; this Worker names
// the signed-in person (TradeGlot ID session) and calls the partner's read-only evaluation with the
// one service key an admin set in the console. The partner's address (PARTNER_EVALUATE_URL) and
// the console key's name (PARTNER_KEY_NAME) are Worker settings, not code. The key never reaches
// the browser. No orders.
import { sessionToken } from "./free-quota.mjs";

/** The partner accepts up to 4 MB; a report with its trades fits well below. */
export const MAX_BODY = 4 * 1024 * 1024;

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** Only the fields the partner reads; idea text and Glot source are not sent (data minimization). */
export function evaluationInput(body) {
  const b = body && typeof body === "object" ? body : {};
  if (!b.report || typeof b.report !== "object") return null;
  const out = { report: b.report, lang: b.lang === "vi" ? "vi" : "en" };
  if (b.walk_forward && typeof b.walk_forward === "object") out.walk_forward = b.walk_forward;
  if (b.monte_carlo && typeof b.monte_carlo === "object") out.monte_carlo = b.monte_carlo;
  return out;
}

export async function evaluate(request, env, fetcher = fetch) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.TRADEGLOT_ID?.session || !env.TRADEGLOT_ID?.serviceKey)
    return json({ error: "unavailable" }, 503);
  if (!env.PARTNER_EVALUATE_URL || !env.PARTNER_KEY_NAME)
    return json({ error: "unavailable" }, 503);
  const token = sessionToken(request);
  const session = token ? await env.TRADEGLOT_ID.session(token).catch(() => null) : null;
  if (!session?.userId) return json({ error: "sign_in" }, 401);
  const key = await env.TRADEGLOT_ID.serviceKey(env.PARTNER_KEY_NAME).catch(() => "");
  if (!key) return json({ error: "unavailable" }, 503);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413);
  let input;
  try {
    input = evaluationInput(JSON.parse(raw));
  } catch {
    input = null;
  }
  if (!input) return json({ error: "bad_request" }, 400);
  try {
    const res = await fetcher(env.PARTNER_EVALUATE_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "x-tradeglot-user": `tg:${session.userId}`,
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 429) return json({ error: "quota" }, 429);
    if (!res.ok) return json({ error: "upstream", status: res.status }, 502);
    return json(await res.json());
  } catch {
    return json({ error: "unreachable" }, 502);
  }
}

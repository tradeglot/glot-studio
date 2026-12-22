// A signed-in person's free AI requests in the Studio spend the same token allowance as the
// TradeGlot assistant (rolling 5-hour and 7-day windows kept by TradeGlot ID), so there is one number
// to watch. The site-wide neuron budget (free-quota.mjs) still applies to everyone.
import { quotaClient, sessionToken } from "./free-quota.mjs";

const accountOf = (subject) => (subject.id.startsWith("acct:") ? subject.id.slice(5) : null);

/** What the Studio shows for an account: tokens in the window closest to its limit. */
function view(u) {
  return {
    unit: "tokens",
    limit: u.limit,
    left: u.left,
    resetsAt: u.resetsAt === null ? null : new Date(u.resetsAt).toISOString(),
    siteOpen: true,
  };
}

/** The account's allowance, or null: not an account, or TradeGlot ID could not be asked. */
export async function readAllowance(env, subject) {
  const id = accountOf(subject);
  if (!id) return null;
  try {
    return view(await env.TRADEGLOT_ID.assistantUsage(id, null));
  } catch {
    return null;
  }
}

/**
 * Whether this signed-in person has used up the conversions a minute their plan allows. null when
 * it is not an account or cannot be asked; the caller then uses the limit per visitor address.
 */
export async function convertsUsedUp(env, request) {
  const q = quotaClient(env);
  const token = sessionToken(request);
  if (!q || !token || !env.TRADEGLOT_ID) return null;
  try {
    const s = await env.TRADEGLOT_ID.session(token);
    if (!s?.userId) return null;
    const limit = await env.TRADEGLOT_ID.convertLimit(s.userId);
    return Number.isInteger(limit) ? !(await q.minute(`convert:${s.userId}`, limit)) : null;
  } catch {
    return null;
  }
}

/** Adds one answer's tokens and returns the new allowance; null when it could not be counted. */
export async function spendAllowance(env, subject, usage) {
  const id = accountOf(subject);
  if (!id) return null;
  try {
    const u = await env.TRADEGLOT_ID.addAssistantUsage(
      id,
      Number(usage?.prompt_tokens) || 0,
      Number(usage?.completion_tokens) || 0,
      null,
    );
    return view(u);
  } catch {
    return null;
  }
}

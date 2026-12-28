// A signed-in person's free AI requests in the Studio spend the same token allowance as the
// TradeGlot assistant (rolling 5-hour and 7-day windows kept by TradeGlot ID), so there is one number
// to watch. The hub counts them (free-ai.mjs); this file only reads and shows the allowance.
import { quotaClient, sessionToken } from "./free-quota.mjs";

const accountOf = (subject) => (subject.id.startsWith("acct:") ? subject.id.slice(5) : null);

const iso = (ms) => (ms === null || ms === undefined ? null : new Date(ms).toISOString());
const window = (w) =>
  w ? { used: w.used, limit: w.limit, left: w.left, resetsAt: iso(w.resetsAt) } : undefined;

/** What the Studio shows for an account: the window closest to its limit, and both windows. */
export function allowanceView(u) {
  return {
    unit: "tokens",
    limit: u.limit,
    left: u.left,
    resetsAt: iso(u.resetsAt),
    siteOpen: true,
    session: window(u.session),
    week: window(u.week),
  };
}

/** The account's allowance, or null: not an account, or TradeGlot ID could not be asked. */
export async function readAllowance(env, subject) {
  const id = accountOf(subject);
  if (!id) return null;
  try {
    return allowanceView(await env.TRADEGLOT_ID.assistantUsage(id, null));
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

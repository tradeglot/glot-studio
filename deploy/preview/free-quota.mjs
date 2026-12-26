// Hard daily caps for the free AI tier, kept in one Durable Object (`FREE_QUOTA`) so every
// Cloudflare location sees the same counts: a daily request limit for visitors without an account
// (LIMITS.anon), and a daily budget all of them share, so visitors cannot crowd out people with an
// account on the shared model. Days are UTC days. The subject comes from `quotaSubject` only: the
// TradeGlot ID account ("acct:<user id>", its tier) when signed in; it has no limit here and never
// touches the visitors' budget, because its requests spend the account's assistant tokens (free-ai.mjs);
// they are only counted for the admin console. Else the address stored as a salted hash ("ip:…", tier anon). Everything is wiped when the day changes.
/** Free requests a day for a visitor without an account. */
export const LIMITS = { anon: 10 };
export const FREE_PER_DAY = LIMITS.anon;
/** What all visitors together may use a day, in units weighted by tokens (below): about 700 short questions or 10 programs. */
export const NEURON_BUDGET = 9000;
// Units per million tokens: a written token costs the model about seven times a read one.
const NEURONS_IN = 40909;
const NEURONS_OUT = 290909;
/** Charged up front for each request, settled to the real usage afterwards. */
const NEURONS_HOLD = 700;

export const utcDay = (now) => new Date(now).toISOString().slice(0, 10);
export const nextReset = (now) => `${utcDay(now + 86_400_000)}T00:00:00Z`;

export function neurons(usage) {
  const i = Number(usage?.prompt_tokens) || 0;
  const o = Number(usage?.completion_tokens) || 0;
  return Math.ceil((i * NEURONS_IN + o * NEURONS_OUT) / 1e6);
}

async function hash(text) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The TradeGlot ID session token from the request's cookies, or null. */
export function sessionToken(request) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === "tg_session") return part.slice(i + 1).trim() || null;
  }
  return null;
}

/**
 * Who a free request counts against: `{ id, tier }`. The one place that decides it: a live
 * TradeGlot ID session (resolved over the optional TRADEGLOT_ID service binding) counts against
 * the account with its tier; anything else against a salted, daily hash of the address.
 */
export async function quotaSubject(request, now = Date.now(), env = {}) {
  const token = sessionToken(request);
  if (token && env.TRADEGLOT_ID) {
    try {
      const s = await env.TRADEGLOT_ID.session(token);
      if (s?.userId) return { id: `acct:${s.userId}`, tier: s.tier || "free" };
    } catch {
      // the account service is down: fall back to the address so the tier keeps working
    }
  }
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  return { id: `ip:${await hash(`glot-free-ai:${utcDay(now)}:${ip}`)}`, tier: "anon" };
}

/** Requests a day; null for accounts, whose limit is their assistant tokens. */
const limitOf = (subject) => (subject.id.startsWith("acct:") ? null : LIMITS.anon);

/** The counting logic over a get/put/deleteAll storage (Durable Object storage, or a Map in tests). */
export class QuotaBook {
  constructor(storage, now = () => Date.now()) {
    this.storage = storage;
    this.now = now;
  }

  async day() {
    const day = utcDay(this.now());
    if ((await this.storage.get("day")) !== day) {
      await this.storage.deleteAll();
      await this.storage.put("day", day);
    }
    return day;
  }

  async state(subject) {
    await this.day();
    const key = `s:${subject.id}`;
    const used = (await this.storage.get(key)) ?? 0;
    const spent = (await this.storage.get("neurons")) ?? 0;
    return { key, used, spent, limit: limitOf(subject) };
  }

  view(used, spent, limit) {
    const siteOpen = limit === null || spent + NEURONS_HOLD <= NEURON_BUDGET;
    return {
      used,
      limit,
      left: limit === null ? null : siteOpen ? Math.max(0, limit - used) : 0,
      siteOpen,
      resetsAt: nextReset(this.now()),
    };
  }

  async peek(subject) {
    const { used, spent, limit } = await this.state(subject);
    return this.view(used, spent, limit);
  }

  /** Takes one request for `subject` ({ id, tier }), or says why not ("visitor" or "site"). */
  async take(subject) {
    const { key, used, spent, limit } = await this.state(subject);
    const v = this.view(used, spent, limit);
    if (!v.siteOpen) return { ok: false, reason: "site", ...v };
    if (limit !== null && used >= limit) return { ok: false, reason: "visitor", ...v };
    await this.storage.put(key, used + 1);
    const hold = limit === null ? 0 : NEURONS_HOLD;
    if (hold) await this.storage.put("neurons", spent + hold);
    const tierKey = `t:${subject.tier}`;
    await this.storage.put(tierKey, ((await this.storage.get(tierKey)) ?? 0) + 1);
    return { ok: true, ...this.view(used + 1, spent + hold, limit) };
  }

  /** For a visitor's request: replaces the up-front hold with what the request really cost (0 when it failed). */
  async settle(cost) {
    await this.day();
    const spent = (await this.storage.get("neurons")) ?? 0;
    await this.storage.put("neurons", Math.max(0, spent - NEURONS_HOLD + cost));
  }

  /** Admin view: today's site spend, requests per tier and the busiest subjects. */
  async stats(top = 20) {
    const day = await this.day();
    const entries = this.storage.list ? [...(await this.storage.list())] : [];
    const tiers = {};
    const subjects = [];
    for (const [k, v] of entries) {
      if (k.startsWith("t:")) tiers[k.slice(2)] = v;
      else if (k.startsWith("s:")) subjects.push({ id: k.slice(2), used: v });
    }
    subjects.sort((a, b) => b.used - a.used);
    return {
      day,
      resetsAt: nextReset(this.now()),
      neurons: (await this.storage.get("neurons")) ?? 0,
      budget: NEURON_BUDGET,
      limits: LIMITS,
      tiers,
      subjectCount: subjects.length,
      top: subjects.slice(0, top),
    };
  }

  /** Admin: gives one subject its full allowance again for today. */
  async reset(subjectId) {
    await this.day();
    await this.storage.delete(`s:${subjectId}`);
    return { ok: true };
  }
}

/** Counts per key in the current minute, in memory only: a restart forgets at most one minute. */
export class MinuteBook {
  constructor(now = () => Date.now()) {
    this.now = now;
    this.minute = 0;
    this.used = new Map();
  }

  /** True, and one counted, while `key` is under `limit` this minute. */
  take(key, limit) {
    const minute = Math.floor(this.now() / 60_000);
    if (minute !== this.minute) {
      this.minute = minute;
      this.used.clear();
    }
    const n = this.used.get(key) ?? 0;
    if (n >= limit) return false;
    this.used.set(key, n + 1);
    return true;
  }
}

/**
 * Durable Object: POST /peek, /take, /settle, /minute with JSON bodies. /admin/stats and /admin/reset are
 * for the admin console, which binds this class from its own Worker; the public preview Worker
 * never routes a request here except through quotaClient (peek, take, settle, minute).
 */
export class FreeQuota {
  constructor(ctx) {
    this.book = new QuotaBook(ctx.storage);
    this.minutes = new MinuteBook();
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const subject = { id: String(body.subject?.id), tier: String(body.subject?.tier) };
    let out;
    if (pathname === "/peek") out = await this.book.peek(subject);
    else if (pathname === "/take") out = await this.book.take(subject);
    else if (pathname === "/settle") out = await this.book.settle(Number(body.cost) || 0);
    else if (pathname === "/minute")
      out = { ok: this.minutes.take(String(body.key), Number(body.limit) || 0) };
    else if (pathname === "/admin/stats") out = await this.book.stats(Number(body.top) || 20);
    else if (pathname === "/admin/reset") out = await this.book.reset(String(body.subjectId ?? ""));
    else return new Response("not found", { status: 404 });
    return Response.json(out ?? {});
  }
}

/** Client for the single FreeQuota instance; null when the binding is missing. */
export function quotaClient(env) {
  if (!env.FREE_QUOTA) return null;
  const stub = env.FREE_QUOTA.get(env.FREE_QUOTA.idFromName("free-ai"));
  const call = async (path, body) => {
    const r = await stub.fetch(`https://quota${path}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return r.json();
  };
  return {
    peek: (subject) => call("/peek", { subject }),
    take: (subject) => call("/take", { subject }),
    minute: async (key, limit) => (await call("/minute", { key, limit })).ok,
    settle: (cost) => call("/settle", { cost }),
  };
}

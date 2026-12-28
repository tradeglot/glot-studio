// Checks for the preview Worker's routing without Cloudflare: fake bindings, plain Requests.
// Run: node deploy/preview/worker-test.mjs
import assert from "node:assert/strict";
import worker from "./worker.mjs";
import { freeInput } from "./free-ai.mjs";
import {
  FREE_PER_DAY,
  FreeQuota,
  LIMITS,
  MinuteBook,
  NEURON_BUDGET,
  QuotaBook,
  neurons,
  quotaSubject,
} from "./free-quota.mjs";

/** Durable Object storage stand-in. */
const memory = () => {
  const m = new Map();
  return {
    get: async (k) => m.get(k),
    put: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
    deleteAll: async () => m.clear(),
    list: async () => new Map(m),
  };
};
const quotaNs = () => {
  const obj = new FreeQuota({ storage: memory() });
  return {
    idFromName: (n) => n,
    get: () => ({ fetch: (u, init) => obj.fetch(new Request(u, init)) }),
  };
};

const ok = { limit: async () => ({ success: true }) };
const full = { limit: async () => ({ success: false }) };
const calls = [];
const said = (content) => ({
  choices: [{ finish_reason: "stop", message: { content } }],
  usage: { prompt_tokens: 100, completion_tokens: 10 },
});
const env = (over = {}) => ({
  GLOT_SERVICE: { fetch: async (r) => new Response(`service ${new URL(r.url).pathname}`) },
  ASSETS: { fetch: async () => new Response("asset") },
  FREE_QUOTA: quotaNs(),
  HUB: {
    studioAi: async (user, input) => {
      calls.push({ user, input });
      return { ok: true, usage: null, answer: { model: "m", ...said("hi") } };
    },
  },
  MCP_LIMIT: ok,
  FREE_AI_LIMIT: ok,
  ...over,
});
const post = (path, body) =>
  new Request(`https://studio.test${path}`, { method: "POST", body: JSON.stringify(body) });

// /api/mcp goes to the service Worker, and is refused when the visitor's limit is used up.
assert.equal(await (await worker.fetch(post("/api/mcp", {}), env())).text(), "service /api/mcp");
assert.equal((await worker.fetch(post("/api/mcp", {}), env({ MCP_LIMIT: full }))).status, 429);

// /api/ai/free: a visitor is answered by the hub, which is told there is no account.
const msg = { messages: [{ role: "user", content: "hello" }], tools: [{ type: "function" }] };
const r = await worker.fetch(post("/api/ai/free", msg), env());
assert.equal(r.status, 200);
assert.equal((await r.json()).choices[0].message.content, "hi");
assert.deepEqual(calls[0], {
  user: null,
  input: { messages: msg.messages, tools: msg.tools, locale: "en" },
});
assert.equal(
  (await worker.fetch(post("/api/ai/free", msg), env({ FREE_AI_LIMIT: full }))).status,
  429,
);
assert.equal((await worker.fetch(post("/api/ai/free", msg), env({ HUB: undefined }))).status, 503);
{
  // A hub that fails or cannot be reached: a plain error, and the visitors' budget gets its hold back.
  const failing = [
    async () => ({ ok: false, status: 502, error: "busy", usage: null }),
    async () => {
      throw new Error("no such method");
    },
  ];
  const e = env({ HUB: { studioAi: () => failing.shift()() } });
  for (let i = 0; i < 2; i++)
    assert.equal((await worker.fetch(post("/api/ai/free", msg), e)).status, 502);
  const stub = e.FREE_QUOTA.get("free-ai");
  const st = await (
    await stub.fetch("https://quota/admin/stats", { method: "POST", body: "{}" })
  ).json();
  assert.equal(st.neurons, 0);
}
const get = new Request("https://studio.test/api/ai/free");
assert.equal((await worker.fetch(get, env())).status, 405);

// Only messages and tools are taken from the request.
assert.equal(typeof freeInput({ messages: [] }), "string");
assert.equal(
  typeof freeInput({ messages: Array(81).fill({ role: "user", content: "x" }) }),
  "string",
);
assert.equal(
  freeInput({ messages: [{ role: "user", content: "x" }], model: "other" }).model,
  undefined,
);

// Other AI paths still go to the relay table; unknown ones are not found.
assert.equal((await worker.fetch(post("/api/ai/nope/x", {}), env())).status, 404);
// Hard daily cap per visitor, shown in every answer and at /api/ai/free/quota.
const qenv = env({ FREE_QUOTA: quotaNs() });
const ip = (a) => {
  const r = post("/api/ai/free", msg);
  const h = new Headers(r.headers);
  h.set("CF-Connecting-IP", a);
  return new Request(r, { headers: h });
};
let last;
for (let i = 0; i < FREE_PER_DAY; i++) {
  last = await worker.fetch(ip("1.1.1.1"), qenv);
  assert.equal(last.status, 200);
}
assert.equal((await last.json()).quota.left, 0);
assert.equal(last.headers.get("x-quota-remaining"), "0");
assert.equal(last.headers.get("x-quota-limit"), String(FREE_PER_DAY));
const refused = await worker.fetch(ip("1.1.1.1"), qenv);
assert.equal(refused.status, 429);
assert.match((await refused.json()).error.message, /used up/);
assert.equal((await worker.fetch(ip("2.2.2.2"), qenv)).status, 200);
const peek = new Request("https://studio.test/api/ai/free/quota", {
  headers: { "CF-Connecting-IP": "2.2.2.2" },
});
const q = (await (await worker.fetch(peek, qenv)).json()).quota;
assert.equal(q.left, FREE_PER_DAY - 1);
assert.match(q.resetsAt, /T00:00:00Z$/);

// Site-wide neuron budget, settled to real usage; a new UTC day clears everything.
let now = Date.UTC(2026, 11, 4, 23, 0);
const book = new QuotaBook(memory(), () => now);
assert.equal(neurons({ prompt_tokens: 1e6, completion_tokens: 0 }), 40909);
const anon = (id) => ({ id, tier: "anon" });
for (let i = 0; (await book.take(anon(`v${i}`))).ok; i++) await book.settle(1000);
const site = await book.take(anon("fresh"));
assert.equal(site.ok, false);
assert.equal(site.reason, "site");
assert.ok(NEURON_BUDGET >= 9 * 1000);
now += 2 * 3600_000;
assert.equal((await book.take(anon("fresh"))).ok, true);
assert.equal((await book.peek({ id: "acct:1", tier: "pro" })).limit, null);
{
  // An account neither needs nor touches the visitors' budget.
  const full = new QuotaBook(memory(), () => now);
  while ((await full.take(anon(`w${Math.random()}`))).ok);
  const spent = (await full.stats()).neurons;
  assert.equal((await full.take({ id: "acct:1", tier: "free" })).ok, true);
  assert.equal((await full.stats()).neurons, spent);
}
const subj = await quotaSubject(
  new Request("https://x", { headers: { "CF-Connecting-IP": "9.9.9.9" } }),
);
assert.match(subj.id, /^ip:[0-9a-f]{24}$/);
assert.equal(subj.tier, "anon");

// TradeGlot ID: a live session counts against the account and its tier; anything else, or the
// account service failing, falls back to the address.
const idEnv = {
  TRADEGLOT_ID: {
    session: async (token) => (token === "good" ? { userId: "u1", tier: "free" } : null),
    assistantUsage: async () => ({ limit: 40_000, left: 39_000, resetsAt: 0 }),
    fetch: async (r) =>
      Response.json({
        path: new URL(r.url).pathname,
        cookie: r.headers.get("cookie"),
        method: r.method,
      }),
  },
};
const withCookie = (cookie) =>
  new Request("https://x", { headers: { "CF-Connecting-IP": "9.9.9.9", cookie } });
assert.deepEqual(await quotaSubject(withCookie("a=1; tg_session=good"), Date.now(), idEnv), {
  id: "acct:u1",
  tier: "free",
});
assert.equal((await quotaSubject(withCookie("tg_session=bad"), Date.now(), idEnv)).tier, "anon");
assert.equal((await quotaSubject(withCookie("tg_session=good"), Date.now(), {})).tier, "anon");
const broken = {
  TRADEGLOT_ID: {
    session: async () => {
      throw new Error("down");
    },
  },
};
assert.equal((await quotaSubject(withCookie("tg_session=good"), Date.now(), broken)).tier, "anon");
const signedIn = env({ FREE_QUOTA: quotaNs(), ...idEnv });
const acctPeek = new Request("https://studio.test/api/ai/free/quota", {
  headers: { "CF-Connecting-IP": "1.1.1.1", cookie: "tg_session=good" },
});
assert.deepEqual((await (await worker.fetch(acctPeek, signedIn)).json()).quota, {
  unit: "tokens",
  limit: 40_000,
  left: 39_000,
  resetsAt: "1970-01-01T00:00:00.000Z",
  siteOpen: true,
});
{
  // An account spends its assistant tokens, checked and counted by the hub; both windows are shown.
  let left = 1000;
  const users = [];
  const usage = () => {
    const w = { used: 1000 - left, limit: 1000, left, resetsAt: 0 };
    return { ...w, session: w, week: { ...w, limit: 5000, left: 4000 + left } };
  };
  const id = {
    ...idEnv.TRADEGLOT_ID,
    assistantUsage: async () => usage(),
    convertLimit: async () => 2,
  };
  const HUB = {
    studioAi: async (user) => {
      users.push(user);
      if (left <= 0)
        return { ok: false, status: 429, error: "allowance is used up", usage: usage() };
      left = Math.max(0, left - 750);
      return { ok: true, usage: usage(), answer: said("hi") };
    },
  };
  const e = env({ TRADEGLOT_ID: id, HUB, CONVERT_LIMIT: full });
  const ask = () => {
    const r = post("/api/ai/free", msg);
    r.headers.set("cookie", "tg_session=good");
    return worker.fetch(r, e);
  };
  const first = await ask();
  assert.equal(first.status, 200);
  const shown = (await first.json()).quota;
  assert.deepEqual([shown.left, shown.session.used, shown.week.left], [250, 750, 4250]);
  assert.equal((await ask()).status, 200);
  const over = await ask();
  assert.equal(over.status, 429);
  const refusedBody = await over.json();
  assert.match(refusedBody.error.message, /allowance is used up/);
  assert.equal(refusedBody.quota.left, 0);
  assert.deepEqual(users, ["u1", "u1", "u1"]);
  // TradeGlot ID cannot say what is left: the request counts as a visitor's, never as unlimited.
  id.assistantUsage = async () => {
    throw new Error("down");
  };
  left = 1000;
  const visitorQuota = (await (await ask()).json()).quota;
  assert.equal(users.at(-1), null);
  assert.deepEqual([visitorQuota.unit, visitorQuota.limit], [undefined, FREE_PER_DAY]);

  // Conversions follow the account's plan; without an account, the limit per address.
  const convert = (cookie) => {
    const r = post("/api/engine", {});
    r.headers.set("cookie", cookie);
    return worker.fetch(r, e);
  };
  assert.equal((await convert("tg_session=good")).status, 200);
  assert.equal((await convert("tg_session=good")).status, 200);
  assert.equal((await convert("tg_session=good")).status, 429);
  assert.equal((await convert("a=1")).status, 429); // CONVERT_LIMIT is full here
  let t = 0;
  const minutes = new MinuteBook(() => t);
  assert.deepEqual([minutes.take("a", 1), minutes.take("a", 1)], [true, false]);
  t = 60_000;
  assert.equal(minutes.take("a", 1), true);
}

// /api/me and sign-out go to TradeGlot ID with the cookie; without the binding accounts are off.
const meReq = new Request("https://studio.test/api/me", { headers: { cookie: "tg_session=good" } });
assert.deepEqual(await (await worker.fetch(meReq, env(idEnv))).json(), {
  path: "/me",
  cookie: "tg_session=good",
  method: "GET",
  aiLimits: LIMITS,
  countryHint: null,
});
// The country hint comes from the visitor's request (Cloudflare), never from the binding call.
const meVn = new Request("https://studio.test/api/me");
Object.defineProperty(meVn, "cf", { value: { country: "VN" } });
assert.equal((await (await worker.fetch(meVn, env(idEnv))).json()).countryHint, "VN");
assert.deepEqual(
  await (await worker.fetch(new Request("https://studio.test/api/me"), env())).json(),
  {
    user: null,
    providers: [],
    signInOrigin: null,
    aiLimits: LIMITS,
    countryHint: null,
  },
);
const out = await worker.fetch(post("/api/auth/sign-out", {}), env(idEnv));
assert.equal((await out.json()).path, "/auth/sign-out");
assert.equal(
  (await worker.fetch(new Request("https://studio.test/api/auth/sign-out"), env(idEnv))).status,
  405,
);
console.log("preview worker: ok");

// Admin stats and reset, reached only through the Durable Object binding.
{
  let t = Date.UTC(2026, 11, 5, 1, 0);
  const b = new QuotaBook(memory(), () => t);
  await b.take({ id: "acct:a", tier: "free" });
  await b.take({ id: "acct:a", tier: "free" });
  await b.take({ id: "ip:x", tier: "anon" });
  const st = await b.stats();
  assert.equal(st.subjectCount, 2);
  assert.deepEqual(st.top[0], { id: "acct:a", used: 2 });
  assert.deepEqual(st.tiers, { free: 2, anon: 1 });
  await b.reset("acct:a");
  assert.equal((await b.peek({ id: "acct:a", tier: "free" })).used, 0);
}

// Account API pass-through: paths, methods and body reach TradeGlot ID; unknown paths do not.
{
  const seen = [];
  const queries = [];
  const idw = {
    TRADEGLOT_ID: {
      fetch: async (r) => {
        const { pathname, search } = new URL(r.url);
        seen.push([r.method, pathname, await r.text()]);
        queries.push(search);
        return Response.json({ ok: true });
      },
      apiToken: async (t) =>
        t.endsWith("good-token-123456789") ? { userId: "u9", scopes: ["code"] } : null,
    },
  };
  const e = env(idw);
  const put = new Request("https://studio.test/api/account/projects/abc123", {
    method: "PUT",
    headers: { origin: "https://studio-preview.tradeglot.com", "content-type": "application/json" },
    body: '{"files":{}}',
  });
  assert.equal((await worker.fetch(put, e)).status, 200);
  assert.deepEqual(seen.at(-1), ["PUT", "/account/projects/abc123", '{"files":{}}']);
  const pk = new Request("https://studio.test/api/auth/passkey/options", { method: "POST" });
  await worker.fetch(pk, e);
  assert.equal(seen.at(-1)[1], "/auth/passkey/options");
  assert.equal(
    (await worker.fetch(new Request("https://studio.test/api/auth/passkey/options"), e)).status,
    405,
  );
  const fin = new Request("https://studio.test/api/auth/desktop/finish", { method: "POST" });
  await worker.fetch(fin, e);
  assert.equal(seen.at(-1)[1], "/auth/desktop/finish");
  // The service worker's counts after an empty push, with the session cookie.
  const hint = new Request("https://studio.test/api/account/inbox-hint", {
    headers: { cookie: "tg_session=good" },
  });
  assert.equal((await worker.fetch(hint, e)).status, 200);
  assert.deepEqual(seen.at(-1), ["GET", "/account/inbox-hint", ""]);
  // Partner strategies for the session form through the hub bridge.
  await worker.fetch(post("/api/account/hub/acme_list_strategies", { arguments: {} }), e);
  assert.deepEqual(seen.at(-1), ["POST", "/account/hub/acme_list_strategies", '{"arguments":{}}']);
  // The script library: paths and the search query go along, other paths do not.
  const lib = (path, init) => worker.fetch(new Request(`https://studio.test${path}`, init), e);
  await lib("/api/scripts?q=ema&page=2");
  assert.deepEqual(seen.at(-1), ["GET", "/scripts", ""]);
  assert.equal(queries.at(-1), "?q=ema&page=2");
  await lib("/api/scripts/ann/ema-cross/source?fork=1");
  assert.equal(seen.at(-1)[1], "/scripts/ann/ema-cross/source");
  assert.equal(queries.at(-1), "?fork=1");
  await lib("/api/scripts/i/abc12345/invites/all", { method: "DELETE" });
  assert.deepEqual(seen.at(-1).slice(0, 2), ["DELETE", "/scripts/i/abc12345/invites/all"]);
  assert.equal((await lib("/api/scripts", { method: "PATCH" })).status, 405);
  await worker.fetch(new Request("https://studio.test/api/push/public-key"), e);
  assert.equal(seen.at(-1)[1], "/push/public-key");
  const pkPost = new Request("https://studio.test/api/push/public-key", { method: "POST" });
  assert.equal((await worker.fetch(pkPost, e)).status, 405);
  const { apiTokenKey } = await import("./account.mjs");
  const mcp = (auth) =>
    new Request("https://studio.test/api/mcp", { headers: { authorization: auth } });
  assert.equal(await apiTokenKey(mcp("Bearer tgk_good-token-123456789"), idw), "acct:u9");
  assert.equal(await apiTokenKey(mcp("Bearer tgk_bad-token-1234567890"), idw), null);
}
console.log("account and admin quota checks: ok");

// /api/check/evaluate: signed in only, service key server-side, person named, idea/source not sent.
{
  const { evaluate, evaluationInput } = await import("./evaluate.mjs");
  const id = (key = "pk_test") => ({
    session: async (t) => (t === "good" ? { userId: "u1", tier: "free" } : null),
    serviceKey: async (n) => (n === "ACME_SERVICE_KEY" ? key : ""),
  });
  const partner = {
    PARTNER_EVALUATE_URL: "https://acme.test/evaluate",
    PARTNER_KEY_NAME: "ACME_SERVICE_KEY",
  };
  const env = (key) => ({ TRADEGLOT_ID: id(key), ...partner });
  const req = (body, cookie = "tg_session=good") =>
    new Request("https://studio.test/api/check/evaluate", {
      method: "POST",
      headers: { cookie },
      body: JSON.stringify(body),
    });
  const sent = [];
  const upstream = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return Response.json({ verdict: "needs_work", model_id: "m" });
  };
  const body = {
    report: { schema: "glot-report/1.0" },
    idea_text: "x",
    glot_source: "y",
    lang: "vi",
  };
  assert.equal((await evaluate(req(body), { TRADEGLOT_ID: id() }, upstream)).status, 503);
  assert.equal((await evaluate(req(body, ""), env(), upstream)).status, 401);
  assert.equal((await evaluate(req(body), env(""), upstream)).status, 503);
  assert.equal((await evaluate(req({}), env(), upstream)).status, 400);
  const res = await evaluate(req(body), env(), upstream);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).verdict, "needs_work");
  assert.equal(sent[0].url, "https://acme.test/evaluate");
  assert.equal(sent[0].headers["x-api-key"], "pk_test");
  assert.equal(sent[0].headers["x-tradeglot-user"], "tg:u1");
  assert.deepEqual(Object.keys(sent[0].body).sort(), ["lang", "report"]);
  assert.equal(evaluationInput({ report: 1 }), null);
  console.log("evaluate ok");
}

// /api/config: the partner only when both settings are present and the id is well formed.
{
  const { config } = await import("./config.mjs");
  const read = async (env) => (await config(env).json()).partner;
  assert.equal(await read({}), null);
  assert.equal(await read({ PARTNER_ID: "Bad Id", PARTNER_NAME: "X" }), null);
  assert.deepEqual(await read({ PARTNER_ID: "acme", PARTNER_NAME: " Acme " }), {
    id: "acme",
    name: "Acme",
  });
  console.log("config ok");
}

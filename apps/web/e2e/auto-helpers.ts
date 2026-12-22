// Shared steps for the Automation and push alert specs: TradeGlot ID mocked with page.route (the
// automation switch, sessions with made-up journal lines, limits, connected apps, alerts, push subscribe and the
// push public key), and the Automation section opened in the Trader role. No live host is asked.
import { expect, type Page, type Route } from "@playwright/test";
import { home } from "./paper-helpers";

export const section = (page: Page) => page.locator(".trader-section.auto-section");
export const row = (page: Page, id: string) => section(page).locator(`li[data-session="${id}"]`);
export const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });

export interface Opts {
  stopped?: boolean;
  mandates?: unknown[];
  /** Outside apps connected to the account. */
  apps?: unknown[];
  /** No bots at all. */
  none?: boolean;
  start?: [number, Record<string, unknown>];
  pushKey?: boolean;
  /** More sessions after the two made-up ones. */
  sessions?: Record<string, unknown>[];
}

export interface Calls {
  posts: { path: string; body: unknown }[];
  deletes: { path: string; body: unknown }[];
}

/** Limits of the self-running bot `pss_a`; `days` from now until they end. */
export const limits = (days: number, over: Record<string, unknown> = {}) => ({
  id: "m1",
  decider: "bot:Gold cross",
  symbols: ["XAUUSD"],
  maxRiskPct: 0.5,
  maxOpen: 2,
  dailyLossPct: 2,
  pauseDrawdownPct: 6,
  endsAt: Date.now() + days * 86_400_000,
  ...over,
});

const SESSIONS = [
  {
    id: "pss_a",
    kind: "glot",
    name: "Gold cross",
    symbol: "XAUUSD",
    timeframe: "M15",
    level: "A3",
    mandateId: "m1",
    state: "running",
    config: {
      riskPct: 0.5,
      maxPositions: 2,
      stopPct: 1,
      rule: { type: "ma_cross", fast: 9, slow: 21 },
    },
    lastError: null,
    createdAt: 2,
  },
  {
    id: "pss_b",
    kind: "glot",
    name: "EMA bot",
    symbol: "EURUSD",
    timeframe: "H1",
    level: "A2",
    mandateId: null,
    state: "paused",
    config: { riskPct: 1, maxPositions: 1, stopPct: 0.5, source: "strategy x" },
    lastError: "The price feed has no closed bars for this symbol.",
    createdAt: 1,
  },
];
// Made-up journal lines; not market data.
const JOURNAL = [
  {
    id: 3,
    at: Date.UTC(2026, 11, 18, 9, 31, 8),
    kind: "close",
    source: "bot",
    symbol: "XAUUSD",
    text: "Paper close (target): BUY 0.02 XAUUSD @ 4109.8, P/L 21.30",
    ref: "pss_a",
  },
  {
    id: 2,
    at: Date.UTC(2026, 11, 18, 9, 12, 44),
    kind: "fill",
    source: "bot",
    symbol: "XAUUSD",
    text: "Paper fill: BUY 0.02 XAUUSD @ 4100 (reference price), stop 4059 (ma cross up)",
    ref: "pss_a",
  },
  {
    id: 1,
    at: Date.UTC(2026, 11, 18, 8, 58, 2),
    kind: "blocked",
    source: "bot",
    symbol: "XAUUSD",
    text: "Blocked: SELL XAUUSD (ma cross down). Max open reached.",
    ref: "pss_a",
  },
];

export async function mockId(page: Page, o: Opts = {}): Promise<Calls> {
  const calls: Calls = { posts: [], deletes: [] };
  const sessions = [
    ...(o.none ? [] : structuredClone(SESSIONS)),
    ...(o.sessions ?? []),
  ] as typeof SESSIONS;
  let active = o.mandates ?? [limits(6)];
  let apps = o.apps ?? [];
  await page.route("**/api/account/**", (r) => json(r, { error: "not_found" }, 404));
  await page.route("**/api/me", (r) =>
    json(r, {
      user: {
        id: "u1",
        email: "ada@example.com",
        displayName: "Ada",
        avatarUrl: null,
        tier: "free",
      },
      providers: ["github"],
      signInOrigin: "https://id.tradeglot.com",
    }),
  );
  await page.route("**/api/account/automation", (r) =>
    json(
      r,
      o.stopped
        ? { stopped: true, since: Date.UTC(2026, 11, 18, 8, 0), reason: "Feed review" }
        : { stopped: false, since: null, reason: null },
    ),
  );
  await page.route("**/api/account/mandates**", (r) => {
    if (r.request().method() === "DELETE") {
      const path = new URL(r.request().url()).pathname.replace("/api/", "");
      calls.deletes.push({ path, body: null });
      active = active.filter((m) => !path.endsWith((m as { id: string }).id));
    }
    return json(r, { active, past: [] });
  });
  await page.route("**/api/account/apps**", (r) => {
    if (r.request().method() === "DELETE") {
      const path = new URL(r.request().url()).pathname.replace("/api/", "");
      calls.deletes.push({ path, body: null });
      apps = apps.filter((a) => !path.endsWith((a as { id: string }).id));
    }
    return json(r, { apps });
  });
  await page.route("**/api/account/paper/sessions**", (r) => {
    const req = r.request();
    const path = new URL(req.url()).pathname.replace("/api/", "");
    if (req.method() === "POST") {
      calls.posts.push({ path, body: req.postDataJSON() });
      if (path === "account/paper/sessions") {
        const [status, body] = o.start ?? [
          201,
          { session: { ...SESSIONS[0], id: "pss_new", name: "New" } },
        ];
        return json(r, body, status);
      }
      const [, , , id, action] = path.split("/");
      const s = sessions.find((x) => x.id === id)!;
      s.state = action === "pause" ? "paused" : action === "stop" ? "stopped" : "running";
      if (action === "renew") active = [limits(7)];
      return json(r, { session: s });
    }
    if (path === "account/paper/sessions") return json(r, { sessions, maxRunning: 5 });
    return json(r, {
      session: sessions.find((s) => path.endsWith(s.id)),
      journal: path.endsWith("pss_a") ? JOURNAL : [],
    });
  });
  await page.route("**/api/account/alerts**", (r) => {
    const req = r.request();
    const path = new URL(req.url()).pathname.replace("/api/", "");
    if (req.method() === "POST") {
      calls.posts.push({ path, body: req.postDataJSON() });
      return json(r, { alert: { id: "srv_1" } }, 201);
    }
    if (req.method() === "DELETE") calls.deletes.push({ path, body: null });
    return json(r, { ok: true, alerts: [], push: { ready: true, browsers: 0 } });
  });
  await page.route("**/api/account/push/subscribe", (r) => {
    const req = r.request();
    (req.method() === "POST" ? calls.posts : calls.deletes).push({
      path: "push",
      body: req.postDataJSON(),
    });
    return json(r, { ok: true });
  });
  await page.route("**/api/push/public-key", (r) =>
    o.pushKey === false
      ? json(r, { error: "push_off" }, 404)
      : json(r, { publicKey: "BAEC" + "A".repeat(83) }),
  );
  return calls;
}

export async function openAuto(page: Page, o: Opts = {}): Promise<Calls> {
  const calls = await mockId(page, o);
  await gotoAuto(page);
  return calls;
}

/** Opens the Automation section in the Trader role (routes already mocked). */
export async function gotoAuto(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator('.trader-rail-item[data-section="auto"]').click();
  await expect(page).toHaveURL(/#trade\/auto$/);
  await expect(section(page).locator(".auto-bots-card, .auto-quick").first()).toBeAttached();
}

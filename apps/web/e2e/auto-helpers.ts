// Shared steps for the Automation and push alert specs: TradeGlot ID mocked with page.route (the
// automation switch, sessions with made-up journal lines, mandates, alerts, push subscribe and the
// push public key), and the Automation section opened in the Trader role. No live host is asked.
import { expect, type Page, type Route } from "@playwright/test";
import { home } from "./paper-helpers";

export const section = (page: Page) => page.locator(".trader-section.auto-section");
export const row = (page: Page, id: string) => section(page).locator(`tr[data-session="${id}"]`);
export const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });

export interface Opts {
  stopped?: boolean;
  mandates?: unknown[];
  start?: [number, Record<string, unknown>];
  pushKey?: boolean;
  /** More sessions after the two made-up ones. */
  sessions?: Record<string, unknown>[];
}

export interface Calls {
  posts: { path: string; body: unknown }[];
  deletes: { path: string; body: unknown }[];
}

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
  const sessions = [...structuredClone(SESSIONS), ...(o.sessions ?? [])] as typeof SESSIONS;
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
  await page.route("**/api/account/mandates", (r) =>
    json(r, { active: o.mandates ?? [], past: [] }),
  );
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
      s.state = action === "pause" ? "paused" : action === "resume" ? "running" : "stopped";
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
  await expect(row(page, "pss_a")).toBeVisible();
}

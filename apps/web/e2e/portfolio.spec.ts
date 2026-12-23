// Portfolio section (C18–C20): overview tiles, curve, accounts and P/L calendar; orders with the summary, cancel
// all pending, history CSV and hold to close all; the journal and the money rules editor; and the
// paper account synced with TradeGlot ID when signed in (mocked `/api/account/*`). Mocked feed
// only; nothing is sent to a venue.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Request } from "@playwright/test";
import { MARKET, field, hold, home, openTrader, placeOrder, ticket } from "./paper-helpers";

const section = (page: Page) => page.locator(".trader-section.pf-section");
const tab = (page: Page, id: string) => section(page).locator(`.pf-tab[data-tab=${id}]`);
const toPortfolio = (page: Page) =>
  page.locator('.trader-rail-item[data-section="portfolio"]').click();

test("signed out: overview, orders and journal of the paper account, kept in this browser", async ({
  page,
}) => {
  await openTrader(page);
  await placeOrder(page);
  await toPortfolio(page);
  await expect(page).toHaveURL(/#trade\/portfolio$/);
  await expect(section(page).locator(".pf-sync")).toHaveText(
    "Kept in this browser only. Sign in to keep it on every device.",
  );
  await expect(section(page).locator(".pf-tile")).toHaveCount(4);
  await expect(section(page).locator("[data-tile=total] .pf-tile-value")).toHaveText(
    /^\d{1,2},\d{3}\.\d{2}$/,
  );
  await expect(section(page).locator("[data-tile=total] .pf-tile-note")).toContainText(
    "real read-only 0.00",
  );
  await expect(section(page).locator("[data-tile=drawdown] .pf-tile-note")).toHaveText(
    "pause limit 8%",
  );
  await expect(section(page).locator(".pf-curve-svg")).toBeVisible();
  await section(page).locator(".pf-curve .pf-span[data-span='7']").click();
  await expect(section(page).locator(".pf-curve .pf-card-title")).toHaveText("Equity, 7 days");
  await expect(section(page).locator(".pf-decider")).toHaveCount(3);
  await expect(section(page).locator(".pf-accounts tbody tr")).toHaveCount(1);
  await expect(section(page).locator(".pf-type[data-type=paper]")).toHaveText("Paper");
  await expect(section(page).locator(".pf-open tbody tr")).toHaveCount(1);
  await expect(section(page).locator(".pf-risk")).toHaveText(
    "Paper results. Past results do not promise future ones. Trading is risky.",
  );

  // Orders: summary, close all with a 1 s hold, then today's history and its CSV.
  await tab(page, "orders").click();
  await expect(page).toHaveURL(/#trade\/portfolio\/orders$/);
  await expect(section(page).locator(".pf-orders-open .pf-card-title")).toHaveText("Open (1)");
  await expect(section(page).locator("[data-row=count] dd")).toHaveText("1 orders");
  await expect(section(page).locator("[data-row=risk] dd")).toHaveText(/^\d\.\d{2}% \/ 3\.0%$/);
  await expect(section(page).locator(".pf-cancel-all")).toBeDisabled();
  await hold(page, ".pf-close-all", 1200);
  await expect(section(page).locator(".pf-orders-open .pf-card-title")).toHaveText("Open (0)");
  await expect(section(page).locator(".pf-orders-history tbody tr")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await section(page).locator(".pf-orders-history .pf-export").click();
  const csv = await (await download).createReadStream();
  const text = await new Promise<string>((done) => {
    let s = "";
    csv.on("data", (c) => (s += c));
    csv.on("end", () => done(s));
  });
  expect(text.split("\r\n")[0]).toBe("time,symbol,side,lots,entry,exit,pnl,source,ref");
  expect(text.split("\r\n")[1]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z,BTCUSDT,BUY,0\.10,/);

  // P/L calendar: today's cell carries the closed trade; the next month is not offered.
  await tab(page, "overview").click();
  const today = section(page).locator('.pf-cal-cell[aria-current="date"]');
  await expect(today).toHaveAttribute("title", "1 closed trades");
  await expect(today.locator(".pf-cal-value")).toHaveText(/^([+\u2212]?[\d,]+\.\d{2})$/);
  await expect(section(page).locator(".pf-cal-step").nth(1)).toBeDisabled();
  await expect(section(page).locator(".pf-cal-sum").nth(2).locator("dd")).toHaveText("1");
  await section(page).locator(".pf-cal-step").nth(0).click();
  await expect(section(page).locator(".pf-cal-sum").nth(2).locator("dd")).toHaveText("0");

  // Journal: the fill and the close, newest first; nothing to edit or delete.
  await tab(page, "journal").click();
  const rows = section(page).locator(".pf-journal-table tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-kind", "close");
  await expect(rows.nth(1).locator(".pf-result")).toHaveText("Filled");
  await expect(section(page).locator(".pf-journal-table button")).toHaveCount(0);
});

test("signed out: money rules save in this browser and the ticket's gate uses them", async ({
  page,
}) => {
  await openTrader(page);
  await toPortfolio(page);
  await tab(page, "journal").click();
  await expect(page).toHaveURL(/#trade\/portfolio\/journal$/);
  const rule = (k: string) => section(page).locator(`.pf-rule[data-rule=${k}]`);
  await expect(rule("maxOpen").locator("output")).toHaveText("3");
  await expect(section(page).locator(".pf-rules-save")).toBeDisabled();
  await rule("maxOpen").getByRole("button", { name: "Lower Max open orders" }).click();
  await rule("maxOpen").getByRole("button", { name: "Lower Max open orders" }).click();
  await expect(rule("maxOpen").locator("output")).toHaveText("1");
  await section(page).locator(".pf-rules-save").click();
  await expect(page.locator(".toast").last()).toHaveText("Money rules saved in this browser");
  await expect(section(page).locator(".pf-rules .pf-note").last()).toHaveText(
    "Sign in to keep your rules on every device.",
  );

  // With one open order allowed, a second one is refused and journaled as blocked.
  await page.locator('.trader-rail-item[data-section="market"]').click();
  await placeOrder(page);
  await field(page, "lots").fill("0.10");
  await expect(ticket(page).locator(".gate-line[data-key=openCount]")).toHaveAttribute(
    "data-ok",
    "false",
  );
  await field(page, "lots").press("Enter");
  await expect(page.locator(".toast").last()).toHaveText("Already 1 open orders");
  await toPortfolio(page);
  const blocked = section(page).locator(".pf-journal-table tr[data-kind=blocked] .pf-result");
  await expect(blocked).toHaveText("Blocked: too many open orders");
});

interface IdMock {
  puts: Record<string, unknown>[];
  journal: Record<string, unknown>[];
  rules: Record<string, unknown>[];
}

/** Signed in as Ada with TradeGlot ID's paper and money-rules routes mocked. */
async function signedIn(page: Page, remote: unknown = null): Promise<IdMock> {
  const mock: IdMock = { puts: [], journal: [], rules: [] };
  let updatedAt: number | null = remote ? 7 : null;
  let state = remote;
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: {
        user: {
          id: "u1",
          email: "ada@example.com",
          displayName: "Ada",
          avatarUrl: null,
          tier: "free",
        },
        providers: ["github"],
        signInOrigin: "https://id.tradeglot.com",
      },
    }),
  );
  await page.route("https://id.tradeglot.com/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/account/connections", (r) =>
    r.fulfill({ json: { venues: [{ venue: "binance", name: "Binance", connected: true }] } }),
  );
  const rules = {
    maxRiskPct: 1,
    requireStop: true,
    maxLots: 1,
    dailyLossPct: 3,
    maxOpen: 3,
    pauseDrawdownPct: 8,
  };
  await page.route(
    "**/api/account/money-rules",
    (r: { request(): Request; fulfill(o: object): Promise<void> }) => {
      const req = r.request();
      if (req.method() === "PUT") {
        const body = req.postDataJSON() as Record<string, unknown>;
        mock.rules.push(body);
        return r.fulfill({ json: { rules: body, pending: null, pendingAt: null } });
      }
      return r.fulfill({ json: { rules, pending: null, pendingAt: null } });
    },
  );
  await page.route("**/api/account/paper", (r) => {
    const req = r.request();
    if (req.method() === "PUT") {
      const body = req.postDataJSON() as { state: unknown; baseUpdatedAt: number | null };
      mock.puts.push(body as Record<string, unknown>);
      if (body.baseUpdatedAt !== updatedAt)
        return r.fulfill({ status: 409, json: { error: "stale", updatedAt, state } });
      state = body.state;
      updatedAt = (updatedAt ?? 100) + 1;
      return r.fulfill({ json: { updatedAt } });
    }
    return r.fulfill({ json: { state, updatedAt } });
  });
  await page.route("**/api/account/paper/journal**", (r) => {
    const req = r.request();
    if (req.method() === "POST") {
      mock.journal.push(...(req.postDataJSON() as { entries: Record<string, unknown>[] }).entries);
      return r.fulfill({ json: { added: 1 } });
    }
    const entries = [
      {
        id: 90,
        at: Date.now() - 60_000,
        kind: "fill",
        source: "acme",
        symbol: "XAUUSD",
        text: "Paper fill: Buy 0.02 XAUUSD @ 4109.8",
        ref: 4,
      },
    ];
    return r.fulfill({ json: { entries, next: null } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  return mock;
}

test("signed in: changes go to TradeGlot ID, the journal is appended, loosening waits for a passkey", async ({
  page,
}) => {
  const mock = await signedIn(page);
  await expect.poll(() => mock.puts.length).toBeGreaterThan(0);
  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  await expect(ticket(page).locator(".ticket-side-price").first()).toHaveText(/\d/, {
    timeout: 15_000,
  });
  await placeOrder(page);
  await expect.poll(() => mock.journal.map((e) => e.kind), { timeout: 10_000 }).toContain("fill");
  const fill = mock.journal.find((e) => e.kind === "fill")!;
  expect(Object.keys(fill).sort()).toEqual(["at", "kind", "ref", "source", "symbol", "text"]);
  await expect
    .poll(() => (mock.puts.at(-1)?.state as { positions: unknown[] }).positions.length)
    .toBe(1);

  await toPortfolio(page);
  await expect(section(page).locator(".pf-sync")).toHaveText(
    /^Synced with TradeGlot ID at \d\d:\d\d UTC$/,
  );
  await expect(section(page).locator(".pf-accounts tbody tr")).toHaveCount(2);
  await expect(section(page).locator(".pf-type[data-type=real]")).toHaveText("Real · read only");

  // The journal shows the entries ID keeps from other devices too.
  await tab(page, "journal").click();
  await expect(section(page).locator(".pf-journal-table tr[data-kind=fill]")).toHaveCount(2);
  await expect(section(page).locator(".pf-rules .pf-note").last()).toHaveText(
    "Kept in TradeGlot ID for every device.",
  );
  const rule = (k: string) => section(page).locator(`.pf-rule[data-rule=${k}]`);
  // Loosening alone: refused with the passkey note, nothing sent.
  await rule("maxRiskPct").getByRole("button", { name: "Raise Risk per order" }).click();
  await section(page).locator(".pf-rules-save").click();
  await expect(section(page).locator(".pf-rules-note")).toContainText(
    "Not changed: Risk per order. Loosening a rule needs a passkey and starts after 24 hours",
  );
  await expect(rule("maxRiskPct").locator("output")).toHaveText("1.00%");
  expect(mock.rules).toEqual([]);
  // Tightening applies at once through ID.
  await rule("dailyLossPct").getByRole("button", { name: "Lower Daily loss limit" }).click();
  await section(page).locator(".pf-rules-save").click();
  await expect(page.locator(".toast").last()).toHaveText("Money rules saved in TradeGlot ID");
  expect(mock.rules.at(-1)).toMatchObject({ dailyLossPct: 2.5, maxRiskPct: 1 });
  await expect(rule("dailyLossPct").locator("output")).toHaveText("2.5%");
});

test("signed in: the account saved on another device is taken", async ({ page }) => {
  const now = Date.now();
  const remote = {
    version: 1,
    balance: 10_050,
    positions: [
      {
        id: 3,
        symbol: "BTCUSDT",
        side: "BUY",
        lots: 0.1,
        entry: 95,
        sl: 80,
        tp: 120,
        source: "me",
        openedAt: now - 60_000,
        basis: "reference",
      },
    ],
    pending: [],
    history: [],
    journal: [],
    rules: {
      maxRiskPct: 1,
      requireStop: true,
      maxLots: 1,
      dailyLossPct: 3,
      maxOpen: 3,
      pauseDrawdownPct: 8,
    },
    seq: 4,
    day: null,
  };
  await signedIn(page, remote);
  await toPortfolio(page);
  await tab(page, "orders").click();
  await expect(section(page).locator(".pf-orders-open .pf-card-title")).toHaveText("Open (1)", {
    timeout: 10_000,
  });
  await expect(page.locator(".account-chip")).toContainText("10,0");
});

for (const theme of ["dark", "light"] as const) {
  test(`portfolio tabs have no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.addInitScript((th) => localStorage.setItem("glot-studio.theme", th), theme);
    await openTrader(page);
    await placeOrder(page);
    for (const id of ["overview", "orders", "journal"]) {
      await toPortfolio(page);
      await tab(page, id).click();
      const result = await new AxeBuilder({ page })
        .include(".trader-section.pf-section")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations.map(
          (v) => `${id} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
      ).toEqual([]);
    }
  });
}

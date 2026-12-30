// MT5 · GlotLink in the Account section: make a terminal key (shown once, preset download), see the
// linked terminal's balance and positions read only, remove it. TradeGlot ID is mocked.
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { hold, home } from "./paper-helpers";

const KEY = `tgl_${"k".repeat(43)}`;
const linked = {
  id: "t1",
  name: "Home Mac",
  level: "A0",
  status: "online",
  mode: "demo",
  createdAt: 1,
  lastSeenAt: Date.UTC(2026, 11, 22),
  account: {
    loginTail: "4821",
    server: "Example-Demo",
    company: "Example Ltd",
    currency: "USD",
    mode: "demo",
    balance: "10000.00",
    equity: "10025.50",
    margin: "41.16",
    freeMargin: "9984.34",
    profit: "25.50",
  },
  positions: [
    {
      ticket: "1",
      symbol: "XAUUSD",
      side: "buy",
      volume: "0.10",
      openPrice: "4116.40",
      price: "4118.95",
      stop: "4100.00",
      target: null,
      profit: "25.50",
    },
  ],
  positionsTotal: 1,
};

async function open(page: Page, start: unknown[]) {
  const mock = { terminals: start, posts: [] as unknown[], deletes: 0 };
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: {
        user: {
          id: "u1",
          email: "a@example.com",
          displayName: "Ada",
          avatarUrl: null,
          tier: "free",
        },
        providers: ["github"],
        signInOrigin: "https://id.tradeglot.com",
      },
    }),
  );
  await page.route("**/api/account/terminals", (r) => {
    if (r.request().method() !== "POST")
      return r.fulfill({ json: { terminals: mock.terminals, max: 5 } });
    mock.posts.push(r.request().postDataJSON());
    mock.terminals = [{ ...linked, status: "waiting", account: null, positions: [] }];
    return r.fulfill({
      status: 201,
      json: { id: "t1", key: KEY, serverUrl: "https://mcp.tradeglot.com" },
    });
  });
  await page.route("**/api/account/terminals/t1", (r) => {
    mock.deletes++;
    mock.terminals = [];
    return r.fulfill({ json: { ok: true } });
  });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator('.trader-rail-item[data-section="account"]').click();
  await expect(page.locator(".ac-id-line")).toContainText("Ada");
  return mock;
}

const axe = async (page: Page, scope: string) => {
  const r = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
};

test("creates a terminal key once, with a preset for the EA", async ({ page }) => {
  const mock = await open(page, []);
  await page.locator('tr[data-conn="mt5"] button').click();
  const panel = page.locator(".ac-venue");
  await expect(panel).toContainText("never asks for your MT5 password");
  await expect(panel.locator("input[type=password]")).toHaveCount(0);
  await axe(page, ".ac-venue");
  await panel.locator("#ac-terminal-name").fill("Home Mac");
  await panel.locator(".ac-mt5-make").click();
  await expect(panel.locator("[data-terminal-key]")).toHaveText(KEY);
  expect(mock.posts).toEqual([{ name: "Home Mac" }]);
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Download GlotLink preset" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("GlotLink.set");
  expect(readFileSync(await file.path(), "utf8")).toContain(`InpLinkKey=${KEY}`);
  const second = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Download GlotSignal preset" }).click();
  expect((await second).suggestedFilename()).toBe("GlotSignal.set");
  await expect(panel.locator(".ac-steps a")).toHaveText(["GlotLink.mq5", "GlotSignal.mq5"]);
  for (const link of await panel.locator(".ac-steps a").all()) {
    const r = await page.request.get(new URL((await link.getAttribute("href"))!, page.url()).href);
    expect(r.headers()["content-type"] ?? "").not.toContain("text/html");
    expect((await r.body()).length).toBeGreaterThan(5000);
  }
  await page.locator(".ac-back").click();
  await expect(page.locator('tr[data-conn="mt5-t1"] .ac-badge')).toHaveText("Waiting for EA");
  await expect(page.locator("[data-terminal-key]")).toBeHidden();
});

test("shows a linked terminal read only and removes it after a hold", async ({ page }) => {
  const mock = await open(page, [linked]);
  const row = page.locator('tr[data-conn="mt5-t1"]');
  await expect(row).toContainText("Demo · equity 10,025.50 USD · open positions: 1");
  await row.locator(".ac-mt5-view").click();
  const dialog = page.locator("dialog.ac-mt5-dialog");
  await expect(dialog).toContainText("9,984.34 USD");
  await expect(dialog.locator("tbody tr")).toHaveText(
    "XAUUSDBuy0.104,116.404,118.954,100.00—+25.50",
  );
  await expect(dialog.getByRole("button")).toHaveCount(1);
  await axe(page, "dialog[open]");
  await dialog.getByRole("button").click();
  await hold(page, 'tr[data-conn="mt5-t1"] .ac-remove', 1200);
  await expect.poll(() => mock.deletes).toBe(1);
  await expect(page.locator('tr[data-conn="mt5"] .ac-badge')).toHaveText("Not linked");
});

test("a terminal that only gets signals shows as connected, without figures", async ({ page }) => {
  await open(page, [
    { ...linked, status: "waiting", account: null, positions: [], signalsAt: Date.now() },
  ]);
  const row = page.locator('tr[data-conn="mt5-t1"]');
  await expect(row.locator(".ac-badge")).toHaveText("Online");
  await expect(row).toContainText("bot signals on");
  await expect(row.locator(".ac-mt5-view")).toHaveCount(0);
});

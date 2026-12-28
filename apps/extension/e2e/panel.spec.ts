import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./lens";

const TV = "https://www.tradingview.com/chart/abc/?symbol=BINANCE%3ASOLUSDT&interval=60";
const TV_TITLE = "SOLUSDT 100.50 ▲ +1.12% Unnamed";

const noViolations = async (page: Page) =>
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.map(
      (v) => `${v.id}: ${v.nodes[0]?.html}`,
    ),
  ).toEqual([]);

test("follows the page's pair, timeframe and price", async ({ lens }) => {
  const { site, panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("h1.pair")).toHaveText("SOL/USDT");
  await expect(panel.locator(".tfs [data-tf=H1]")).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator("output.price")).toHaveText("100.00");
  await expect(panel.locator(".notes")).toContainText("100.50");
  await expect(panel.locator(".notes")).toContainText("+0.50");
  await expect(panel.locator(".state")).toHaveText("Live");
  lens.prices.close = 100.25;
  await expect(panel.locator("output.price")).toHaveText("100.25");

  // The page moves to another pair without loading again.
  await site.evaluate(() => {
    document.title = "BTCUSDT 100.00 ▲ +0.1% Unnamed";
    history.pushState(null, "", "/chart/abc/?symbol=BYBIT%3ABTCUSDT.P&interval=5");
  });
  await expect(panel.locator("h1.pair")).toHaveText("BTC/USDT");
  await expect(panel.locator(".tfs [data-tf=M5]")).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator(".notes")).toContainText("futures contract");
  await expect(panel.getByRole("link", { name: /Studio/ })).toHaveAttribute(
    "href",
    "https://studio-preview.tradeglot.com/?market=binance%3ABTCUSDT&tf=M5",
  );
});

test("a pair picked by hand, one without a price, and back to the page", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("h1.pair")).toHaveText("SOL/USDT");
  const box = panel.getByRole("textbox", { name: "Pair" });
  await box.fill("eth");
  await box.press("Enter");
  await expect(panel.locator("h1.pair")).toHaveText("ETH/USDT");
  await box.fill("nope");
  await box.press("Enter");
  await expect(panel.locator(".notes")).toContainText("NOPE/USDT");
  await box.fill("eurusd");
  await box.press("Enter");
  await expect(panel.locator(".notes")).toContainText("EUR/USD");
  await expect(panel.locator(".chart")).toBeHidden();
  await panel.locator(".head button.link").click();
  await expect(panel.locator("h1.pair")).toHaveText("SOL/USDT");
});

test("asks before it reads a site for good", async ({ lens }) => {
  await lens.context.addInitScript(() => {
    if (globalThis.chrome?.permissions) chrome.permissions.contains = async () => false;
  });
  const { panel } = await lens.beside(TV, TV_TITLE);
  const ask = panel.locator(".ask");
  await expect(ask).toContainText("TradingView");
  await expect(ask).toContainText("never reads balances");
  await noViolations(panel);
  await ask.getByRole("button", { name: "Just this once" }).click();
  await expect(ask).toBeHidden();
});

test("adds a sample and own code, which stay after a reload", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("output.price")).toHaveText("100.00");
  await panel.getByRole("button", { name: "Add indicator" }).click();
  await expect(panel.getByRole("button", { name: /Back/ })).toBeFocused();
  await panel.getByRole("button", { name: /^Add indicator: .*supertrend/i }).click();
  const cards = panel.locator("#pane-chart .card");
  await expect(cards.filter({ hasText: /supertrend/i }).locator("dl.values")).toBeVisible();

  await panel.getByRole("button", { name: "Add indicator" }).click();
  await panel.locator("#code").fill('glot 0.3\n\nstrategy "No"\n');
  await panel.getByRole("button", { name: "Check and add" }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await panel
    .locator("#code")
    .fill('glot 0.3\n\nindicator "Mine" (overlay = true)\n\nplot(ta.sma(close, 20), "sma")\n');
  await panel.getByRole("button", { name: "Check and add" }).click();
  await expect(cards.filter({ hasText: "Mine" })).toBeVisible();
  await panel.reload();
  await expect(cards.filter({ hasText: "Mine" })).toBeVisible();
  await cards
    .filter({ hasText: "Mine" })
    .getByRole("button", { name: /Remove/ })
    .click();
  await expect(cards.filter({ hasText: "Mine" })).toHaveCount(0);
});

test("sizes a position from the risk", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("output.price")).toHaveText("100.00");
  await panel.getByRole("tab", { name: "Risk" }).click();
  await expect(panel.locator("#entry")).toHaveValue("100.00");
  await panel.getByLabel("Account size (USD)").fill("10,000");
  await panel.getByLabel("Risk per trade (%)").fill("1");
  await panel.locator("#stop").fill("98");
  await panel.locator("#target").fill("106");
  const out = panel.locator("dl.results");
  await expect(out).toContainText("50 SOL");
  await expect(out).toContainText("100.00 USD");
  await expect(out).toContainText("3.00 : 1");
});

test("a price alert fires from the background, once", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("output.price")).toHaveText("100.00");
  await panel.getByRole("tab", { name: "Alerts" }).click();
  await panel.locator("#level").fill("110");
  await panel.getByRole("button", { name: "Add price alert" }).click();
  const card = panel.locator("#pane-alerts .card");
  await expect(card).toContainText("110.00");
  await expect(card.locator(".switch")).toHaveAttribute("aria-pressed", "true");
  expect(await lens.worker.evaluate(() => chrome.alarms.get("check-alerts"))).toBeTruthy();

  lens.prices.close = 111;
  lens.prices.high = 111;
  await expect(card.locator(".switch")).toHaveAttribute("aria-pressed", "false", {
    timeout: 40_000,
  });
  const shown = await lens.worker.evaluate(() => chrome.notifications.getAll());
  expect(Object.keys(shown)).toHaveLength(1);
  // Nothing left to check: the timer stops.
  await expect
    .poll(() => lens.worker.evaluate(() => chrome.alarms.get("check-alerts")))
    .toBeFalsy();
});

test("a signal alert offers the signals of the indicators that are on", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await expect(panel.locator("output.price")).toHaveText("100.00");
  await panel.getByRole("tab", { name: "Alerts" }).click();
  const pick = panel.locator("#signal");
  await expect(pick.locator("option").first()).toBeAttached();
  await expect(pick).toHaveValue("0");
  await panel.getByRole("button", { name: "Add signal alert" }).click();
  const card = panel.locator("#pane-alerts .card");
  await expect(card).toContainText("H1");
  await card.getByRole("button", { name: /Remove/ }).click();
  await expect(card).toHaveCount(0);
});

test("settings open, close with Back and Escape, and switch the language", async ({ lens }) => {
  const { panel } = await lens.beside(TV, TV_TITLE);
  await panel.getByRole("button", { name: "Settings" }).click();
  await expect(panel.getByRole("heading", { name: "Settings" })).toBeVisible();
  await noViolations(panel);
  await panel.keyboard.press("Escape");
  await expect(panel.locator("h1.pair")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Settings" })).toBeFocused();
  await panel.getByRole("button", { name: "Settings" }).click();
  await panel.locator(".sheet select").selectOption("vi");
  await expect(panel.locator("html")).toHaveAttribute("lang", "vi");
  await expect(panel.getByRole("tab", { name: "Rủi ro" })).toBeVisible();
});

for (const scheme of ["dark", "light"] as const)
  test.describe(`${scheme}, Vietnamese, narrow`, () => {
    test.use({ options: { locale: "vi-VN", scheme, scale: 1 } });
    test("fits and is accessible on every tab", async ({ lens }) => {
      const { panel } = await lens.beside(TV, TV_TITLE);
      await panel.setViewportSize({ width: 320, height: 800 });
      await expect(panel.locator("output.price")).toHaveText("100.00");
      await expect(panel.locator("html")).toHaveAttribute("data-theme", scheme);
      await expect(panel.getByRole("tab")).toHaveCount(4);
      for (const tab of await panel.getByRole("tab").all()) {
        await tab.click();
        await noViolations(panel);
        const wide = await panel.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(wide).toBeLessThanOrEqual(0);
      }
    });
  });

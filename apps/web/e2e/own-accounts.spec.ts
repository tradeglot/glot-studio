// The desk with the person's own accounts in use: the picker, the ticket, the order lists, the portfolio, a
// demo order by hold, and a real order that only leads to its signing page. TradeGlot ID is mocked.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { choose, openOwn } from "./own-helpers";
import { hold } from "./paper-helpers";

const axe = async (page: Page, scope: string) => {
  const r = await new AxeBuilder({ page })
    .include(scope)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
};

test("a demo account takes the place of paper: ticket, orders, portfolio, and back", async ({
  page,
}) => {
  const mock = await openOwn(page);
  const own = page.locator(".own-ticket");
  await expect(own).toBeHidden();
  await choose(page, "mt5:mt5_d");
  await expect(own).toBeVisible();
  await expect(page.locator(".ticket-send")).toBeHidden();
  await expect(own.locator(".own-account")).toContainText("MT5 10011640");
  await expect(own.locator(".own-ticket-price")).toContainText("100.10");
  await axe(page, ".trader-ticket");

  const buy = '.own-ticket [data-side="BUY"]';
  await page.locator(buy).click();
  expect(mock.orders).toEqual([]); // a short press sends nothing
  await hold(page, buy, 800);
  await expect.poll(() => mock.orders.length).toBe(1);
  expect(mock.orders[0]).toMatchObject({
    path: "mt5_d/open",
    body: { symbol: "BTCUSD", side: "BUY", lots: "0.01" },
  });

  const row = page.locator('.own-positions tr[data-ticket="900"]');
  await expect(row).toContainText("4,116.40");
  await axe(page, ".positions-panel");
  await hold(page, '.own-positions tr[data-ticket="900"] [data-act="close"]', 800);
  await expect(row).toHaveCount(0);
  expect(mock.orders.at(-1)!.path).toBe("mt5_d/close");

  await page.locator('.trader-rail-item[data-section="portfolio"]').click();
  const pf = page.locator(".own-portfolio");
  await expect(pf).toContainText("10,064.00");
  await expect(pf).toContainText("4,105.00");
  await expect(page.locator("#portfolio-tab-overview")).toBeHidden();
  await axe(page, ".own-portfolio");

  await page.locator(".account-chip").click();
  await page.locator(".account-menu-pop .chip-row").first().click();
  await expect(pf).toBeHidden();
  await expect(page.locator("#portfolio-tab-overview")).toBeVisible();
});

test("a real account only opens the signing page, and the choice is kept", async ({ page }) => {
  const mock = await openOwn(page);
  await choose(page, "mt5:mt5_r");
  await expect(page.locator(".account-chip")).toHaveAttribute("data-mode", "real");
  await page.locator('.own-ticket input[name="own-stop"]').fill("95");
  const sell = page.locator('.own-ticket a[data-side="SELL"]');
  const url = new URL((await sell.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe("https://id.tradeglot.com/sign/mt5");
  expect(url.searchParams.get("a")).toBe("mt5_r");
  await expect(page.locator(".own-ticket .own-row-hold, .own-ticket .hold-button")).toHaveCount(0);
  expect(mock.orders).toEqual([]);
  await page.reload();
  await expect(page.locator(".account-chip")).toContainText("7700123", { timeout: 20_000 });
});

test("an exchange by key shows its assets and takes no order", async ({ page }) => {
  await openOwn(page);
  await choose(page, "venue:okx");
  await expect(page.locator(".own-positions")).toContainText("USDT");
  await expect(page.locator('.own-ticket [data-side="BUY"]')).toBeHidden();
});

test("Account and Portfolio lead to the desk with that account", async ({ page }) => {
  await openOwn(page, { hash: "#trade/account" });
  await page.locator('tr[data-conn="mt5_d"] .ac-use').click();
  await expect(page.locator(".own-ticket")).toContainText("10011640");
});

// A page the phone app opened (`?from=app`) shows the way back to it at the top; other visits do not.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.use({
  viewport: { width: 390, height: 844 },
  userAgent: "Mozilla/5.0 (Linux; Android 14; K) Chrome/143.0.0.0 Mobile Safari/537.36",
});
const strip = (page: Page) => page.locator(".app-back");

async function open(page: Page, query: string): Promise<void> {
  await page.goto(
    `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock${query}#trade/account/connect`,
  );
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("opened from the app: in view, kept on reload, closed for good", async ({ page }) => {
  await open(page, "&from=app");
  const link = strip(page).getByRole("link", { name: "Back to the TradeGlot app" });
  await expect(link).toBeInViewport();
  await expect(link).toHaveAttribute("href", /^intent:\/\/back#Intent;scheme=glottrader;/);
  expect(page.url()).not.toContain("from=app");
  expect(page.url()).toContain("#trade/account");
  const { violations } = await new AxeBuilder({ page }).include(".app-back").analyze();
  expect(violations).toEqual([]);
  await page.reload();
  await expect(link).toBeInViewport();
  await strip(page).getByRole("button", { name: "Hide this bar" }).click();
  await expect(strip(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(strip(page)).toHaveCount(0);
});

test("opened in the browser: not shown", async ({ page }) => {
  await open(page, "");
  await expect(strip(page)).toHaveCount(0);
});

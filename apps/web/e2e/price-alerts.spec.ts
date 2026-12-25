// Price alerts in the browser (C10): the Ctrl/Cmd+K alert action opens the form on the chart's
// symbol; a mocked quote stream crossing the level fires a one-shot alert once and a repeating
// alert again; a hit shows a toast, an inbox item and a dash-dot line on the chart while waiting.
// Mocked feed only; no notification permission is granted, so none is shown.
import { expect, test, type Page } from "@playwright/test";
import { alertsPane, fixClock, setBelowAlert } from "./alert-helpers";
import { home, openTrader } from "./paper-helpers";

async function openAlerts(page: Page): Promise<void> {
  await fixClock(page);
  await openTrader(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.locator("dialog[open] input").fill("alert");
  await page.locator('dialog[open] [data-action="alert"]').first().click();
  await expect(page).toHaveURL(/#trade\/inbox\/alerts$/);
  await expect(alertsPane(page)).toBeVisible();
  await expect(alertsPane(page).locator("#alert-symbol")).toHaveValue("live:binance:BTCUSDT");
  await expect(alertsPane(page)).toContainText(
    "Alerts run while the Studio is open in this browser.",
  );
}

const firedRows = (page: Page) => alertsPane(page).locator('.alerts-row[data-active="false"]');
const alertItems = (page: Page) => page.locator('.inbox-view .inbox-row[data-kind="alert"]');

test("a one-shot alert fires once when the quotes cross the level", async ({ page }) => {
  await openAlerts(page);
  await setBelowAlert(page, false);
  await expect(alertsPane(page).locator(".alerts-group").first()).toHaveText("Waiting (1)");
  await expect(firedRows(page)).toHaveCount(1, { timeout: 8_000 });
  await expect(page.locator(".toast").last()).toContainText("Price alert: BTCUSDT crossed below");
  await expect(alertsPane(page).locator(".alerts-group")).toHaveText(["Fired (1)"]);
  // Two more wraps of the stream: still one hit.
  await page.waitForTimeout(8_500);
  await page.locator("#inbox-tab-inbox").click();
  await page.locator(".inbox-tab[data-tab=all]").click();
  await expect(alertItems(page)).toHaveCount(1);
  await expect(alertItems(page).first()).toContainText("BTCUSDT crossed below");
});

test("a repeating alert fires again on the next crossing", async ({ page }) => {
  await openAlerts(page);
  await setBelowAlert(page, true);
  await page.locator("#inbox-tab-inbox").click();
  await page.locator(".inbox-tab[data-tab=all]").click();
  await expect(alertItems(page)).toHaveCount(2, { timeout: 12_000 });
  await page.locator("#inbox-tab-alerts").click();
  await expect(alertsPane(page).locator(".alerts-row")).toHaveAttribute("data-active", "true");
  await expect(alertsPane(page).locator(".alerts-row")).toContainText("repeats");
});

test("a waiting alert draws its level on the chart; removing it clears the line", async ({
  page,
}) => {
  await openAlerts(page);
  await setBelowAlert(page, true);
  await page.locator('.trader-rail-item[data-section="market"]').click();
  const chart = page.locator(".chart-panel .glot-chart");
  await expect(chart).toHaveAttribute("data-price-lines", /alert/);
  await page.locator('.trader-rail-item[data-section="inbox"]').click();
  await page.locator("#inbox-tab-alerts").click();
  await alertsPane(page).locator(".alerts-remove").click();
  await expect(alertsPane(page).locator(".alerts-empty")).toHaveText("No price alerts yet.");
  await page.locator('.trader-rail-item[data-section="market"]').click();
  await expect(chart).not.toHaveAttribute("data-price-lines", /alert/);
});

test("the form refuses a missing price", async ({ page }) => {
  await openAlerts(page);
  await alertsPane(page).locator(".alerts-save").click();
  await expect(alertsPane(page).locator(".alerts-problem")).toHaveText("Type a price above 0.");
});

test("opened from a link, the form lists no market the price service hides", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/me", (r) => r.fulfill({ json: { user: null, providers: [] } }));
  // The service answers only after the form has drawn its first list.
  let answer = () => {};
  const drawn = new Promise<void>((done) => (answer = done));
  await page.route("**/api/feed/v1/symbols", async (r) => {
    await drawn;
    await r.fulfill({
      json: { symbols: [{ symbol: "TG:CR:BTCUSDT" }], directHidden: ["binance:BTCUSDT"] },
    });
  });
  await page.goto(`${home.replace("&feed=mock", "")}#trade/inbox/alerts`);
  const symbol = alertsPane(page).locator("#alert-symbol");
  await expect(symbol.locator('option[value="live:binance:BTCUSDT"]')).toBeAttached();
  await alertsPane(page).locator("#alert-price").fill("90");
  answer();
  await expect(symbol.locator('option[value="live:tradeglot:TG:CR:BTCUSDT"]')).toBeAttached();
  await expect(symbol.locator('option[value="live:binance:BTCUSDT"]')).toHaveCount(0);
  await expect(alertsPane(page).locator("#alert-price")).toHaveValue("90");
});

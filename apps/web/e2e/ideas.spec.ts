// The Ideas tab: trends, an idea that fills the paper ticket, one that waits for its price, hiding with
// undo, and Sell or Buy from the watchlist. The scan is mocked. The mocked feed
// moves between 97 and 103.5 with the clock, so each idea must keep its state over that whole range.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { field, home, send, ticket } from "./paper-helpers";

async function openIdeas(page: Page): Promise<void> {
  const at = Date.now();
  const idea = { at, expiresAt: at + 3_600_000, score: 55, agree: 4, strong: true, active: false };
  await page.route("**/api/me", (r) => r.fulfill({ json: { user: null, providers: [] } }));
  await page.route("https://id.tradeglot.com/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("https://id.tradeglot.com/ideas", (r) =>
    r.fulfill({
      json: {
        at,
        symbols: [{ symbol: "BTCUSD", trends: { M1: 1, M5: -1, M15: 0, H1: 1, H4: null } }],
        ideas: [
          {
            ...idea,
            id: "wide",
            symbol: "BTCUSD",
            tf: "M15",
            side: "BUY",
            price: "100",
            sl: "60",
            tp: "180",
          },
          {
            ...idea,
            id: "wait",
            symbol: "BTCUSD",
            tf: "H1",
            side: "BUY",
            price: "85",
            sl: "45",
            tp: "165",
            score: 90,
          },
          {
            ...idea,
            id: "gone",
            symbol: "BTCUSD",
            tf: "M5",
            side: "BUY",
            price: "50",
            sl: "49",
            tp: "300",
          },
        ],
      },
    }),
  );
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${home}&refs=TG:CR:BTCUSD#trade/scan/ideas`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("lists what still stands and fills the ticket without sending", async ({ page }) => {
  await openIdeas(page);
  const cards = page.locator(".idea-card");
  await expect(cards).toHaveCount(2); // price left the third one long ago
  await expect(page.locator(".idea-trend")).toHaveText([
    "\u25b2",
    "\u25bc",
    "\u2013",
    "\u25b2",
    "\u00b7",
  ]);
  const axe = await new AxeBuilder({ page }).include(".ideas-view").analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.locator('[data-pick="score"]').click();
  await expect(cards.first()).toHaveAttribute("data-id", "wait");
  await cards.first().locator(".idea-drop").click();
  await expect(cards).toHaveCount(1);
  await page.locator(".idea-undo button").click();
  await expect(cards).toHaveCount(2);

  await page.locator('[data-id="wide"] .idea-fill').click();
  await expect(ticket(page)).toBeVisible();
  await expect(field(page, "sl")).toHaveValue("60.00");
  await expect(field(page, "tp")).toHaveValue("180.00");
  await expect(send(page)).toBeVisible();
  await expect(page.locator(".chart-data")).toHaveValue("live:tradeglot:TG:CR:BTCUSD");
});

test("an idea price ran past becomes a limit order at its entry", async ({ page }) => {
  await openIdeas(page);
  await page.locator('[data-id="wait"] .idea-fill').click();
  await expect(field(page, "price")).toHaveValue("85.00");
  await expect(page.locator('.ticket-type[data-type="limit"]').first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Sell in the watchlist opens that symbol with the side picked", async ({ page }) => {
  await openIdeas(page);
  await page.locator('.trader-rail-item[data-section="market"]').click();
  const row = page.locator('.watch-row[data-value="live:binance:ETHUSDT"]');
  await row.hover();
  await row.locator(".watch-sell").click();
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:ETHUSDT");
  await expect(page.locator(".ticket-side[data-side=SELL]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(field(page, "sl")).not.toHaveValue("");
});

// Shared steps for the paper ticket and positions specs: Trader role, mocked live feed
// (`?feed=mock`, scripted bars near 100), no account (the money rules are the package defaults).
import { expect, type Page } from "@playwright/test";

export const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;
export const MARKET = "live:binance:BTCUSDT";

export const ticket = (page: Page) => page.locator("aside.trader-ticket");
export const send = (page: Page) => page.locator(".ticket-send");
export const field = (page: Page, name: string) => page.locator(`.ticket-input[name=${name}]`);
export const positions = (page: Page) => page.locator("section.positions-panel");
export const openRows = (page: Page) => positions(page).locator("tbody tr");

/** Trader role, 1440×900, chart on the mocked BTC/USDT feed, ticket priced. */
export async function openTrader(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/me", (r) => r.fulfill({ json: { user: null, providers: [] } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  await expect(ticket(page).locator(".ticket-side[data-side=BUY] .ticket-side-price")).toHaveText(
    /^\d{2,3}\.\d{2}$/,
    { timeout: 15_000 },
  );
}

/** Presses on a hold button for `ms`, then lets go. */
export async function hold(page: Page, selector: string, ms: number): Promise<void> {
  // The mouse goes to raw coordinates, so a target below the fold is scrolled to first.
  await page.locator(selector).scrollIntoViewIfNeeded();
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not visible`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

/** Fills a paper market order and holds the send button for 0.7 s. */
export async function placeOrder(
  page: Page,
  o: { lots?: string; sl?: string; tp?: string; side?: "b" | "s" } = {},
): Promise<void> {
  if (o.side) {
    await ticket(page).locator(".ticket-title").click();
    await page.keyboard.press(o.side);
  }
  await field(page, "lots").fill(o.lots ?? "0.10");
  await field(page, "sl").fill(o.sl ?? (o.side === "s" ? "120" : "80"));
  await field(page, "tp").fill(o.tp ?? (o.side === "s" ? "80" : "120"));
  await expect(send(page)).toBeEnabled();
  await hold(page, ".ticket-send", 700);
}

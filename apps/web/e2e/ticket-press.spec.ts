// Every press on the paper ticket leads somewhere: Sell and Buy fill a suggested stop, limit and
// stop orders start from the market price, and levels never carry over to another symbol.
import { expect, test, type Page } from "@playwright/test";
import { field, hold, openRows, openTrader, positions, send, ticket } from "./paper-helpers";

const side = (page: Page, s: "BUY" | "SELL") =>
  ticket(page).locator(`.ticket-side[data-side=${s}]`);
const type = (page: Page, ty: string) => ticket(page).locator(`.ticket-type[data-type=${ty}]`);
const next = (page: Page) => ticket(page).locator(".ticket-next");
const number = async (page: Page, name: string) =>
  Number((await field(page, name).inputValue()).replaceAll(",", ""));
const market = async (page: Page) =>
  Number(await side(page, "BUY").locator(".ticket-side-price").textContent());

test("Buy, already picked, still answers: a suggested stop and the next step", async ({ page }) => {
  await openTrader(page);
  await expect(side(page, "BUY")).toHaveAttribute("aria-pressed", "true");
  await expect(next(page)).toContainText("Press Sell or Buy");
  await side(page, "BUY").click();
  await expect(send(page)).toHaveText("Hold to Buy 0.01 BTCUSDT (paper)");
  await expect(send(page)).toBeEnabled();
  await expect(next(page)).toContainText("Stop suggested at 1.5 ATR");
  expect(await number(page, "sl")).toBeLessThan(await market(page));

  // The suggested stop changes side with the order; nothing was sent by these presses.
  await side(page, "SELL").click();
  await expect(send(page)).toHaveText("Hold to Sell 0.01 BTCUSDT (paper)");
  expect(await number(page, "sl")).toBeGreaterThan(await market(page));
  await expect(openRows(page)).toHaveCount(0);
  await hold(page, ".ticket-send", 700);
  await expect(openRows(page)).toHaveCount(1);
});

test("a stop the person typed is never rewritten by Sell or Buy", async ({ page }) => {
  await openTrader(page);
  await field(page, "sl").fill("80");
  await side(page, "SELL").click();
  await expect(field(page, "sl")).toHaveValue("80");
  await expect(send(page)).toHaveText("Stop is on the wrong side of the entry");
});

test("limit and stop orders start from the market price", async ({ page }) => {
  await openTrader(page);
  await type(page, "limit").click();
  expect(await number(page, "price")).toBeLessThan(await market(page));
  await ticket(page).locator(".ticket-chip").filter({ hasText: "1 ATR" }).click();
  await expect(page.locator(".toast")).toHaveCount(0);
  expect(await number(page, "sl")).toBeLessThan(await number(page, "price"));
  await expect(send(page)).toBeEnabled();
  await side(page, "SELL").click();
  expect(await number(page, "price")).toBeGreaterThan(await market(page));
  await type(page, "stop").click();
  expect(await number(page, "price")).toBeLessThan(await market(page));
  await expect(send(page)).toBeEnabled();
  await hold(page, ".ticket-send", 700);
  await expect(positions(page).locator(".positions-tab[data-tab=pending]")).toContainText("(1)");

  // An emptied price asks for the price; the market does have one.
  await field(page, "price").fill("");
  await expect(send(page)).toHaveText("Enter an order price above 0");
});

test("levels of one symbol are not kept for another", async ({ page }) => {
  await openTrader(page);
  await side(page, "BUY").click();
  await expect(field(page, "sl")).not.toHaveValue("");
  const other = await page
    .locator(".chart-data option")
    .evaluateAll((all) =>
      all
        .map((o) => (o as HTMLOptionElement).value)
        .find((v) => v.startsWith("live:binance:") && v !== "live:binance:BTCUSDT")!,
    );
  await page.locator(".chart-data").selectOption(other, { force: true });
  await expect(field(page, "sl")).toHaveValue("");
  await expect(field(page, "lots")).toHaveValue("0.01");
});

// The trading desk on computers: the Menu that holds the other header actions, the ticket's
// one-press stop, target and risk, the draft's lines on the chart, half close, and old addresses.
import { expect, test, type Page } from "@playwright/test";
import { field, openRows, openTrader, placeOrder, send, ticket } from "./paper-helpers";

const chip = (page: Page, name: string) =>
  ticket(page).locator(".ticket-chip").filter({ hasText: name });
const number = async (page: Page, name: string) =>
  Number((await field(page, name).inputValue()).replaceAll(",", ""));

test("one press sets the stop, the target and the lots; nothing is sent", async ({ page }) => {
  await openTrader(page);
  await chip(page, "1.5 ATR").click();
  await chip(page, "2R").click();
  const now = Number(
    await ticket(page).locator(".ticket-side[data-side=BUY] .ticket-side-price").textContent(),
  );
  const [sl, tp] = [await number(page, "sl"), await number(page, "tp")];
  expect(sl).toBeLessThan(now);
  expect(tp).toBeGreaterThan(now);

  // A tight stop would need more lots than the money rules allow: they are held at the limit.
  await chip(page, "1%").click();
  await expect(field(page, "lots")).toHaveValue("1.00");
  await expect(page.locator(".toast").last()).toContainText("Lots held at your limit");
  await expect(send(page)).toBeEnabled();

  // With a wide stop the lots follow the risk, rounded down so the full limit still passes.
  await field(page, "sl").fill("50");
  await chip(page, "1%").click();
  await expect(send(page)).toBeEnabled();
  expect(await number(page, "risk")).toBeLessThanOrEqual(1);
  await expect(ticket(page).locator(".ticket-outcome")).toContainText("1 : ");
  await expect(openRows(page)).toHaveCount(0);
});

test("the send button is in view on a laptop without scrolling the ticket", async ({ page }) => {
  await openTrader(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  const box = (await send(page).boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(720);
});

test("Half closes half of a position and leaves the rest open", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page);
  const row = openRows(page).first();
  const lots = async () => Number(await row.locator("td.num").first().textContent());
  const before = await lots();
  await row.locator("[data-act=half]").click();
  await expect.poll(lots).toBeCloseTo(Math.ceil(before * 50 - 1e-9) / 100, 5);
  await expect(openRows(page)).toHaveCount(1);
});

test("the Menu holds the other header actions; Esc closes it", async ({ page }) => {
  await openTrader(page);
  const menu = page.locator(".header-menu");
  const actions = page.locator(".header-actions");
  await expect(actions).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(actions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(actions).toBeHidden();
  await expect(menu).toBeFocused();
});

test("the old inbox address opens Alerts", async ({ page }) => {
  await openTrader(page);
  await page.goto(`${page.url().split("#")[0]}#trade/assistant/alerts`);
  await expect(page).toHaveURL(/#trade\/inbox\/alerts$/);
  await expect(page.locator("#inbox-pane-alerts")).toBeVisible();
});

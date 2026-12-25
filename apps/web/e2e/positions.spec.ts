// Positions panel (C08): Open, Pending, History and Journal tabs; Stop and Target cells edit in
// place through the gate; close one; hold 1 s to close all; a refused draft in the journal; a row
// click shows its symbol on the chart. Mocked feed only; nothing is sent anywhere.
import { expect, test, type Page } from "@playwright/test";
import {
  MARKET,
  field,
  hold,
  openRows,
  openTrader,
  placeOrder,
  positions,
  send,
} from "./paper-helpers";

const tab = (page: Page, id: string) => positions(page).locator(`.positions-tab[data-tab=${id}]`);

test("Target edits in place and goes through the gate again", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page, { tp: "120" });
  const row = openRows(page).first();
  await expect(row.locator(".cell-tp")).toHaveText("120.00");

  await row.locator(".cell-tp .cell-edit").click();
  const input = row.locator(".cell-tp input");
  await expect(input).toBeFocused();
  await input.fill("125.5");
  await input.press("Enter");
  await expect(row.locator(".cell-tp")).toHaveText("125.50");

  // A target below the price of a buy is refused; the cell keeps its value.
  await row.locator(".cell-tp .cell-edit").click();
  await row.locator(".cell-tp input").fill("50");
  await row.locator(".cell-tp input").press("Enter");
  await expect(page.locator(".toast").last()).toHaveText(
    "Target is on the wrong side of the entry",
  );
  await expect(row.locator(".cell-tp")).toHaveText("125.50");

  // Esc leaves the cell as it was.
  await row.locator(".cell-sl .cell-edit").click();
  await row.locator(".cell-sl input").fill("60");
  await row.locator(".cell-sl input").press("Escape");
  await expect(row.locator(".cell-sl")).toHaveText("80.00");
});

test("Close closes one position; it moves to History", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page);
  await placeOrder(page, { side: "s" });
  await expect(tab(page, "open")).toHaveText("Open (2)");
  await expect(positions(page).locator(".positions-total")).toHaveText(/^Total ([+−]?[\d.,]+)$/);
  await openRows(page).nth(1).getByRole("button", { name: "Close BTCUSDT" }).click();
  await expect(tab(page, "open")).toHaveText("Open (1)");
  await expect(openRows(page).first().locator(".side-badge")).toHaveText("Buy");
  await tab(page, "history").click();
  await expect(openRows(page)).toHaveCount(1);
  await expect(openRows(page).first().locator(".side-badge")).toHaveText("Sell");
});

test("Hold to close all needs the full second", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page);
  await placeOrder(page);
  await expect(tab(page, "open")).toHaveText("Open (2)");
  const closeAll = positions(page).getByRole("button", { name: "Hold to close all" });
  await closeAll.click();
  await hold(page, ".positions-close-all", 500);
  await expect(tab(page, "open")).toHaveText("Open (2)");
  await hold(page, ".positions-close-all", 1200);
  await expect(tab(page, "open")).toHaveText("Open (0)");
  await expect(page.locator(".toast").last()).toHaveText("Closed 2 paper positions");
  await expect(closeAll).toBeDisabled();
});

test("the journal lists fills and a draft the gate refused", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page);
  // No stop: the button is disabled, but Enter in a field offers the draft to the gate.
  await field(page, "sl").fill("");
  await expect(send(page)).toBeDisabled();
  await field(page, "lots").press("Enter");
  await expect(page.locator(".toast").last()).toHaveText("Money rules: the order needs a stop");
  await expect(tab(page, "open")).toHaveText("Open (1)");

  await tab(page, "journal").click();
  const rows = openRows(page);
  await expect(rows.first()).toHaveAttribute("data-kind", "blocked");
  await expect(rows.first().locator(".journal-kind")).toHaveText("Blocked");
  await expect(rows.first().locator(".journal-text")).toContainText("Blocked: Buy 0.1 BTCUSDT");
  await expect(rows.nth(1)).toHaveAttribute("data-kind", "fill");
});

test("a pending limit order shows in Pending and can be cancelled", async ({ page }) => {
  await openTrader(page);
  await page.locator(".ticket-type[data-type=limit]").click();
  await field(page, "price").fill("90");
  await field(page, "sl").fill("85");
  await expect(send(page)).toBeEnabled();
  await hold(page, ".ticket-send", 700);
  await expect(tab(page, "pending")).toHaveText("Pending (1)");
  await tab(page, "pending").click();
  await expect(openRows(page).first().locator(".side-badge")).toHaveText("Buy limit");
  await openRows(page).first().getByRole("button", { name: "Cancel the BTCUSDT order" }).click();
  await expect(tab(page, "pending")).toHaveText("Pending (0)");
});

test("a row click shows its symbol on the chart", async ({ page }) => {
  await openTrader(page);
  await placeOrder(page);
  await page.locator(".chart-data").selectOption("live:binance:ETHUSDT", { force: true });
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:ETHUSDT");
  await openRows(page).first().locator(".sym").click();
  await expect(page.locator(".chart-data")).toHaveValue(MARKET);
});

test("the Developer role has no ticket or positions", async ({ page }) => {
  await openTrader(page);
  await page.locator(".role-option[data-role=developer]").click();
  await expect(page.locator("aside.trader-ticket")).toBeHidden();
  await expect(positions(page)).toBeHidden();
});

for (const [lang, width] of [
  ["en", 1280],
  ["vi", 1280],
  ["vi", 1024],
] as const) {
  test(`at ${width} px the row's buttons never cover the profit (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("glot-studio.lang", l), lang);
    await openTrader(page);
    await placeOrder(page);
    await page.setViewportSize({ width, height: 800 });
    const row = openRows(page).first();
    // Prices as long as BTC's (49,265.93), written and measured before the next quote redraws them.
    const gaps = await row.evaluate((tr) => {
      for (const i of [3, 4]) tr.children[i]!.textContent = "49,265.93";
      for (const b of tr.querySelectorAll(".cell-edit")) b.textContent = "49,265.93";
      const act = tr.querySelector("td.act")!.getBoundingClientRect().left;
      const cells = innerWidth >= 1280 ? [".cell-tp", ".cell-pnl"] : [".cell-pnl"];
      return cells.map((c) => act - tr.querySelector(c)!.getBoundingClientRect().right);
    });
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(-1);
    await expect(row.locator('[data-act="close"]')).toHaveAttribute("aria-label", /BTCUSDT/);
  });
}

// Paper order ticket (C07): the gate box, the 0.5 s hold, B/S keys, Esc, lots and risk linked
// through the stop, view-only symbols, and the account chip following the paper equity.
// Mocked feed only; nothing is sent anywhere.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  field,
  hold,
  home,
  openRows,
  openTrader,
  placeOrder,
  positions,
  send,
  ticket,
} from "./paper-helpers";

test("without a stop the gate fails and the send button is disabled with the reason", async ({
  page,
}) => {
  await openTrader(page);
  await expect(ticket(page).locator(".paper-badge")).toHaveText("Paper");
  await expect(field(page, "lots")).toHaveValue("0.01");
  await expect(send(page)).toBeDisabled();
  await expect(send(page)).toHaveText("Money rules: the order needs a stop");
  await expect(ticket(page).locator(".gate-line[data-key=stop]")).toHaveAttribute(
    "data-ok",
    "false",
  );
  await expect(ticket(page).locator(".gate-line[data-key=risk] .gate-text")).toHaveText(
    "Risk unknown without a stop",
  );
  await expect(send(page)).toHaveAttribute("aria-describedby", /hold-hint/);
  const hint = await send(page).getAttribute("aria-describedby");
  await expect(page.locator(`#${hint}`)).toHaveText("Hold for 0.5 seconds");

  // A stop on the wrong side fails too.
  await field(page, "sl").fill("150");
  await expect(send(page)).toHaveText("Stop is on the wrong side of the entry");
  await field(page, "sl").fill("90");
  await expect(send(page)).toBeEnabled();
  await expect(send(page)).toHaveText("Hold to Buy 0.01 BTCUSDT (paper)");
  await expect(ticket(page).locator(".gate-line[data-key=stop] .gate-limit")).toHaveText("90.00");
  // One row while everything passes; a press shows every check.
  await expect(ticket(page).locator(".gate-line[data-key=stop]")).toBeHidden();
  await ticket(page).locator(".gate-title").click();
  await expect(ticket(page).locator(".gate-line[data-key=stop]")).toBeVisible();
  await expect(ticket(page).locator(".ticket-loss")).toHaveText(/^Max loss −0\.\d\d$/);
});

test("a short click does nothing; holding 0.5 s fills a paper order", async ({ page }) => {
  await openTrader(page);
  await field(page, "sl").fill("80");
  await field(page, "tp").fill("120");
  await send(page).click();
  await page.waitForTimeout(800);
  await expect(positions(page).locator(".positions-tab[data-tab=open]")).toHaveText("Open (0)");

  await hold(page, ".ticket-send", 700);
  await expect(positions(page).locator(".positions-tab[data-tab=open]")).toHaveText("Open (1)");
  await expect(openRows(page)).toHaveCount(1);
  await expect(openRows(page).first().locator(".sym")).toHaveText("BTCUSDT");
  await expect(page.locator(".toast").last()).toHaveText(
    /^Filled Buy 0\.01 BTCUSDT at \d{2,3}\.\d{2} \(paper, reference price\)$/,
  );

  // Enter held in a field sends too.
  await field(page, "lots").focus();
  await page.keyboard.down("Enter");
  await page.waitForTimeout(700);
  await page.keyboard.up("Enter");
  await expect(openRows(page)).toHaveCount(2);
});

test("B and S switch the side; Esc clears the ticket", async ({ page }) => {
  await openTrader(page);
  const buy = ticket(page).locator(".ticket-side[data-side=BUY]");
  const sell = ticket(page).locator(".ticket-side[data-side=SELL]");
  await expect(buy).toHaveAttribute("aria-pressed", "true");
  await ticket(page).locator(".ticket-title").click();
  await page.keyboard.press("s");
  await expect(sell).toHaveAttribute("aria-pressed", "true");
  await expect(buy).toHaveAttribute("aria-pressed", "false");
  await field(page, "sl").fill("120");
  await expect(send(page)).toHaveText("Hold to Sell 0.01 BTCUSDT (paper)");
  await ticket(page).locator(".ticket-title").click();
  await page.keyboard.press("b");
  await expect(buy).toHaveAttribute("aria-pressed", "true");
  // Typing in a field never switches the side.
  await field(page, "tp").focus();
  await page.keyboard.press("s");
  await expect(buy).toHaveAttribute("aria-pressed", "true");

  await ticket(page).locator(".ticket-type[data-type=limit]").click();
  await field(page, "price").fill("90");
  await field(page, "lots").fill("0.25");
  await field(page, "lots").press("Escape");
  await expect(field(page, "lots")).toHaveValue("0.01");
  await expect(field(page, "sl")).toHaveValue("");
  await expect(field(page, "tp")).toHaveValue("");
  await expect(ticket(page).locator(".ticket-type[data-type=market]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(field(page, "price")).toBeHidden();
});

test("lots and risk follow each other through the stop distance", async ({ page }) => {
  await openTrader(page);
  await field(page, "sl").fill("80");
  await expect(field(page, "risk")).toHaveValue(/^0\.0\d$/);
  // 0.10% of 10,000 = 10 USD; one lot of BTCUSDT is one coin, so lots ≈ 10 / distance.
  await field(page, "risk").fill("0.10");
  await expect(field(page, "lots")).toHaveValue(/^0\.[45]\d$/);
  await field(page, "sl").fill("95");
  await field(page, "lots").fill("5");
  await expect(send(page)).toHaveText("Lots 5.00 above the maximum");
});

test("a project file is view only; the chip shows the paper equity live", async ({ page }) => {
  await openTrader(page);
  const chip = page.locator(".account-chip-text");
  await expect(chip).toHaveText("Paper · 10,000.00");
  await placeOrder(page, { lots: "1.00" });
  await expect(openRows(page)).toHaveCount(1);
  // Open profit or loss moves with every mocked quote, and the chip with it.
  await expect(chip).not.toHaveText("Paper · 10,000.00", { timeout: 10_000 });
  const first = await chip.textContent();
  await expect(chip).not.toHaveText(first ?? "", { timeout: 10_000 });
  await expect(chip).toHaveText(/^Paper · \d{1,2},\d{3}\.\d{2}$/);

  await page.locator(".chart-data").selectOption({ index: 0 }, { force: true });
  await expect(ticket(page).locator(".ticket-view-only")).toHaveText(
    "View only: pick a live market on the chart to trade it on paper.",
  );
  await expect(ticket(page).locator(".ticket-form")).toBeHidden();
});

test("the ticket and positions survive a reload and have no WCAG AA violations", async ({
  page,
}) => {
  await openTrader(page);
  await placeOrder(page);
  await expect(openRows(page)).toHaveCount(1);
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(openRows(page)).toHaveCount(1);
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chart-data").selectOption("live:binance:BTCUSDT", { force: true });
  await field(page, "sl").fill("80");
  const results = await new AxeBuilder({ page })
    .include("aside.trader-ticket")
    .include("section.positions-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

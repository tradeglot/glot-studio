import { expect, test } from "@playwright/test";

// `?feed=mock` serves scripted Binance-shaped bars, so CI needs no network.
test("a live market streams candles, shows its state and saves the bars", async ({ page }) => {
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const picker = page.locator(".chart-data");
  await expect(picker.locator("optgroup option")).toHaveCount(8);
  await expect(picker.locator("optgroup").first()).toHaveAttribute("label", /TradeGlot reference/);
  await expect(page.locator(".chart-tf")).toBeHidden();
  await picker.selectOption("live:binance:BTCUSDT");
  await expect(page.locator(".chart-tf")).toBeVisible();
  await expect(page.locator(".live-badge")).toHaveAttribute("data-state", "live");
  await expect(page.locator(".glot-chart canvas").first()).toHaveAttribute(
    "aria-label",
    /^300 bars, Live/,
  );
  await page.locator(".chart-tf").selectOption("M5");
  await expect(page.locator(".live-badge")).toHaveAttribute("data-state", "live");
  await page.locator(".chart-save").click();
  await expect(page.locator(".chart-status")).toContainText(/data\/binance_btcusdt_m5_\d+\.csv/);
  await picker.selectOption({ index: 0 });
  await expect(page.locator(".live-badge")).toBeHidden();
});

test("the TradeGlot reference price shows in its own group with a source count", async ({
  page,
}) => {
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chart-data").selectOption("live:tradeglot:TG:CR:BTCUSDT");
  await expect(page.locator(".live-badge")).toHaveAttribute("data-state", "live");
  await expect(page.locator(".glot-chart canvas").first()).toHaveAttribute("aria-label", /Live/);
});

test("public exchange markets the relay admin hid stay out of the picker", async ({ page }) => {
  await page.goto(
    `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock&hideDirect=binance:ETHUSDT,kraken:BTCUSD`,
  );
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const picker = page.locator(".chart-data");
  await expect(picker.locator("optgroup option")).toHaveCount(6);
  await expect(picker.locator("option[value='live:binance:ETHUSDT']")).toHaveCount(0);
  await expect(picker.locator("option[value='live:binance:BTCUSDT']")).toHaveCount(1);
});

test("a fresh Studio opens on Binance BTC/USDT so the chart is never empty", async ({ page }) => {
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock&chart=live`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:BTCUSDT");
  await expect(page.locator(".live-badge")).toHaveAttribute("data-state", "live");
  await expect(page.locator(".glot-chart canvas").first()).toHaveAttribute("aria-label", /Live/);
  // A pick the trader made wins on the next visit.
  await page.locator(".chart-data").selectOption("data/sample-bars.csv");
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-data")).toHaveValue("data/sample-bars.csv");
});

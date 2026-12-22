// The chart's "/" box, object list and candle data. `?feed=mock` keeps everything offline.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page, query = "") => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock${query}`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-studies .study-values").first()).toContainText(/\d/, {
    timeout: 20_000,
  });
};
const command = async (page: Page, text: string) => {
  await page.locator(".glot-chart-legend").evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press("/");
  const box = page.getByRole("combobox", { name: "Chart command" });
  await expect(box).toBeFocused();
  await box.fill(text);
  return box;
};

test("the / box changes symbol and timeframe, draws a level and jumps to a date", async ({
  page,
}) => {
  await open(page);
  let box = await command(page, "bitcoin");
  await expect(page.getByRole("option", { name: /Show BTC\/USDT · Binance/ })).toBeVisible();
  await page.getByRole("option", { name: /Show BTC\/USDT · Binance/ }).click();
  await expect(box).toBeHidden();
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:BTCUSDT");
  await expect(page.locator(".live-badge")).toHaveAttribute("data-state", "live");
  await expect(page.locator(".glot-chart canvas").first()).toHaveAttribute("aria-label", /Live/);

  box = await command(page, "line 100.5");
  await box.press("Enter");
  await expect(page.locator(".draw-rail")).toHaveAttribute("data-count", "1");

  // A date that is not loaded says which dates are.
  box = await command(page, "go 2020-01-01");
  await box.press("Enter");
  await expect(page.locator(".chart-command-note")).toContainText("Loaded candles run from");
  await box.press("Escape");
  await expect(box).toBeHidden();

  box = await command(page, "5m");
  await box.press("Enter");
  await expect(page.locator(".chart-tf")).toHaveValue("M5");

  // "/" typed in the code editor stays there.
  await page.locator(".monaco-editor").first().click();
  await page.keyboard.press("/");
  await expect(page.locator(".chart-command")).toBeHidden();
});

test("the object list shows, hides and removes indicators and drawings", async ({ page }) => {
  await open(page);
  const rail = page.getByRole("toolbar", { name: "Drawing tools" });
  const box = await command(page, "level 100");
  await box.press("Enter");
  await rail.getByRole("button", { name: "Objects" }).click();
  const side = page.getByRole("region", { name: "Chart details" });
  await expect(side.locator(".object-row")).toHaveCount(2);

  const line = side.locator(".object-row").nth(1);
  await expect(line).toContainText("Horizontal line · 100");
  await line.getByRole("button", { name: /^Hide/ }).press("Enter");
  await expect(line).toHaveAttribute("data-hidden", "true");
  await expect(line.getByRole("button", { name: /^Show/ })).toBeFocused();
  await expect(rail).toHaveAttribute("data-selected", "");

  // Hidden drawings and the open tab are kept after a reload.
  await open(page);
  await expect(line).toHaveAttribute("data-hidden", "true");
  await line.getByRole("button", { name: /^Show/ }).click();
  await line.getByRole("button", { name: /^Horizontal line/ }).click();
  await expect(rail).toHaveAttribute("data-selected", "hline");
  await line.getByRole("button", { name: /^Remove/ }).click();
  await expect(rail).toHaveAttribute("data-count", "0");
  await expect(side).toContainText("No drawings on this symbol.");

  const study = side.locator(".object-row").first();
  await study.getByRole("button", { name: /^Hide/ }).click();
  await expect(page.locator(".study-row").first()).toHaveAttribute("data-hidden", "true");
  await study.getByRole("button", { name: /^Remove/ }).click();
  await expect(page.locator(".study-row")).toHaveCount(0);
});

test("candle data follows the pointer and lists the newest candles", async ({ page }) => {
  await open(page);
  await (await command(page, "candles")).press("Enter");
  const side = page.getByRole("region", { name: "Chart details" });
  await expect(side.locator(".candle-table tbody tr")).toHaveCount(200);
  const time = side.locator(".chart-values dd").first();
  const last = await time.textContent();
  await expect(side.locator(".candle-table tbody tr").first()).toContainText(last!);
  const canvas = (await page.locator(".glot-chart canvas").boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width / 4, canvas.y + 100);
  await expect(time).not.toHaveText(last!);
  await expect(side.locator(".chart-values dt")).toContainText(["Time (UTC)", "Open", "High"]);

  const axe = await new AxeBuilder({ page }).include(".chart-side").analyze();
  expect(axe.violations).toEqual([]);
  await side.getByRole("tab", { name: "Candle data" }).press("ArrowLeft");
  await expect(side.getByRole("tab", { name: "Objects" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(side).toBeHidden();
});

test("ask sends the question with the chart's symbol to the assistant", async ({ page }) => {
  await open(page, "&ai=mock");
  await (await command(page, "? what is this chart")).press("Enter");
  await expect(page.locator(".ai-msg.ai-user").first()).toHaveText("what is this chart");
});

test("the / box passes axe and phones do not have it", async ({ page }) => {
  await open(page);
  const box = await command(page, "");
  const axe = await new AxeBuilder({ page }).include(".chart-command").analyze();
  expect(axe.violations).toEqual([]);
  await box.press("Escape");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.keyboard.press("/");
  await expect(page.locator(".chart-command")).toBeHidden();
});

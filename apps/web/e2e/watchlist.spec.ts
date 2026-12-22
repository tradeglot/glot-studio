// Watchlist in the Trader role: live prices and change per symbol, add, remove, reorder, click to
// chart, remembered across reloads. `?feed=mock` serves scripted bars, so no network.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page) => {
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
};

const codes = (page: Page) => page.locator("#watchlist .watch-row .watch-code");

test("the watchlist shows live prices and keeps the trader's list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const list = page.locator("#watchlist");
  // Developer role: no watchlist.
  await expect(list).toBeHidden();
  await expect(page.locator(".watchlist-toggle")).toBeHidden();

  await page.locator(".role-option[data-role=trader]").click();
  await expect(list).toBeVisible();
  await expect(page.locator(".watchlist-toggle")).toHaveAttribute("aria-expanded", "true");
  // Defaults: the reference market first, then public exchange markets.
  await expect(codes(page)).toHaveText(["BTC/USDT", "BTC/USDT", "ETH/USDT", "SOL/USDT", "BTC/USD"]);
  await expect(list.locator(".watch-count")).toHaveText("5 of 20");

  // Prices arrive as international-format strings with a change and its basis.
  const first = list.locator(".watch-row").first();
  await expect(first.locator(".watch-price")).toHaveText(/^\d{1,3}(,\d{3})*\.\d{2}$/);
  await expect(first.locator(".watch-pct")).toHaveText(/^([+-][\d,]+\.\d{2}|0\.00)%$/);
  await expect(first.locator(".watch-pct")).toHaveAttribute(
    "title",
    /today's open \(00:00 UTC\)|first bar loaded \(\d\d:\d\d UTC\)/,
  );
  await expect(first).toHaveAttribute("data-dir", /^(up|down|flat)$/);
  await expect(first.locator(".watch-spark polyline")).toHaveAttribute("points", /\d/);

  // Add with the symbol search.
  const add = list.getByRole("combobox", { name: "Add a symbol to the watchlist" });
  await add.fill("xrp");
  await add.press("Enter");
  await expect(codes(page).last()).toHaveText("XRP/USDT");
  await expect(list.locator(".watch-count")).toHaveText("6 of 20");
  await expect(list.locator(".watch-row").last().locator(".watch-price")).toHaveText(/\d/);

  // Remove, move with a button and with Alt+Arrow keys.
  await list.getByRole("button", { name: "Remove ETH/USDT from the watchlist" }).click();
  await expect(codes(page)).toHaveText(["BTC/USDT", "BTC/USDT", "SOL/USDT", "BTC/USD", "XRP/USDT"]);
  await list.getByRole("button", { name: "Move XRP/USDT up" }).click();
  await expect(codes(page)).toHaveText(["BTC/USDT", "BTC/USDT", "SOL/USDT", "XRP/USDT", "BTC/USD"]);
  await expect(list.getByRole("button", { name: "Move XRP/USDT up" })).toBeFocused();
  const xrp = list.locator(".watch-row[data-value='live:binance:XRPUSDT'] .watch-open");
  await xrp.focus();
  await xrp.press("Alt+ArrowUp");
  await expect(codes(page)).toHaveText(["BTC/USDT", "BTC/USDT", "XRP/USDT", "SOL/USDT", "BTC/USD"]);
  await expect(xrp).toBeFocused();
  // Drag a row onto another.
  await list
    .locator(".watch-row[data-value='live:kraken:BTCUSD']")
    .dragTo(list.locator(".watch-row").first());
  await expect(codes(page)).toHaveText(["BTC/USD", "BTC/USDT", "BTC/USDT", "XRP/USDT", "SOL/USDT"]);

  // A click charts the symbol.
  await list.locator(".watch-row[data-value='live:binance:SOLUSDT'] .watch-open").click();
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:SOLUSDT");
  await expect(page.locator(".trader-symbol-code")).toHaveText("SOL/USDT");
  await expect(
    list.locator(".watch-row[data-value='live:binance:SOLUSDT'] .watch-open"),
  ).toHaveAttribute("aria-current", "true");

  // The list survives a reload; closing is remembered too.
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(codes(page)).toHaveText(["BTC/USD", "BTC/USDT", "BTC/USDT", "XRP/USDT", "SOL/USDT"]);
  await list.getByRole("button", { name: "Hide the watchlist" }).click();
  await expect(list).toBeHidden();
  await expect(page.locator(".watchlist-toggle")).toBeFocused();
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(list).toBeHidden();
  await page.locator(".watchlist-toggle").click();
  await expect(list).toBeVisible();
});

test("the watchlist folds behind a button on narrow windows and hides on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await open(page);
  await page.locator(".role-select").selectOption("trader");
  const list = page.locator("#watchlist");
  const toggle = page.locator(".watchlist-toggle");
  await expect(toggle).toBeVisible();
  await expect(list).toBeHidden();
  await toggle.click();
  await expect(list).toBeVisible();
  await expect(list.locator(".watch-row").first().locator(".watch-price")).toHaveText(/\d/);
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(toggle).toBeFocused();

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(toggle).toBeHidden();
  await expect(list).toBeHidden();
});

for (const theme of ["dark", "light"] as const) {
  test(`the watchlist has no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((th) => {
      localStorage.setItem("glot-studio.theme", th);
      localStorage.setItem("glot-studio.role", "trader");
    }, theme);
    await open(page);
    const list = page.locator("#watchlist");
    await expect(list.locator(".watch-row").first().locator(".watch-price")).toHaveText(/\d/);
    const result = await new AxeBuilder({ page })
      .include("#watchlist")
      .include(".watchlist-toggle")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

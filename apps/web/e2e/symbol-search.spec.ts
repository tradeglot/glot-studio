// Trader bar: type-to-search symbols, timeframe buttons, and the Ctrl/Cmd+K search dialog.
// `?feed=mock` serves scripted Binance-shaped bars and one reference symbol, so no network.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const open = async (page: Page) => {
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
};

test("the trader bar searches symbols, switches timeframes and remembers both", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  // Only the Trader role shows the bar.
  await expect(page.locator(".trader-bar")).toBeHidden();
  await page.locator(".role-option[data-role=trader]").click();
  const bar = page.locator(".trader-bar");
  await expect(bar).toBeVisible();
  await expect(bar.locator(".trader-symbol-code")).toHaveText("Sample data");
  // A price file keeps its timeframe: the buttons are off.
  await expect(bar.locator(".trader-tf[data-tf=M5]")).toBeDisabled();

  const box = bar.getByRole("combobox", { name: "Search symbols" });
  await box.fill("eth");
  const list = bar.getByRole("listbox");
  await expect(list).toBeVisible();
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await expect(list.getByRole("option").first()).toContainText("ETH/USDT");
  await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  await expect(list.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(list.getByRole("option").nth(1)).toContainText("ETH/USD");
  await box.press("ArrowUp");
  await box.press("Enter");
  await expect(list).toBeHidden();
  await expect(bar.locator(".trader-symbol-code")).toHaveText("ETH/USDT");
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:ETHUSDT");
  await expect(page.locator(".live-badge")).toHaveAttribute("data-state", "live");

  // Timeframe buttons drive the chart's live timeframe.
  await expect(bar.locator(".trader-tf[data-tf=M1]")).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "Timeframe 15m" }).click();
  await expect(bar.locator(".trader-tf[data-tf=M15]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".chart-tf")).toHaveValue("M15");

  // Accents and Vietnamese names match; a click picks a row.
  await box.fill("bitcoin");
  await list.getByRole("option", { name: /BTC\/USD\b(?!T)/ }).click();
  await expect(page.locator(".chart-data")).toHaveValue("live:kraken:BTCUSD");
  await box.fill("zzzz");
  await expect(list).toContainText("No symbol matches");
  await box.press("Escape");
  await expect(list).toBeHidden();

  // Symbol and timeframe survive a reload.
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-data")).toHaveValue("live:kraken:BTCUSD");
  await expect(page.locator(".chart-tf")).toHaveValue("M15");
  await expect(bar.locator(".trader-symbol-code")).toHaveText("BTC/USD");
});

test("Ctrl/Cmd+K opens the symbol search outside the editor, also in the Developer role", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  await expect(page.locator("body")).toHaveAttribute("data-role", "developer");
  // Inside the code editor Ctrl/Cmd+K stays the editor's chord key.
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Find a symbol" });
  await expect(dialog).toBeHidden();
  await page.keyboard.press("Escape");
  await page
    .locator(".chart-panel")
    .first()
    .click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(dialog).toBeVisible();
  const box = dialog.getByRole("combobox");
  await expect(box).toBeFocused();
  await expect(dialog.getByRole("option")).not.toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(dialog).toBeVisible();
  await box.fill("sol");
  await expect(dialog.getByRole("option").first()).toContainText("SOL/USDT");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:SOLUSDT");

  // Arrow keys move through the full list.
  await page.keyboard.press("ControlOrMeta+k");
  await box.press("ArrowDown");
  await box.press("ArrowDown");
  const second = dialog.getByRole("option").nth(1);
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(box).toHaveAttribute("aria-activedescendant", (await second.getAttribute("id"))!);
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
});

test("action words add an Actions section that works on the highlighted symbol", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await open(page);
  const dialog = page.getByRole("dialog", { name: "Find a symbol" });
  const box = dialog.getByRole("combobox");
  const codes = page.locator("#watchlist .watch-row .watch-code");
  await expect(codes).toHaveCount(5);

  // "watch" is taken out of the symbol query; both sections are labeled groups.
  await page.keyboard.press("ControlOrMeta+k");
  await box.fill("eth watch");
  const symbols = dialog.getByRole("group", { name: "Symbols" });
  const actions = dialog.getByRole("group", { name: "Actions" });
  await expect(symbols.getByRole("option").first()).toContainText("ETH/USDT");
  await expect(symbols.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  const watch = actions.getByRole("option");
  await expect(watch).toHaveCount(1);
  await expect(watch).toHaveText("Add ETH/USDT to watchlist");
  // The action follows the highlighted symbol; the arrow keys run on into the Actions section.
  await box.press("ArrowDown");
  await expect(symbols.getByRole("option").nth(1)).toContainText("ETH/USD");
  await expect(watch).toHaveText("Add ETH/USD to watchlist");
  await box.press("PageDown");
  await expect(watch).toHaveAttribute("aria-selected", "true");
  await expect(box).toHaveAttribute("aria-activedescendant", (await watch.getAttribute("id"))!);
  await expect(watch).toHaveText("Add ETH/USD to watchlist");
  const before = await page.locator(".chart-data").inputValue();
  await box.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(codes).toHaveCount(6);
  await expect(codes.last()).toHaveText("ETH/USD");
  await expect(page.locator(".chart-data")).toHaveValue(before);

  // A price file cannot join the watchlist: the action is there but off.
  await page.keyboard.press("ControlOrMeta+k");
  await box.fill("sample watch");
  await expect(watch).toHaveAttribute("aria-disabled", "true");
  await box.press("Escape");

  // "alert" charts the symbol and, in the Trader role, opens the price alert form on it.
  await page.keyboard.press("ControlOrMeta+k");
  await box.fill("sol alert");
  await expect(actions.getByRole("option")).toHaveText("Set price alert for SOL/USDT");
  // ArrowUp from the first symbol wraps around to the last action.
  await box.press("ArrowUp");
  await expect(actions.getByRole("option")).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:SOLUSDT");
  await expect(page).toHaveURL(/#trade\/assistant\/alerts$/);
  await expect(page.locator("#alert-symbol")).toHaveValue("live:binance:SOLUSDT");
  await page.locator('.trader-rail-item[data-section="market"]').click();

  // "line" (Vietnamese "đường" too) picks the horizontal line tool, by click as well.
  await page.keyboard.press("ControlOrMeta+k");
  await box.fill("đường");
  // With no symbol typed, the symbol on the chart is highlighted and is the target.
  await expect(symbols.locator("[data-value='live:binance:SOLUSDT']")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await actions.getByRole("option", { name: "Draw horizontal line on SOL/USDT" }).click();
  await expect(dialog).toBeHidden();
  const hline = page
    .locator(".draw-rail")
    .getByRole("button", { name: "Horizontal line", exact: true });
  await expect(hline).toHaveAttribute("aria-pressed", "true");

  // No action word, no groups.
  await page.keyboard.press("ControlOrMeta+k");
  await box.fill("btc");
  await expect(dialog.getByRole("group")).toHaveCount(0);
});

test("a typed order drafts the paper ticket and focuses it; nothing is placed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/me", (r) => r.fulfill({ json: { user: null, providers: [] } }));
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock&refs=TG:FX:XAUUSD`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  const dialog = page.getByRole("dialog", { name: "Find a symbol" });
  const box = dialog.getByRole("combobox");
  await page.keyboard.press("ControlOrMeta+k");
  await expect(box).toHaveAttribute(
    "placeholder",
    "Find a symbol or type an order: gold, btc, buy 0.01 gold stop 4080",
  );
  await expect(dialog.locator(".symbol-command-hint")).toHaveText(
    "Type an order as you would say it. You still hold to send.",
  );
  await box.fill("buy 0.01 gold stop 4080");
  const symbols = dialog.getByRole("group", { name: "Symbols" });
  const actions = dialog.getByRole("group", { name: "Actions" });
  await expect(symbols.getByRole("option").first()).toContainText("XAU/USD");
  const draft = actions.locator("[data-command=draft]");
  await expect(draft).toContainText("Draft ticket: Buy 0.01 XAUUSD");
  await expect(draft).toHaveAttribute("aria-selected", "true");
  await expect(actions.locator("[data-command=alert]")).toContainText(
    "Set price alert for XAU/USD",
  );
  await box.press("Enter");
  await expect(dialog).toBeHidden();

  await expect(page.locator(".chart-data")).toHaveValue("live:tradeglot:TG:FX:XAUUSD");
  const ticket = page.locator("aside.trader-ticket");
  await expect(ticket.locator(".ticket-side[data-side=BUY]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(ticket.locator(".ticket-input[name=lots]")).toHaveValue("0.01");
  await expect(ticket.locator(".ticket-input[name=sl]")).toHaveValue("4,080.00");
  await expect(ticket.locator(".ticket-input[name=lots]")).toBeFocused();
  // Drafting never sends: no position, no pending order.
  await page.waitForTimeout(500);
  await expect(page.locator("section.positions-panel tbody tr")).toHaveCount(0);
  const paper = await page.evaluate(() => localStorage.getItem("glot.paper.v1"));
  const state = paper ? (JSON.parse(paper) as { positions?: unknown[]; pending?: unknown[] }) : {};
  expect(state.positions ?? []).toHaveLength(0);
  expect(state.pending ?? []).toHaveLength(0);
});

test("on a phone the trader bar stays out of the header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await open(page);
  await expect(page.locator("body")).toHaveAttribute("data-role", "trader");
  await expect(page.locator(".trader-bar")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const theme of ["dark", "light"] as const) {
  test(`trader bar and search dialog have no WCAG AA violations (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((th) => {
      localStorage.setItem("glot-studio.theme", th);
      localStorage.setItem("glot-studio.role", "trader");
    }, theme);
    await open(page);
    const axe = async (include: string) =>
      (
        await new AxeBuilder({ page })
          .include(include)
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    await page.locator(".symbol-inline input").fill("bt");
    expect(await axe(".trader-bar")).toEqual([]);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.locator("dialog[open]")).toBeVisible();
    expect(await axe("dialog[open]")).toEqual([]);
    await page.locator("dialog[open] input").fill("btc watch alert line");
    await expect(page.locator("dialog[open] [role=group]")).toHaveCount(2);
    expect(await axe("dialog[open]")).toEqual([]);
  });
}

test("a link opens one market once, and an unknown one changes nothing", async ({ page }) => {
  const engine = process.env.E2E_ENGINE ?? "mock";
  const link = (market: string, tf: string) =>
    `?engine=${engine}&feed=mock&market=${encodeURIComponent(market)}&tf=${tf}`;
  await page.goto(link("binance:ETHUSDT", "H4"));
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:ETHUSDT", {
    timeout: 20_000,
  });
  await expect(page.locator(".trader-tf[data-tf=H4]")).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/market=/);
  await expect(page).toHaveURL(/feed=mock/);

  await page.goto(link("binance:NOPE", "M5"));
  await expect(page.locator(".chart-data")).toHaveValue("live:binance:ETHUSDT", {
    timeout: 20_000,
  });
  await expect(page.locator(".trader-tf[data-tf=H4]")).toHaveAttribute("aria-pressed", "true");
});

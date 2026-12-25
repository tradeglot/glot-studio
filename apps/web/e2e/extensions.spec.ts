import { panelTab } from "./studio-helpers";
import { expect, test, type Page } from "@playwright/test";

async function openExtensions(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  const view = page.locator(".ext-view");
  await expect(view.locator(".ext-row")).toHaveCount(5);
  return view;
}

async function install(page: Page, id: string) {
  const card = page.locator(`.ext-row[data-ext="${id}"]`);
  await card.locator("[data-action=ext-install]").click();
  const consent = page.locator("dialog.ext-consent");
  await expect(consent).toContainText(/No extension can|Không tiện ích nào/);
  return { card, consent };
}

test("installs a command extension after consent and applies its edit only on Accept", async ({
  page,
}) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  const { card, consent } = await install(page, "tradeglot.risk-template");
  await expect(consent.locator(".ext-perms li")).toHaveCount(2);
  await consent.locator("[data-action=ext-consent-ok]").click();
  await expect(card.locator(".ext-running")).toBeVisible();
  await card.locator("[data-action=ext-command]").click();
  const propose = page.locator("dialog.ext-propose");
  await expect(propose.locator(".ai-diff")).toBeVisible();
  const lines = page.locator(".monaco-editor .view-lines");
  await expect(lines).not.toContainText("Risk settings");
  await propose.locator("[data-action=accept-hunk]").first().click();
  await expect(lines).toContainText("Risk settings");
  await page.keyboard.press("Escape");

  // Installed state survives a reload; the extension starts again.
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  await expect(
    page.locator('.ext-row[data-ext="tradeglot.risk-template"] .ext-running'),
  ).toBeVisible();
});

test("a theme extension changes only surface colors and can be turned off", async ({ page }) => {
  await openExtensions(page);
  const { card, consent } = await install(page, "tradeglot.slate-theme");
  await expect(consent).toContainText(/no access|không xin quyền/);
  await consent.locator("[data-action=ext-consent-ok]").click();
  await card.locator("[data-action=ext-theme]").click();
  const bg = () => page.evaluate(() => document.documentElement.style.getPropertyValue("--tg-bg"));
  await expect.poll(bg).toBe("#0f1720");
  await card.locator("[data-action=ext-theme]").click();
  await expect.poll(bg).toBe("");
});

test("adds a report section from an extension to the backtest report", async ({ page }) => {
  await openExtensions(page);
  const { consent } = await install(page, "tradeglot.trade-streaks");
  await consent.locator("[data-action=ext-consent-ok]").click();
  await page.locator(".explorer-tab[data-pane=files]").click();
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator("[data-action=run-backtest]").click();
  await page.locator("dialog.dialog button[value=run]").click();
  const section = page.locator('.report-ext-section[data-ext="tradeglot.trade-streaks"]');
  await expect(section).toBeVisible({ timeout: 20_000 });
  await expect(section).toContainText(/Longest winning streak|No closed trades/);
});

test("refuses files that do not match the registry hash and honors revocation", async ({
  page,
}) => {
  await page.route("**/extensions/tradeglot.risk-template/1.0.0/index.js", (r) =>
    r.fulfill({ contentType: "text/javascript", body: "export default { activate() {} };" }),
  );
  await openExtensions(page);
  const { card, consent } = await install(page, "tradeglot.risk-template");
  await consent.locator("[data-action=ext-consent-ok]").click();
  await expect(card).toContainText(/does not match the registry hash/);

  await page.route("**/extensions/index.json", async (r) => {
    const res = await r.fetch();
    const index = (await res.json()) as {
      extensions: { manifest: { extension: { id: string } }; revoked?: boolean }[];
    };
    for (const e of index.extensions)
      if (e.manifest.extension.id === "tradeglot.risk-template") e.revoked = true;
    await r.fulfill({ json: index });
  });
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".explorer-tab[data-pane=extensions]").click();
  await expect(card.locator(".ext-state")).toHaveText(/Revoked|Đã thu hồi/);
  await card.locator("[data-action=ext-open]").click();
  await expect(card.locator(".dialog-error")).toContainText(
    /TradeGlot revoked|TradeGlot đã thu hồi/,
  );
});

test("a chart overlay extension draws behind the candles", async ({ page }) => {
  await openExtensions(page);
  const { card, consent } = await install(page, "tradeglot.session-shading");
  await expect(consent.locator(".ext-perms li")).toHaveCount(2);
  await consent.locator("[data-action=ext-consent-ok]").click();
  await expect(card.locator(".ext-running")).toBeVisible();
  await page.locator(".explorer-tab[data-pane=files]").click();
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  const ops = () =>
    page.locator(".chart-panel").evaluate((el) => Number(el.getAttribute("data-overlay-ops") ?? 0));
  await expect.poll(ops, { timeout: 20_000 }).toBeGreaterThan(1);
});

test("a panel extension adds a bottom panel tab that renders in its sandbox", async ({ page }) => {
  await openExtensions(page);
  const { consent } = await install(page, "tradeglot.range-stats");
  await consent.locator("[data-action=ext-consent-ok]").click();
  await page.locator(".explorer-tab[data-pane=files]").click();
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  const tab = page.locator('.panel-tab[data-view="ext:tradeglot.range-stats:stats"]');
  await expect(tab).toHaveText("Range stats");
  await panelTab(page, "ext:tradeglot.range-stats");
  const frame = page.frameLocator(".ext-panel-frame");
  await expect(frame.locator("table[data-stats]")).toContainText("Highest high", {
    timeout: 20_000,
  });
});

test("lists extensions on short lines, finds them by word and opens their details", async ({
  page,
}) => {
  const view = await openExtensions(page);
  const rows = view.locator(".ext-row");
  await expect(view.locator(".ext-detail")).toHaveCount(0);

  const search = view.getByRole("searchbox");
  await search.fill("session chart");
  await expect(rows).toHaveCount(1);
  await search.fill("nothing like this");
  await expect(rows).toHaveCount(0);
  await expect(view.locator(".ext-empty")).toBeVisible();
  await search.fill("");
  await expect(rows).toHaveCount(5);

  const row = page.locator('.ext-row[data-ext="tradeglot.risk-template"]');
  const line = row.locator("[data-action=ext-open]");
  await line.press("Enter");
  await expect(line).toHaveAttribute("aria-expanded", "true");
  await expect(line).toBeFocused();
  await expect(row.locator(".ext-detail")).toContainText("Insert risk block");
  await expect(row.locator(".ext-perms li")).toHaveCount(2);

  // One extension is open at a time.
  await page.locator('.ext-row[data-ext="tradeglot.slate-theme"] [data-action=ext-open]').click();
  await expect(view.locator(".ext-detail")).toHaveCount(1);
  await expect(line).toHaveAttribute("aria-expanded", "false");

  // Installing moves it to the installed group, with its details open.
  await row.locator("[data-action=ext-install]").click();
  await page.locator("dialog.ext-consent [data-action=ext-consent-ok]").click();
  await expect(view.locator(".ext-list").first().locator(".ext-row")).toHaveCount(1);
  await expect(row.locator("[data-action=ext-uninstall]")).toBeVisible();
});

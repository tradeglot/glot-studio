import { expect, test } from "@playwright/test";

// The strategy check end to end on the mock engine, the scripted AI (`ai=mock`) and synthetic
// Binance klines (`feed=mock`): idea -> data -> Glot draft as a diff -> Accept -> backtest ->
// walk-forward and Monte Carlo -> verdict with the research-only notice.
test("checks an idea: data, reviewed draft, backtest and a verdict", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  await page.route("**/api/check/evaluate", async (r) => {
    sent.push(r.request().postDataJSON() as Record<string, unknown>);
    await r.fulfill({
      json: {
        verdict: "needs_work",
        overfit_probability: 0.42,
        findings: [{ level: "warn", code: "oos_few", text: "Few out-of-sample trades." }],
        regimes: [
          { regime: "trend", label: "Trending", trades: 12, net: 1234.5, profit_factor: 1.4 },
        ],
        money: { suggested_risk_pct: 0.5, worst_case_drawdown_pct: 18, note: "Analytics only." },
        model_id: "acme-eval-1.0",
        as_of_utc: "2026-12-18T00:00:00Z",
      },
    });
  });
  await page.goto("");
  await page.goto(page.url() + "&ai=mock&feed=mock");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=check-strategy]").click();

  const dialog = page.locator("dialog.check-dialog");
  await expect(dialog).toBeVisible();
  // The idea box takes the theme's page color, not the browser's white.
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(dialog.locator("textarea[name=idea]")).toHaveCSS("background-color", bg);
  await dialog
    .locator("textarea[name=idea]")
    .fill("Mua BTC khi EMA 12 cắt lên EMA 26, cắt lỗ 2 ATR");
  await expect(dialog.locator("input[name=commissionPct]")).toHaveValue("0.1");
  await dialog.locator("[data-action=check-start]").click();

  const check = page.locator(".ai-drawer");
  await expect(check.locator("[data-step=data]")).toHaveAttribute("data-state", "done");
  await expect(check.locator("[data-step=data]")).toContainText("data/binance-btcusdt-h1.csv");

  const drawer = page.locator(".ai-drawer");
  const card = drawer.locator(".ai-diff[data-path='strategies/check-mua-btc-khi-ema-12.glot']");
  await expect(card).toBeVisible();
  await expect(check.locator("[data-step=backtest]")).toHaveAttribute("data-state", "todo");
  for (const b of await card.locator("[data-action=accept-hunk]").all()) await b.click();

  await expect(check.locator("[data-step=compile]")).toHaveAttribute("data-state", "done", {
    timeout: 20_000,
  });
  await expect(check.locator("[data-step=backtest]")).toHaveAttribute("data-state", "done", {
    timeout: 20_000,
  });
  await expect(check.locator(".check-verdict")).toBeVisible({ timeout: 20_000 });
  await expect(check.locator(".check-findings li").first()).toBeVisible();
  await expect(check.locator(".check-table thead").first()).toContainText(
    /Out-of-sample|Ngoài mẫu/i,
  );
  await expect(check.locator(".check-disclaimer").last()).toContainText(
    /not financial advice|không phải lời khuyên/i,
  );

  const second = check.locator(".check-partner");
  await expect(second).toContainText("acme-eval-1.0");
  await expect(second).toContainText("1,234.50");
  await expect(second).toContainText(/42%/);
  expect(Object.keys(sent[0]!)).not.toContain("glot_source");
  expect(Object.keys(sent[0]!)).not.toContain("idea_text");

  await check.locator("[data-action=check-report]").click();
  await expect(page.locator(".panel-tab.active")).toHaveAttribute("data-view", "backtest");
});

test("rejecting the draft stops the check without a backtest", async ({ page }) => {
  await page.goto("");
  await page.goto(page.url() + "&ai=mock&feed=mock");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=check-strategy]").click();
  await page.locator("dialog.check-dialog textarea[name=idea]").fill("buy the dip");
  await page.locator("[data-action=check-start]").click();
  const card = page.locator(".ai-drawer .ai-diff");
  await expect(card).toBeVisible();
  for (const b of await card.locator("[data-action=reject-hunk]").all()) await b.click();
  const check = page.locator(".ai-drawer");
  await expect(check.locator("[data-step=draft]")).toHaveAttribute("data-state", "failed");
  await expect(check.locator(".check-stopped")).toBeVisible();
  await expect(check.locator("[data-step=backtest]")).toHaveAttribute("data-state", "todo");
  await expect(check.locator(".check-partner")).toHaveCount(0);
});

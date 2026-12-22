import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
});

test("the outline lists the open file's declarations and jumps to one", async ({ page }) => {
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  const items = page.locator(".outline-item");
  await expect(items.filter({ hasText: "fast" }).first()).toBeVisible();
  await items.filter({ hasText: "slow" }).first().click();
  await expect(page.locator("[data-status=position]")).toContainText(/(Ln|Dòng) \d+/);
  await expect(page.locator(".outline-item.input")).toHaveCount(2);
});

test("search finds text across files and opens a result", async ({ page }) => {
  await page.locator('.explorer-tab[data-pane="search"]').click();
  await page.locator(".search-input").fill("ta.sma");
  await expect(page.locator(".search-count")).toContainText(/results|kết quả/);
  await expect(page.locator(".search-hit mark").first()).toHaveText("ta.sma");
  const file = (await page.locator(".search-file h3").first().textContent())!;
  await page.locator(".search-hit").first().click();
  await expect(page.locator(".tab.active")).toHaveText(file.split("/").pop()!);
  await page.locator(".search-opts input[name=regex]").check();
  await page.locator(".search-input").fill("ta\\.(");
  await expect(page.locator(".search-error")).toBeVisible();
});

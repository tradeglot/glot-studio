import { expect, test, type Page } from "@playwright/test";

async function open(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("several indicators on the chart: add, hide, view code, remove", async ({ page }) => {
  await open(page);
  const rows = page.locator(".chart-studies .study-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("EMA cross");
  await expect(rows.first().locator(".study-values")).not.toBeEmpty();

  await page.locator("select.chart-add").selectOption("src/sma-cross-strategy.glot");
  await expect(rows).toHaveCount(2);
  const sma = page.locator('.study-row[data-path="src/sma-cross-strategy.glot"]');
  await expect(sma).toContainText("SMA cross");

  await sma.hover();
  await sma.getByRole("button", { name: "Hide" }).click();
  await expect(sma).toHaveAttribute("data-hidden", "true");
  await sma.getByRole("button", { name: "Show" }).click();
  await expect(sma).toHaveAttribute("data-hidden", "false");

  await sma.hover();
  await sma.getByRole("button", { name: "View code" }).click();
  const peek = page.locator(".code-peek");
  await expect(peek).toBeVisible();
  await expect(peek.locator(".code-peek-body")).toContainText('strategy "SMA cross"');
  await page.keyboard.press("Escape");
  await expect(peek).toBeHidden();

  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(rows).toHaveCount(2);
  await sma.hover();
  await sma.getByRole("button", { name: "Remove from the chart" }).click();
  await expect(rows).toHaveCount(1);
});

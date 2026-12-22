// Studio on a phone: view and run only. One area at a time (Code, Chart, Report), a read-only
// editor, no drag handles, and Run and Backtest still at hand. Desktop is checked unchanged.
import { expect, test, type Page } from "@playwright/test";

const ready = (page: Page) =>
  expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });

test("on a phone the Studio shows one view at a time and only reads code", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("");
  await page.goto(page.url() + "&ai=mock");
  await ready(page);
  const studio = page.locator(".studio");
  await expect(studio).toHaveClass(/\bphone\b/);
  await expect(studio).toHaveAttribute("data-phone-view", "code");
  await expect(page.locator(".phone-badge")).toBeVisible();
  await expect(page.locator(".phone-notice")).toBeVisible();

  // No activity bar, explorer, chart or drag handles beside the code.
  await expect(page.locator(".activity")).toBeHidden();
  await expect(page.locator(".explorer")).toBeHidden();
  await expect(page.locator(".chart-panel")).toBeHidden();
  await expect(page.locator(".editor-area")).toBeVisible();
  await expect(page.locator(".resize-handle:visible")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Typing does not change the file.
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.type("zzz");
  await expect(page.locator(".monaco-editor .view-lines")).not.toContainText("zzz");

  // Run shows the chart.
  await page.locator("[data-phone-action=run]").click();
  await expect(studio).toHaveAttribute("data-phone-view", "chart");
  await expect(page.locator(".chart-panel")).toBeVisible();
  await expect(page.locator(".editor-area")).toBeHidden();

  // Pick a strategy, backtest it, and the report view opens by itself.
  await page.locator("[data-phone-view=code]").click();
  await page.locator(".phone-file").selectOption("src/sma-cross-strategy.glot");
  await page.locator("[data-phone-action=backtest]").click();
  await page.locator("dialog.dialog button[value=run]").click();
  await expect(studio).toHaveAttribute("data-phone-view", "report");
  await expect(page.locator(".report")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".report .report-summary thead")).toContainText(/Out-of-sample/);

  // Ask AI to explain opens the drawer over the whole width.
  await page.locator("[data-phone-action=explain]").click();
  await expect(page.locator(".ai-drawer")).toBeVisible();
  expect((await page.locator(".ai-drawer").boundingBox())?.width ?? 0).toBeGreaterThan(380);
  // It asks for an answer in words, not an edit.
  await expect(page.locator(".ai-assistant")).toContainText("scripted explanation");
  await expect(page.locator(".ai-diff")).toHaveCount(0);

  // A proposal still shows its diff, but Accept gives way to a note; Reject still works.
  await page.locator(".ai-input").fill("Add a header comment");
  await page.locator("[data-action=ai-send]").click();
  const diff = page.locator(".ai-diff");
  await expect(diff.locator(".ai-hunk-lines .add")).toContainText("Reviewed with the AI assistant");
  await expect(diff.locator(".ai-diff-phone")).toBeVisible();
  await expect(diff.locator("[data-action=accept-hunk]")).toBeHidden();
  await diff.locator("[data-action=reject-hunk]").click();
  await expect(diff.locator(".ai-diff-status")).toContainText("Rejected");
  await expect(page.locator(".monaco-editor .view-lines")).not.toContainText("Reviewed with");
});

test("wide screens keep the full layout and an editable editor", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("");
  await ready(page);
  await expect(page.locator(".studio")).not.toHaveClass(/\bphone\b/);
  await expect(page.locator(".phone-bar")).toBeHidden();
  await expect(page.locator(".phone-dock")).toBeHidden();
  await expect(page.locator(".activity")).toBeVisible();
  await expect(page.locator(".chart-panel")).toBeVisible();
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.type("zzz");
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("zzz");
});

test("wide screens keep Accept on AI proposals", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("");
  await page.goto(page.url() + "&ai=mock");
  await ready(page);
  await page.locator("[data-action=ai-toggle]").click();
  await page.locator(".ai-input").fill("Add a header comment");
  await page.locator("[data-action=ai-send]").click();
  const diff = page.locator(".ai-diff");
  await expect(diff.locator("[data-action=accept-hunk]")).toBeVisible();
  await expect(diff.locator(".ai-diff-phone")).toBeHidden();
});

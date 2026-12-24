import { expect, test, type Page } from "@playwright/test";
import { DOC_END } from "./keys";
import { panelTab } from "./studio-helpers";

async function open(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

test("logs a compile error in the Errors tab and closes it once fixed", async ({ page }) => {
  await open(page);
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type("\nlet = 1");
  await panelTab(page, "errors");
  const entry = page.locator(".error-entry[data-source=compile][data-status=open]");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("GLT-E0001");
  await expect(entry.locator("[data-action=error-ai]")).toBeVisible();
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  for (let i = 0; i < 7; i++) await page.keyboard.press("Backspace");
  await expect(entry).toHaveCount(0);
  await page.locator(".errors-bar input[type=checkbox]").check();
  await expect(page.locator(".error-entry[data-status=fixed]")).toHaveCount(1);
});

test("the report dialog sends code only when ticked", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route("**/api/report", async (route) => {
    sent = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ json: { issue: 12, created: true } });
  });
  await open(page);
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press(DOC_END);
  await page.keyboard.type("\nlet = 1");
  await panelTab(page, "errors");
  await page.locator("[data-action=error-send]").click();
  const dialog = page.locator("dialog.dialog[open]");
  await expect(dialog.locator(".report-preview")).toContainText('"consent": false');
  await dialog.locator("button[value=send]").click();
  await expect.poll(() => sent?.consent).toBe(false);
  expect(sent!.snippet).toBe("");
  await page.locator(".panel-tab[data-view=output]").click();
  await expect(page.locator(".output")).toContainText("#12");
});

test("candle colors can be switched and the choice is kept", async ({ page }) => {
  await open(page);
  const panel = page.locator(".chart-panel");
  await expect(panel).not.toHaveAttribute("data-candles", /.+/);
  await page.locator("select.chart-candles").selectOption("standard", { force: true });
  await expect(panel).toHaveAttribute("data-candles", "standard");
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-panel")).toHaveAttribute("data-candles", "standard");
});

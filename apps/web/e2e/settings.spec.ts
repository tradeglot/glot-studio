import { expect, test } from "@playwright/test";
import { menuAction } from "./studio-helpers";

test("settings change the editor font, theme and candles and are kept", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await menuAction(page, "settings");
  const dialog = page.locator("dialog.settings");
  await expect(dialog).toBeVisible();
  await dialog.locator("select[name=fontSize]").selectOption("18");
  await dialog.locator("input[name=wordWrap]").check();
  await dialog.locator("select[name=theme]").selectOption("light");
  await dialog.locator("select[name=candles]").selectOption("classic");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".chart-candles")).toHaveValue("classic");
  await expect(page.locator(".monaco-editor .view-lines")).toHaveCSS("font-size", "18px");
  await dialog.locator("button[value=close]").click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".monaco-editor .view-lines")).toHaveCSS("font-size", "18px");
  await menuAction(page, "settings");
  await expect(page.locator("dialog.settings input[name=wordWrap]")).toBeChecked();
  await expect(page.locator("dialog.settings")).toContainText(/no telemetry|không thu thập/);
});

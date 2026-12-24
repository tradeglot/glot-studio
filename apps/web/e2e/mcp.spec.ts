import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { menuAction } from "./studio-helpers";

test("Settings opens the MCP connect dialog with set-ups for each client", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await menuAction(page, "settings");
  await page.locator("[data-action=open-mcp]").click();
  const dialog = page.locator("dialog.mcp");
  await expect(dialog).toBeVisible();
  const url = await dialog.locator("input[name=mcp-url]").inputValue();
  expect(url).toMatch(/^http:\/\/[^/]+\/api\/mcp$/);
  await expect(dialog).toContainText("compile_check, convert_code, run_tests");
  await expect(dialog.locator("[data-client=claude-code] pre")).toHaveText(
    `claude mcp add --transport http glot-studio ${url}`,
  );
  const cursor = JSON.parse(await dialog.locator("[data-client=cursor] pre").innerText());
  expect(cursor.mcpServers["glot-studio"].url).toBe(url);
  const r = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

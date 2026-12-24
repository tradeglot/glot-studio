import { expect, test } from "@playwright/test";
import { panelTab } from "./studio-helpers";

test("profiles the open file and jumps to an expensive line", async ({ page }) => {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await panelTab(page, "profiler");
  await page.locator("[data-action=profile]").click();
  const result = page.locator(".prof-result");
  await expect(result).toBeVisible({ timeout: 20_000 });
  await expect(result.locator(".prof-tile")).toHaveCount(4);
  await expect(result.locator(".prof-spark path")).toBeAttached();
  await expect(result.locator("[role=meter]")).toBeVisible();
  const first = result.locator(".prof-line").first();
  const line = (await first.textContent())!;
  await first.click();
  await expect(page.locator("[data-status=position]")).toContainText(
    new RegExp(`(Ln|Dòng) ${line}\\b`),
  );
});

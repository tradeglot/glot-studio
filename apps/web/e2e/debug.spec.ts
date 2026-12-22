import { expect, test, type Page } from "@playwright/test";

async function ready(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chart-studies .study-values").first()).toContainText(/\d/, {
    timeout: 20_000,
  });
}

test("steps bar by bar, back, and jumps to a bar", async ({ page }) => {
  await ready(page);
  await page.locator(".panel-tab[data-view=debug]").click();
  await page.locator("[data-debug=start]").click();
  const where = page.locator("[data-debug-bar]");
  await expect(where).toHaveAttribute("data-debug-bar", "0");
  await page.locator("[data-debug=step]").click();
  await page.locator("[data-debug=step]").click();
  await expect(where).toHaveAttribute("data-debug-bar", "2");
  await page.locator("[data-debug=back]").click();
  await expect(where).toHaveAttribute("data-debug-bar", "1");
  await page.locator(".debug-goto").fill("50");
  await page.locator("[data-debug=goto]").click();
  await expect(where).toHaveAttribute("data-debug-bar", "50");
  await expect(where).toContainText("UTC");
  await expect(page.locator(".debug-table").first()).toBeVisible();
});

test("clicking the chart opens the debugger at that bar", async ({ page }) => {
  await ready(page);
  const box = (await page.locator(".glot-chart canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".panel-tab.active")).toHaveAttribute("data-view", "debug");
  await expect(page.locator("[data-debug-bar]")).toBeVisible({ timeout: 10_000 });
});

test("a watch stops Continue on the next change", async ({ page }) => {
  await ready(page);
  await page.locator(".panel-tab[data-view=debug]").click();
  await page.locator("[data-debug=start]").click();
  await expect(page.locator("[data-debug-bar]")).toHaveAttribute("data-debug-bar", "0");
  const name = process.env.E2E_ENGINE === "wasm" ? "f" : "avg";
  await page.locator(".debug-watch-input").fill(name);
  await page.locator(".debug-watch-input").press("Enter");
  await expect(page.locator(".debug-watches")).toContainText(name);
  await page.locator("[data-debug=continue]").click();
  await expect(page.locator(".debug-toolbar")).toContainText(
    /watched value changed|giá trị đang theo dõi/,
  );
});

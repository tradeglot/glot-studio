import { expect, test, type Page } from "@playwright/test";
import { menuAction } from "./studio-helpers";

// With the real engine the export goes to the conversion service over HTTP; the test answers it
// with canned results. The mock engine uses the mock exporter.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/engine", (route) => {
    const { id, params } = route.request().postDataJSON();
    const none = params.source.includes("ml.load") ? 1 : 0;
    const head = params.target === "pine-v6" ? "//@version=6" : `#property ${params.target}`;
    return route.fulfill({
      json: {
        jsonrpc: "2.0",
        id,
        result: {
          target: params.target,
          code: `${head}\n`,
          exportId: "export-test",
          summary: { statements: 2, approx: 0, none, complete: none === 0 },
          items: none ? [{ line: 3, code: "GLT-X0301", level: "none", message: "ML model" }] : [],
        },
      },
    });
  });
});

async function open(page: Page) {
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await menuAction(page, "export-code");
  const dialog = page.locator("dialog.dialog-export");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("exports the open file to Pine, MQL5 and MQL4 and downloads it", async ({ page }) => {
  const dialog = await open(page);
  await expect(dialog.locator("[data-state=complete]")).toBeVisible();
  await expect(dialog.locator(".export-code")).toContainText("//@version=6");
  let saved = page.waitForEvent("download");
  await dialog.locator("[data-action=export-save]").click();
  expect((await saved).suggestedFilename()).toMatch(/\.pine$/);

  await dialog.locator("select[name=export-target]").selectOption("mql5");
  await expect(dialog.locator(".export-code")).toContainText("#property");
  saved = page.waitForEvent("download");
  await dialog.locator("[data-action=export-save]").click();
  expect((await saved).suggestedFilename()).toMatch(/\.mq5$/);

  await dialog.locator("select[name=export-target]").selectOption("mql4");
  await expect(dialog.locator(".export-code")).toContainText(/#property (strict|mql4)/);
  saved = page.waitForEvent("download");
  await dialog.locator("[data-action=export-save]").click();
  expect((await saved).suggestedFilename()).toMatch(/\.mq4$/);
});

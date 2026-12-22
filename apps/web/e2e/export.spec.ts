import { expect, test, type Page } from "@playwright/test";

// With the real engine the export goes to the conversion service over HTTP; the test answers it
// with canned results. The mock engine uses the mock exporter.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/engine", (route) => {
    const { id, params } = route.request().postDataJSON();
    const none = params.source.includes("ml.load") ? 1 : 0;
    const head = params.target === "mql5" ? "#property strict" : "//@version=6";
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
  await page.locator("[data-action=export-code]").click();
  const dialog = page.locator("dialog.dialog-export");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("exports the open file to Pine and MQL5 and downloads it", async ({ page }) => {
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
});
